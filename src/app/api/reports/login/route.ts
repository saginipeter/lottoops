import { NextRequest, NextResponse } from "next/server";
import { getApiSession } from "@/lib/api-session";
import { isManagerOrAbove } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { parseSecurityReportDateRange } from "@/lib/security-report-range";

interface LoginAuditRow {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  role: string;
  terminalId: string | null;
  shiftId: string | null;
  shiftNumber: number | null;
  signedInAt: Date;
  endedAt: Date | null;
  endedReason: string | null;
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
  const status = request.nextUrl.searchParams.get("status")?.trim().toUpperCase() || null;
  if (status && status !== "ACTIVE" && status !== "ENDED") {
    return NextResponse.json({ error: "Status filter must be Active or Ended." }, { status: 400 });
  }

  try {
    const queryRaw = prisma.$queryRawUnsafe as (query: string, ...values: unknown[]) => Promise<LoginAuditRow[]>;
    let rows: LoginAuditRow[];
    try {
      rows = await queryRaw(`
      SELECT ls.id,
             ls.user_id AS "userId",
             u.name AS "userName",
             u.email AS "userEmail",
             u.role AS role,
             ls.terminal_id AS "terminalId",
             ls.shift_id AS "shiftId",
             s.shift_number AS "shiftNumber",
             ls.signed_in_at AS "signedInAt",
             ls.ended_at AS "endedAt",
             ls.ended_reason AS "endedReason"
        FROM login_sessions ls
        JOIN users u ON u.id = ls.user_id AND u.store_id = ls.store_id
        LEFT JOIN shifts s ON s.id = ls.shift_id AND s."storeId" = ls.store_id
       WHERE ls.store_id = $1
         AND ls.signed_in_at <= $3
         AND (ls.ended_at IS NULL OR ls.ended_at >= $2)
         AND ($4::text IS NULL OR ls.terminal_id = $4)
         AND ($5::text IS NULL OR ls.user_id = $5)
         AND ($6::text IS NULL OR ($6 = 'ACTIVE' AND ls.ended_at IS NULL) OR ($6 = 'ENDED' AND ls.ended_at IS NOT NULL))
       ORDER BY ls.signed_in_at DESC, ls.id DESC
       LIMIT 1000
      `, session.storeId, range.fromDate, range.toDate, terminalId, employeeId, status);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!message.includes("ended_reason") && !message.includes("42703") && !message.includes("P2022")) throw error;
      rows = await queryRaw(`
        SELECT ls.id,
               ls.user_id AS "userId",
               u.name AS "userName",
               u.email AS "userEmail",
               u.role AS role,
               ls.terminal_id AS "terminalId",
               ls.shift_id AS "shiftId",
               s.shift_number AS "shiftNumber",
               ls.signed_in_at AS "signedInAt",
               ls.ended_at AS "endedAt",
               NULL::text AS "endedReason"
          FROM login_sessions ls
          JOIN users u ON u.id = ls.user_id AND u.store_id = ls.store_id
          LEFT JOIN shifts s ON s.id = ls.shift_id AND s."storeId" = ls.store_id
         WHERE ls.store_id = $1
           AND ls.signed_in_at <= $3
           AND (ls.ended_at IS NULL OR ls.ended_at >= $2)
           AND ($4::text IS NULL OR ls.terminal_id = $4)
           AND ($5::text IS NULL OR ls.user_id = $5)
           AND ($6::text IS NULL OR ($6 = 'ACTIVE' AND ls.ended_at IS NULL) OR ($6 = 'ENDED' AND ls.ended_at IS NOT NULL))
         ORDER BY ls.signed_in_at DESC, ls.id DESC
         LIMIT 1000
      `, session.storeId, range.fromDate, range.toDate, terminalId, employeeId, status);
    }

    return NextResponse.json({
      from: range.from,
      to: range.to,
      rows,
      truncated: rows.length === 1000,
    }, { headers: { "Cache-Control": "no-store, max-age=0", Pragma: "no-cache" } });
  } catch (error) {
    console.error("[GET /api/reports/login]", error);
    return NextResponse.json({ error: "Unable to load login activity." }, { status: 500 });
  }
}
