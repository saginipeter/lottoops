import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getApiSession } from "@/lib/api-session";
import { canManageBackstock } from "@/lib/permissions";

class RestoreBackstockError extends Error {
  constructor(message: string, readonly status: number = 409) {
    super(message);
    this.name = "RestoreBackstockError";
  }
}

export async function POST(req: NextRequest) {
  const session = await getApiSession();
  if (!session) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  if (!canManageBackstock(session)) {
    return NextResponse.json({ error: "Back-stock management permission required." }, { status: 403 });
  }
  if (!prisma) return NextResponse.json({ error: "Database not connected" }, { status: 503 });

  const body = await req.json().catch(() => ({}));
  const packId = typeof body?.packId === "string" ? body.packId.trim() : "";
  if (!packId) return NextResponse.json({ error: "Pack ID is required." }, { status: 400 });

  try {
    const restored = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const locked = await tx.$queryRawUnsafe<Array<{ id: string }>>(
        `SELECT id FROM packs WHERE "storeId" = $1 AND id = $2 FOR UPDATE`,
        session.storeId,
        packId,
      );
      if (locked.length !== 1) throw new RestoreBackstockError("Pack not found or access denied.", 404);

      const pack = await tx.pack.findFirst({
        where: { id: packId, storeId: session.storeId },
        select: {
          id: true,
          status: true,
          serialNumber: true,
          packNumber: true,
          removalReason: true,
          removalReasonText: true,
          removalReasonAt: true,
          activeRemovalReason: true,
        },
      });
      if (!pack) throw new RestoreBackstockError("Pack not found or access denied.", 404);
      if (pack.status !== "RETURNED" || !pack.removalReason || pack.activeRemovalReason) {
        throw new RestoreBackstockError("Only a pack returned from back stock can be reversed here.");
      }

      const reason = pack.removalReason;
      const details = pack.removalReasonText?.trim();
      const updated = await tx.pack.updateMany({
        where: {
          id: pack.id,
          storeId: session.storeId,
          status: "RETURNED",
          removalReason: reason,
          removalReasonAt: pack.removalReasonAt,
          activeRemovalReason: null,
        },
        data: {
          status: "BACK_STOCK",
          removalReason: null,
          removalReasonText: null,
          removalReasonAt: null,
        },
      });
      if (updated.count !== 1) {
        throw new RestoreBackstockError("The pack changed while the reversal was being processed. Refresh and try again.");
      }

      await tx.$executeRawUnsafe(
        `INSERT INTO inventory_activity_logs
          (store_id, action, entity_type, entity_id, detail, performed_by_id, performed_by_name, terminal_id,
           expected_pack_quantity, recorded_pack_quantity, quantity_unit)
         VALUES ($1, 'RESTORE_TO_BACK_STOCK', 'PACK', $2, $3, $4, $5, NULL, NULL, NULL, NULL)`,
        session.storeId,
        pack.id,
        `Reversed ${reason.toLowerCase()} removal for pack ${pack.packNumber ?? pack.serialNumber}; restored it to back stock${details ? `. Recorded reason: ${details}` : ""}.`,
        session.userId,
        session.name,
      );

      return { id: pack.id, status: "BACK_STOCK" as const };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    return NextResponse.json({ success: true, pack: restored });
  } catch (error) {
    if (error instanceof RestoreBackstockError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error && typeof error === "object" && "code" in error && error.code === "P2034") {
      return NextResponse.json({ error: "Inventory changed during this request. Refresh and try again." }, { status: 409 });
    }
    console.error("[POST /api/packs/back-stock/restore]", error);
    return NextResponse.json({ error: "Unable to reverse this returned pack." }, { status: 500 });
  }
}
