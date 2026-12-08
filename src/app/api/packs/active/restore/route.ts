import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/get-session";
import { canManageDisplay } from "@/lib/permissions";
import { recordActivationInOpenAudits } from "@/lib/activation-audit-snapshot";

class RestoreError extends Error {
  constructor(message: string, readonly status: number = 409) {
    super(message);
    this.name = "RestoreError";
  }
}

async function insertActivity(
  tx: Prisma.TransactionClient,
  storeId: string,
  actorId: string,
  packId: string,
  detail: string,
) {
  await tx.$executeRawUnsafe(
    `INSERT INTO inventory_activity_logs
      (store_id, action, entity_type, entity_id, detail, performed_by_id, performed_by_name, terminal_id,
       expected_pack_quantity, recorded_pack_quantity, quantity_unit)
     VALUES ($1, 'RESTORE_TO_DISPLAY', 'PACK', $2, $3, $4, NULL, NULL, NULL, NULL, NULL)`,
    storeId,
    packId,
    detail,
    actorId,
  );
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!canManageDisplay(session)) {
      return NextResponse.json({ error: "Manager display permission required." }, { status: 403 });
    }

    let body: Record<string, unknown>;
    try {
      const parsed = await req.json();
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
      }
      body = parsed as Record<string, unknown>;
    } catch {
      return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    }
    const { packId, slotId } = body;
    if (typeof packId !== "string" || !packId.trim() || typeof slotId !== "string" || !slotId.trim()) {
      return NextResponse.json({ error: "Pack and destination display are required." }, { status: 400 });
    }

    const restored = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      // Use the same lock order as pack activation, sale, and shift audits.
      const openShifts = await tx.$queryRawUnsafe<Array<{ id: string }>>(
        `SELECT id FROM shifts WHERE "storeId" = $1 AND status = 'OPEN' ORDER BY id FOR UPDATE`,
        session.storeId,
      );
      await tx.$queryRawUnsafe(
        `SELECT id FROM packs WHERE "storeId" = $1 AND id = $2 FOR UPDATE`,
        session.storeId,
        packId,
      );
      const pack = await tx.pack.findFirst({
        where: { id: packId, storeId: session.storeId },
        include: { slot: true },
      });
      if (!pack) throw new RestoreError("Pack not found or access denied.", 404);
      if (!pack.activeRemovalReason) throw new RestoreError("This pack has no active-display removal to reverse.", 409);
      if (pack.activeRemovalReversedAt) throw new RestoreError("This removal has already been reversed.", 409);
      if (pack.sequenceLocked) throw new RestoreError("Pack is locked pending manager review.", 409);

      const reassignment = pack.activeRemovalReason === "REASSIGNED";
      const inactiveRestore = pack.status === "RETURNED" || pack.status === "BACK_STOCK" || (pack.status === "ACTIVE" && !pack.slot);
      if (!reassignment && !inactiveRestore) {
        throw new RestoreError("This pack is no longer in a restorable state.", 409);
      }

      const slotIds = [...new Set([pack.slot?.id, slotId].filter((id): id is string => Boolean(id)))];
      await tx.$queryRawUnsafe(
        `SELECT id FROM display_slots WHERE "storeId" = $1 AND id = ANY($2::text[]) ORDER BY id FOR UPDATE`,
        session.storeId,
        slotIds,
      );
      if (openShifts.length > 0) {
        const completedAudits = await tx.inventoryAudit.findMany({
          where: { shiftId: { in: openShifts.map((shift) => shift.id) }, status: "COMPLETED" },
          select: { id: true },
        });
        if (completedAudits.length > 0) {
          throw new RestoreError("A closing audit is already complete for an open shift. Close the shift before restoring a pack.");
        }
      }

      const target = await tx.displaySlot.findFirst({
        where: { id: slotId, storeId: session.storeId },
        select: { id: true, slotNumber: true, packId: true },
      });
      if (!target) throw new RestoreError("Destination display not found or access denied.", 404);
      if (target.packId && target.packId !== pack.id) throw new RestoreError("Destination display is occupied. Choose an available display.");
      if (reassignment && pack.slot?.id === target.id) {
        throw new RestoreError("Choose a display other than the pack's current display to reverse the reassignment.");
      }

      if (pack.slot && pack.slot.id !== target.id) {
        const cleared = await tx.displaySlot.updateMany({
          where: { id: pack.slot.id, storeId: session.storeId, packId: pack.id },
          data: { packId: null },
        });
        if (cleared.count !== 1) throw new RestoreError("The pack's current display changed. Refresh and try again.");
      }
      if (target.packId !== pack.id) {
        const assigned = await tx.displaySlot.updateMany({
          where: { id: target.id, storeId: session.storeId, packId: null },
          data: { packId: pack.id },
        });
        if (assigned.count !== 1) throw new RestoreError("Destination display was assigned by another operation. Refresh and try again.");
      }

      const wasActive = pack.status === "ACTIVE";
      const updated = await tx.pack.update({
        where: { id: pack.id },
        data: {
          status: "ACTIVE",
          activatedAt: new Date(),
          activeRemovalReversedAt: new Date(),
          activeRemovalReversedById: session.userId,
        },
      });

      if (wasActive) {
        await tx.inventoryAuditLine.updateMany({
          where: { packId: pack.id, audit: { status: "OPEN", shift: { status: "OPEN" } } },
          data: { slotNumber: target.slotNumber },
        });
      }
      await recordActivationInOpenAudits(tx, session.storeId, [{ id: pack.id, slotNumber: target.slotNumber }]);

      await tx.scanLogEntry.create({
        data: {
          storeId: session.storeId,
          action: "ACTIVATED",
          packId: pack.id,
          performedById: session.userId,
          detail: `Reversed ${pack.activeRemovalReason.toLowerCase()} removal and restored pack ${pack.packNumber ?? pack.serialNumber} to display ${target.slotNumber}.`,
        },
      });
      await insertActivity(
        tx,
        session.storeId,
        session.userId,
        pack.id,
        `Reversed ${pack.activeRemovalReason.toLowerCase()} removal for pack ${pack.packNumber ?? pack.serialNumber}; restored it to display ${target.slotNumber}.`,
      );
      return updated;
    }, { isolationLevel: "Serializable" });

    return NextResponse.json({ success: true, pack: restored });
  } catch (error) {
    console.error(error);
    if (error instanceof RestoreError) return NextResponse.json({ error: error.message }, { status: error.status });
    if (error && typeof error === "object" && "code" in error && error.code === "P2034") {
      return NextResponse.json({ error: "Inventory changed during this request. Refresh and try again." }, { status: 409 });
    }
    return NextResponse.json({ error: "Unable to restore pack to a display." }, { status: 500 });
  }
}
