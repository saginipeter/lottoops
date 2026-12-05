import { NextRequest, NextResponse } from "next/server";
import { getApiSession } from "@/lib/api-session";
import { canAccessReports } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { endOfReportDate, reportDateKey, startOfReportDate } from "@/lib/report-timestamp";

function addDays(dateKey: string, days: number): string | null {
  const date = new Date(`${dateKey}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime())) return null;
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export async function GET(request: NextRequest) {
  const session = await getApiSession();
  if (!session) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  if (!canAccessReports(session) || (session.role !== "OWNER" && session.role !== "MANAGER")) {
    return NextResponse.json({ error: "Manager or owner report access required." }, { status: 403 });
  }
  if (!prisma) return NextResponse.json({ error: "Database unavailable" }, { status: 503 });

  const { searchParams } = new URL(request.url);
  const today = reportDateKey(new Date()) ?? new Date().toISOString().slice(0, 10);
  const toKey = searchParams.get("to") ?? today;
  const fromKey = searchParams.get("from") ?? addDays(toKey, -29) ?? addDays(today, -29)!;
  const fromDate = startOfReportDate(fromKey);
  const toDate = endOfReportDate(toKey);
  if (!fromDate || !toDate || fromDate > toDate) {
    return NextResponse.json({ error: "Choose a valid audit date range. The start date must be on or before the end date." }, { status: 400 });
  }

  const terminalParam = searchParams.get("terminalId")?.trim().toUpperCase() ?? "";
  const terminalId = terminalParam && terminalParam !== "ALL" ? terminalParam : null;
  if (terminalId && !/^[A-Z0-9][A-Z0-9_-]{0,19}$/.test(terminalId)) {
    return NextResponse.json({ error: "Choose a valid terminal filter." }, { status: 400 });
  }

  const shiftParam = searchParams.get("shiftNumber")?.trim().toLowerCase() ?? "";
  let shiftNumberFilter: number | null | undefined;
  if (shiftParam === "unnumbered") shiftNumberFilter = null;
  else if (shiftParam) {
    const parsedShift = Number(shiftParam);
    if (!Number.isInteger(parsedShift) || (parsedShift !== 1 && parsedShift !== 2)) {
      return NextResponse.json({ error: "Shift filter must be Shift 1, Shift 2, or unnumbered." }, { status: 400 });
    }
    shiftNumberFilter = parsedShift;
  }

  try {
    const shifts = await prisma.shift.findMany({
      where: {
        storeId: session.storeId,
        openedAt: { gte: fromDate, lte: toDate },
        inventoryAudit: { isNot: null },
        ...(terminalId ? { terminalId } : {}),
        ...(shiftNumberFilter !== undefined ? { shiftNumber: shiftNumberFilter } : {}),
      },
      select: {
        id: true,
        shiftNumber: true,
        terminalId: true,
        status: true,
        openedAt: true,
        closedAt: true,
        openedBy: { select: { name: true } },
        inventoryAudit: { select: { id: true, status: true } },
      },
      orderBy: [{ openedAt: "desc" }, { terminalId: "asc" }, { shiftNumber: "asc" }],
    }) as Array<{
      id: string;
      shiftNumber: number | null;
      terminalId: string | null;
      status: string;
      openedAt: Date;
      closedAt: Date | null;
      openedBy: { name: string };
      inventoryAudit: { id: string; status: string } | null;
    }>;

    const audits = shifts.flatMap((shift) => shift.inventoryAudit ? [{
      auditId: shift.inventoryAudit.id,
      shiftId: shift.id,
      auditStatus: shift.inventoryAudit.status,
      shiftStatus: shift.status,
      shiftNumber: shift.shiftNumber,
      terminalId: shift.terminalId,
      openedAt: shift.openedAt.toISOString(),
      closedAt: shift.closedAt?.toISOString() ?? null,
      openedBy: shift.openedBy.name,
    }] : []);

    return NextResponse.json({ audits }, { headers: { "Cache-Control": "no-store, max-age=0", Pragma: "no-cache" } });
  } catch (error) {
    console.error("[GET /api/reports/physical-inventory-audits]", error);
    return NextResponse.json({ error: "Unable to load physical inventory audits for this store." }, { status: 500 });
  }
}
