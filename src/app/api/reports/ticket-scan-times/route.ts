import { NextRequest, NextResponse } from "next/server";
import { getApiSession } from "@/lib/api-session";
import { isManagerOrAbove } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { parseSecurityReportDateRange } from "@/lib/security-report-range";

interface TicketScanRow {
  id: string;
  ticketBarcode: string;
  scannedAt: Date;
  packSerialNumber: string;
  packNumber: string | null;
  gameNumber: string;
  gameName: string;
  displayNumber: string | null;
  employeeId: string | null;
  employeeName: string | null;
  employeeEmail: string | null;
  employeeRole: string | null;
  terminalId: string | null;
  shiftId: string;
  shiftNumber: number | null;
  loginSessionId: string | null;
  signedInAt: Date | null;
  endedAt: Date | null;
  ticketPrice: number | string | null;
}

export async function GET(request: NextRequest) {
  const session = await getApiSession();
  if (!session) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  if (!isManagerOrAbove(session)) return NextResponse.json({ error: "Manager or owner report access required." }, { status: 403 });
  if (!prisma) return NextResponse.json({ error: "Database unavailable" }, { status: 503 });

  const range = parseSecurityReportDateRange(request.nextUrl.searchParams);
  if ("error" in range) return NextResponse.json({ error: range.error }, { status: 400 });

  const terminalId = request.nextUrl.searchParams.get("terminalId")?.trim().toUpperCase() || null;
  const employeeId = request.nextUrl.searchParams.get("employeeId")?.trim() || null;
  const shiftParam = request.nextUrl.searchParams.get("shiftNumber")?.trim().toLowerCase() || null;
  let shiftNumber: number | null | undefined;
  if (shiftParam === "unnumbered") shiftNumber = null;
  else if (shiftParam) {
    const parsed = Number(shiftParam);
    if (!Number.isInteger(parsed) || (parsed !== 1 && parsed !== 2)) {
      return NextResponse.json({ error: "Shift filter must be Shift 1, Shift 2, or unnumbered." }, { status: 400 });
    }
    shiftNumber = parsed;
  }

  try {
    const queryRaw = prisma.$queryRawUnsafe as (query: string, ...values: unknown[]) => Promise<TicketScanRow[]>;
    const rows = await queryRaw(`
      SELECT e.id,
             e.ticket_barcode AS "ticketBarcode",
             e.scanned_at AS "scannedAt",
             p."serialNumber" AS "packSerialNumber",
             p."packNumber" AS "packNumber",
             g."gameNumber" AS "gameNumber",
             g.name AS "gameName",
             e.display_number AS "displayNumber",
             e.scanned_by_id AS "employeeId",
             u.name AS "employeeName",
             u.email AS "employeeEmail",
             u.role AS "employeeRole",
             e.terminal_id AS "terminalId",
             e.shift_id AS "shiftId",
             s.shift_number AS "shiftNumber",
             e.login_session_id AS "loginSessionId",
             ls.signed_in_at AS "signedInAt",
             ls.ended_at AS "endedAt",
             e.ticket_price AS "ticketPrice"
        FROM live_scan_events e
        JOIN packs p ON p.id = e.pack_id AND p."storeId" = e.store_id
        JOIN games g ON g.id = p."gameId" AND g."storeId" = e.store_id
        LEFT JOIN users u ON u.id = e.scanned_by_id
        LEFT JOIN shifts s ON s.id = e.shift_id AND s."storeId" = e.store_id
        LEFT JOIN login_sessions ls ON ls.id = e.login_session_id AND ls.store_id = e.store_id
       WHERE e.store_id = $1
         AND e.scanned_at >= $2
         AND e.scanned_at <= $3
         AND ($4::text IS NULL OR e.terminal_id = $4)
         AND ($5::text IS NULL OR e.scanned_by_id = $5)
         AND ($6::int IS NULL OR s.shift_number = $6)
       ORDER BY e.scanned_at DESC, e.id DESC
       LIMIT 2000
    `, session.storeId, range.fromDate, range.toDate, terminalId, employeeId, shiftNumber === undefined ? null : shiftNumber);

    return NextResponse.json({
      from: range.from,
      to: range.to,
      rows: rows.map((row: TicketScanRow) => ({
        ...row,
        ticketPrice: row.ticketPrice == null ? null : Number(row.ticketPrice),
      })),
      truncated: rows.length === 2000,
    }, { headers: { "Cache-Control": "no-store, max-age=0", Pragma: "no-cache" } });
  } catch (error) {
    console.error("[GET /api/reports/ticket-scan-times]", error);
    return NextResponse.json({ error: "Unable to load ticket scan times." }, { status: 500 });
  }
}
