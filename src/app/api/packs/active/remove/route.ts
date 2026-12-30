import { NextRequest, NextResponse } from "next/server";
import type { PackStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/get-session";
import { canManageDisplay } from "@/lib/permissions";
import { recordActivationInOpenAudits } from "@/lib/activation-audit-snapshot";

class RemovalError extends Error {
  constructor(message: string, readonly status: number = 409) {
    super(message);
    this.name = "RemovalError";
  }
}

async function insertActivity(
  tx: Prisma.TransactionClient,
  storeId: string,
  actorId: string,
  packId: string,
  action: string,
  detail: string,
) {
  await tx.$executeRawUnsafe(
    `INSERT INTO inventory_activity_logs
      (store_id, action, entity_type, entity_id, detail, performed_by_id, performed_by_name, terminal_id,
       expected_pack_quantity, recorded_pack_quantity, quantity_unit)
     VALUES ($1, $2, 'PACK', $3, $4, $5, NULL, NULL, NULL, NULL, NULL)`,
    storeId,
    action,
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

    const {
      packId,
      activeRemovalReason,
      activeRemovalReasonText,
      reassignToSlotId,
      destination,
    } = body;

    if (typeof packId !== "string" || !packId.trim()) {
      return NextResponse.json({ error: "Pack ID is required." }, { status: 400 });
    }
    const validReasons = ["STOLEN", "RETURNED", "REASSIGNED", "OTHER", "ACTIVATED_BY_MISTAKE"] as const;
    if (typeof activeRemovalReason !== "string" || !validReasons.includes(activeRemovalReason as typeof validReasons[number])) {
      return NextResponse.json({ error: "Valid removal reason is required." }, { status: 400 });
    }
    const reason = activeRemovalReason as typeof validReasons[number];
    if (activeRemovalReasonText !== undefined && typeof activeRemovalReasonText !== "string") {
      return NextResponse.json({ error: "Reason description must be text." }, { status: 400 });
    }
    const reasonText = typeof activeRemovalReasonText === "string" ? activeRemovalReasonText.trim() : "";
    if (reason === "OTHER" && !reasonText) {
      return NextResponse.json({ error: "Reason description is required when selecting OTHER." }, { status: 400 });
    }
    const requestedTargetSlotId = typeof reassignToSlotId === "string" ? reassignToSlotId : "";
    if (reason === "REASSIGNED" && !requestedTargetSlotId) {
      return NextResponse.json({ error: "Target display is required when reassigning." }, { status: 400 });
    }
    if (destination !== undefined && typeof destination !== "string") {
      return NextResponse.json({ error: "Invalid inventory destination." }, { status: 400 });
    }
    if (typeof destination === "string" && !["BACK_STOCK", "RETURNED", "UNASSIGNED"].includes(destination)) {
      return NextResponse.json({ error: "Invalid inventory destination." }, { status: 400 });
    }
    const inventoryDestination = destination as "BACK_STOCK" | "RETURNED" | "UNASSIGNED" | undefined;

    const result = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      // Match the inventory/activation lock order: open shifts, pack, then displays.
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
      if (!pack) throw new RemovalError("Pack not found or access denied.", 404);
      if (pack.status !== "ACTIVE") throw new RemovalError("Only active packs can be removed from a display.");
      if (pack.sequenceLocked) throw new RemovalError("Pack is locked pending manager review.");

      const slotIds = [...new Set([pack.slot?.id, reason === "REASSIGNED" ? requestedTargetSlotId : null].filter((id): id is string => Boolean(id)))];
      if (slotIds.length > 0) {
        await tx.$queryRawUnsafe(
          `SELECT id FROM display_slots WHERE "storeId" = $1 AND id = ANY($2::text[]) ORDER BY id FOR UPDATE`,
          session.storeId,
          slotIds,
        );
      }

      if (openShifts.length > 0) {
        const completedAudits = await tx.inventoryAudit.findMany({
          where: { shiftId: { in: openShifts.map((shift) => shift.id) }, status: "COMPLETED" },
          select: { id: true },
        });
        if (completedAudits.length > 0) {
          throw new RemovalError("A closing audit is already complete for an open shift. Close the shift before changing active displays.");
        }
      }

      let targetSlot: { id: string; slotNumber: string; packId: string | null } | null = null;
      if (reason === "REASSIGNED") {
        targetSlot = await tx.displaySlot.findFirst({
          where: { id: requestedTargetSlotId, storeId: session.storeId },
          select: { id: true, slotNumber: true, packId: true },
        });
        if (!targetSlot) throw new RemovalError("Target display not found or access denied.", 404);
        if (targetSlot.packId && targetSlot.packId !== pack.id) throw new RemovalError("Target display is occupied.");
        if (targetSlot.id === pack.slot?.id) throw new RemovalError("Choose a different display from the pack's current display.", 400);
      }

      if (pack.slot) {
        const cleared = await tx.displaySlot.updateMany({
          where: { id: pack.slot.id, storeId: session.storeId, packId: pack.id },
          data: { packId: null },
        });
        if (cleared.count !== 1) throw new RemovalError("The pack's current display changed. Refresh and try again.");
      }

      if (targetSlot) {
        const assigned = await tx.displaySlot.updateMany({
          where: { id: targetSlot.id, storeId: session.storeId, packId: null },
          data: { packId: pack.id },
        });
        if (assigned.count !== 1) throw new RemovalError("Target display was assigned by another operation. Refresh and try again.");
      }

      let newStatus: PackStatus = reason === "ACTIVATED_BY_MISTAKE" || inventoryDestination === "BACK_STOCK" ? "BACK_STOCK" : inventoryDestination === "UNASSIGNED" ? pack.status : "RETURNED";
      if (reason === "STOLEN") newStatus = "RETURNED";
      if (reason === "REASSIGNED") newStatus = "ACTIVE";

      const updatedPack = await tx.pack.update({
        where: { id: pack.id },
        data: {
          status: newStatus,
          activeRemovalReason: reason === "ACTIVATED_BY_MISTAKE" ? null : reason,
          activeRemovalReasonText: reason === "ACTIVATED_BY_MISTAKE" ? null : reasonText || null,
          activeRemovalReasonAt: reason === "ACTIVATED_BY_MISTAKE" ? null : new Date(),
          activeRemovalSourceSlotId: reason === "ACTIVATED_BY_MISTAKE" ? null : pack.slot?.id ?? null,
          activeRemovalReversedAt: null,
          activeRemovalReversedById: null,
          reassignedToSlotId: targetSlot?.id ?? null,
        },
      });

      if (reason === "REASSIGNED" && targetSlot) {
        await tx.inventoryAuditLine.updateMany({
          where: { packId: pack.id, audit: { status: "OPEN", shift: { status: "OPEN" } } },
          data: { slotNumber: targetSlot.slotNumber },
        });
        await recordActivationInOpenAudits(tx, session.storeId, [{ id: pack.id, slotNumber: targetSlot.slotNumber }]);
      } else {
        // Inactive packs leave the open physical-audit scope until restored.
        await tx.inventoryAuditLine.deleteMany({
          where: { packId: pack.id, audit: { status: "OPEN", shift: { status: "OPEN" } } },
        });
      }

      const detail = reason === "ACTIVATED_BY_MISTAKE"
        ? `Returned mistakenly activated pack ${pack.packNumber ?? pack.serialNumber} from display ${pack.slot?.slotNumber ?? "unknown"} to back stock.`
        : reason === "REASSIGNED"
        ? `Reassigned pack ${pack.packNumber ?? pack.serialNumber} from display ${pack.slot?.slotNumber ?? "unknown"} to display ${targetSlot?.slotNumber ?? "unknown"}.`
        : `Removed pack ${pack.packNumber ?? pack.serialNumber} from display ${pack.slot?.slotNumber ?? "unknown"} with reason ${reason}${reasonText ? ` (${reasonText})` : ""}.`;
      const action = reason === "ACTIVATED_BY_MISTAKE" ? "RETURN_TO_BACKSTOCK" : reason === "REASSIGNED" ? "REASSIGN_DISPLAY" : "REMOVE_FROM_DISPLAY";
      await insertActivity(tx, session.storeId, session.userId, pack.id, action, detail);

      return updatedPack;
    }, { isolationLevel: "Serializable" });

    return NextResponse.json({ success: true, pack: result });
  } catch (error) {
    console.error(error);
    if (error instanceof RemovalError) return NextResponse.json({ error: error.message }, { status: error.status });
    if (error && typeof error === "object" && "code" in error && error.code === "P2034") {
      return NextResponse.json({ error: "Inventory changed during this request. Refresh and try again." }, { status: 409 });
    }
    return NextResponse.json({ error: "Unable to process pack removal." }, { status: 500 });
  }
}
