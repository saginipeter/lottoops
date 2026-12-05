import { NextResponse } from "next/server";
import { getApiSession } from "@/lib/api-session";
import { canAccessReports } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const session = await getApiSession();
  if (!session) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  if (!canAccessReports(session) || (session.role !== "OWNER" && session.role !== "MANAGER")) {
    return NextResponse.json({ error: "Manager or owner report access required." }, { status: 403 });
  }
  if (!prisma) return NextResponse.json({ error: "Database unavailable" }, { status: 503 });

  try {
    const shifts = await prisma.shift.findMany({
      where: { storeId: session.storeId, status: "OPEN" },
      select: {
        shiftNumber: true,
        terminalId: true,
        openedAt: true,
        openedBy: { select: { name: true } },
        inventoryAudit: { select: { id: true, status: true } },
      },
      orderBy: [{ terminalId: "asc" }, { shiftNumber: "asc" }, { openedAt: "desc" }],
    }) as Array<{
      shiftNumber: number | null;
      terminalId: string | null;
      openedAt: Date;
      openedBy: { name: string };
      inventoryAudit: { id: string; status: string } | null;
    }>;

    const audits = shifts.flatMap((shift) => shift.inventoryAudit ? [{
      auditId: shift.inventoryAudit.id,
      auditStatus: shift.inventoryAudit.status,
      shiftNumber: shift.shiftNumber,
      terminalId: shift.terminalId,
      openedAt: shift.openedAt.toISOString(),
      openedBy: shift.openedBy.name,
    }] : []);

    return NextResponse.json({ audits }, { headers: { "Cache-Control": "no-store, max-age=0", Pragma: "no-cache" } });
  } catch (error) {
    console.error("[GET /api/reports/physical-inventory-audits]", error);
    return NextResponse.json({ error: "Unable to load open physical inventory audits." }, { status: 500 });
  }
}
