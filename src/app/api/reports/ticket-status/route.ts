import { NextRequest, NextResponse } from "next/server";
import { normalizeBarcodeInput, parseBarcode } from "@/lib/barcode";
import { getApiSession } from "@/lib/api-session";
import { canAccessReports } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { ticketStatusLabel } from "@/lib/ticket-status-report";

interface ReturnRow {
  status: string;
  returnedAt: Date | string;
}

interface TrackedRow {
  scannedAt: Date | string;
}

export async function GET(req: NextRequest) {
  const session = await getApiSession();
  if (!session) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  if (!canAccessReports(session)) return NextResponse.json({ error: "Reports access required." }, { status: 403 });
  if (!prisma) return NextResponse.json({ error: "Database unavailable" }, { status: 503 });

  const rawTicket = req.nextUrl.searchParams.get("ticket")?.trim() ?? "";
  const ticketBarcode = normalizeBarcodeInput(rawTicket).replace(/\D/g, "");
  const ticketSuffix = Number(ticketBarcode.slice(11));
  if (!/^\d{14}$/.test(ticketBarcode) || !Number.isInteger(ticketSuffix) || ticketSuffix < 1 || ticketSuffix > 999) {
    return NextResponse.json({ error: "Enter or scan a complete 14-digit ticket barcode with ticket number 001 through 999." }, { status: 400 });
  }

  const parsed = parseBarcode(ticketBarcode);
  const gameNumbers = [...new Set([parsed.gameNumber, parsed.gameNumber.replace(/^0+(?=\d)/, "")])];
  const packNumbers = [...new Set([parsed.packNumber, parsed.packNumber.replace(/^0+(?=\d)/, "")])];

  try {
    const queryRaw = prisma.$queryRawUnsafe as (query: string, ...values: unknown[]) => Promise<unknown>;
    const pack = await prisma.pack.findFirst({
      where: {
        storeId: session.storeId,
        gameNumber: { in: gameNumbers },
        packNumber: { in: packNumbers },
      },
      select: {
        id: true,
        serialNumber: true,
        packNumber: true,
        status: true,
        currentTicketNumber: true,
        firstTicket: true,
        ticketQuantity: true,
        firstOrLastTicket: true,
        game: { select: { name: true, gameNumber: true } },
        slot: { select: { slotNumber: true } },
      },
    });

    if (!pack) return NextResponse.json({ found: false });
    const ticketQuantity = Number(pack.ticketQuantity ?? 0);
    const firstTicket = Number(pack.firstTicket ?? 1);
    if (ticketSuffix < firstTicket || ticketSuffix > ticketQuantity) {
      return NextResponse.json({ found: false, error: "The ticket number is outside the recorded pack range." });
    }

    const trackedRows = await queryRaw(
      `SELECT scanned_at AS "scannedAt"
         FROM live_scan_events
        WHERE store_id = $1 AND pack_id = $2 AND ticket_barcode = $3
        ORDER BY scanned_at DESC LIMIT 1`,
      session.storeId,
      pack.id,
      ticketBarcode,
    ) as TrackedRow[];
    const trackedAt = trackedRows[0]?.scannedAt ?? null;

    let returnedAt: Date | string | null = null;
    const returnTable = await queryRaw(
      `SELECT to_regclass('ticket_return_requests') IS NOT NULL AS "exists"`,
    ) as Array<{ exists: boolean }>;
    if (returnTable[0]?.exists) {
      const returnedRows = await queryRaw(
        `SELECT status, created_at AS "returnedAt"
           FROM ticket_return_requests
          WHERE store_id = $1 AND pack_id = $2 AND ticket_barcode = $3
            AND status IN ('RETURNED_PENDING_REVIEW', 'RETURN_REVIEW_APPROVED', 'RETURN_REVIEW_DENIED')
          ORDER BY created_at DESC LIMIT 1`,
        session.storeId,
        pack.id,
        ticketBarcode,
      ) as ReturnRow[];
      returnedAt = returnedRows[0]?.returnedAt ?? null;
    }

    const isReturned = returnedAt !== null && (!trackedAt || new Date(returnedAt).getTime() >= new Date(trackedAt).getTime());
    return NextResponse.json({
      found: true,
      ticketBarcode,
      status: ticketStatusLabel({
        packStatus: pack.status,
        returned: isReturned,
        ticketWasTracked: trackedAt !== null,
        ticketNumber: ticketSuffix,
        currentTicketNumber: pack.currentTicketNumber,
        firstTicket: pack.firstTicket,
        ticketQuantity: pack.ticketQuantity,
        firstOrLastTicket: pack.firstOrLastTicket,
      }),
      trackedAt,
      pack: {
        serialNumber: pack.serialNumber,
        packNumber: pack.packNumber,
        gameNumber: pack.game.gameNumber,
        gameName: pack.game.name,
        displayNumber: pack.slot?.slotNumber ?? null,
      },
    });
  } catch (error) {
    console.error("[GET /api/reports/ticket-status]", error);
    return NextResponse.json({ error: "Unable to look up ticket status." }, { status: 500 });
  }
}
