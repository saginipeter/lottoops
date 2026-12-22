import { NextRequest, NextResponse } from "next/server";
import { getApiSession } from "@/lib/api-session";
import { prisma } from "@/lib/prisma";
import { getAuditPhysicalTicket } from "@/lib/ticket-quantity";
import { sortByDisplayNumber } from "@/lib/display-number-order";

type AuditLineRecord = {
  id: string;
  packId: string;
  expectedTicket: number;
  beginningSource: string;
  endingExpectedTicket: number | null;
  beginningPhysicalTicket: number | null;
  endingPhysicalTicket: number | null;
  variance: number | null;
  slotNumber: string;
  pack: { serialNumber: string; status: string; currentTicketNumber: number | null; firstTicket: number | null; ticketQuantity: number | null; firstOrLastTicket: string | null; game: { name: string; ticketsPerPack: number | null } } | null;
};

type DisplaySlotRecord = {
  slotNumber: string;
  packId: string | null;
  pack: {
    id: string;
    serialNumber: string;
    currentTicketNumber: number | null;
    firstTicket: number | null;
    ticketQuantity: number | null;
    firstOrLastTicket: string | null;
    game: { name: string; ticketsPerPack: number | null };
  } | null;
};

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ auditId: string }> },
) {
  const session = await getApiSession();
  if (!session) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  if (session.role === "AUDITOR") return NextResponse.json({ error: "Auditor accounts can access finalized reports only." }, { status: 403 });
  if (!prisma) return NextResponse.json({ error: "Database not connected" }, { status: 503 });

  const { auditId } = await params;
  if (!auditId) return NextResponse.json({ error: "auditId is required." }, { status: 400 });

  try {
    const audit = await prisma.inventoryAudit.findFirst({
      where: { id: auditId, storeId: session.storeId },
      select: {
        id: true,
        status: true,
        shiftId: true,
        lines: { include: { pack: { select: { serialNumber: true, status: true, currentTicketNumber: true, firstTicket: true, ticketQuantity: true, firstOrLastTicket: true, game: { select: { name: true, ticketsPerPack: true } } } } } },
      },
    }) as { id: string; status: string; shiftId: string; lines: AuditLineRecord[] } | null;
    if (!audit) return NextResponse.json({ error: "Audit not found." }, { status: 404 });
    if ((session.role === "EMPLOYEE" || session.role === "SHIFT_LEAD") && session.shiftId !== audit.shiftId) {
      return NextResponse.json({ error: "You can only view the audit for your assigned numbered shift." }, { status: 403 });
    }

    const displaySlots = await prisma.displaySlot.findMany({
      where: { storeId: session.storeId, pack: { status: "ACTIVE" } },
      select: {
        slotNumber: true,
        packId: true,
        pack: {
          select: {
            id: true,
            serialNumber: true,
            currentTicketNumber: true,
            firstTicket: true,
            ticketQuantity: true,
            firstOrLastTicket: true,
            game: { select: { name: true, ticketsPerPack: true } },
          },
        },
      },
      orderBy: { slotNumber: "asc" },
    }) as DisplaySlotRecord[];

    const lineByPack = new Map(audit.lines.map((line) => [line.packId, line]));
    const activePacks = sortByDisplayNumber(displaySlots.flatMap((slot) => {
      if (!slot.pack || !slot.packId) return [];
      const line = lineByPack.get(slot.packId);
      const expectedTicket = getAuditPhysicalTicket({
        currentTicketNumber: slot.pack.currentTicketNumber,
        firstTicket: slot.pack.firstTicket,
        ticketQuantity: slot.pack.ticketQuantity ?? slot.pack.game.ticketsPerPack,
        firstOrLastTicket: slot.pack.firstOrLastTicket,
      });
      return [{
        packId: slot.packId,
        slotNumber: slot.slotNumber,
        serialNumber: slot.pack.serialNumber,
        gameName: slot.pack.game.name,
        currentTicketNumber: slot.pack.currentTicketNumber,
        firstTicket: slot.pack.firstTicket,
        ticketQuantity: slot.pack.ticketQuantity,
        firstOrLastTicket: slot.pack.firstOrLastTicket,
        ticketsPerPack: slot.pack.game.ticketsPerPack,
        lineId: line?.id ?? null,
        expectedTicket: line?.expectedTicket ?? expectedTicket,
        endingExpectedTicket: line?.endingExpectedTicket ?? null,
        beginningPhysicalTicket: line?.beginningPhysicalTicket ?? null,
        endingPhysicalTicket: line?.endingPhysicalTicket ?? null,
        variance: line?.variance ?? null,
        beginningSource: line?.beginningSource ?? "AWAITING_PHYSICAL_SCAN",
        noTicketToScan: false,
      }];
    }).concat(audit.lines.flatMap((line) => {
      if (line.pack?.status !== "SOLD_OUT" || displaySlots.some((slot) => slot.packId === line.packId)) return [];
      return [{
        packId: line.packId,
        slotNumber: line.slotNumber,
        serialNumber: line.pack.serialNumber,
        gameName: line.pack.game.name,
        currentTicketNumber: 0,
        firstTicket: line.pack.firstTicket,
        ticketQuantity: line.pack.ticketQuantity,
        firstOrLastTicket: line.pack.firstOrLastTicket,
        ticketsPerPack: line.pack.game.ticketsPerPack,
        lineId: line.id,
        expectedTicket: 0,
        endingExpectedTicket: line.endingExpectedTicket ?? 0,
        beginningPhysicalTicket: line.beginningPhysicalTicket,
        endingPhysicalTicket: line.endingPhysicalTicket ?? 0,
        variance: line.variance ?? 0,
        beginningSource: line.beginningSource,
        noTicketToScan: true,
      }];
    })), (pack) => pack.slotNumber);

    return NextResponse.json({
      audit: { id: audit.id, status: audit.status, shiftId: audit.shiftId },
      lines: audit.lines,
      activePacks,
      activeDisplayPackCount: activePacks.length,
      updatedAt: new Date().toISOString(),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[GET /api/inventory-audits/:auditId]", error);
    return NextResponse.json({ error: "Unable to load live audit status." }, { status: 500 });
  }
}
