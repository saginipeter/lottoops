import type { ReportDocument } from "@/lib/report-document";
import { expectedPhysicalTicketByDirection } from "@/lib/core-validation";
import { formatReportTimestamp } from "@/lib/report-timestamp";

export type TicketStatusLabel = "Active" | "In Backstock" | "Sold Out" | "Returned" | "Receiving";

export interface TicketStatusLookupResult {
  ticketBarcode: string;
  status: TicketStatusLabel;
  gameName: string;
  gameNumber: string;
  packNumber: string | null;
  serialNumber: string;
  displayNumber: string | null;
  trackedAt: string | null;
}

export function ticketStatusLabel(input: {
  packStatus: string;
  returned?: boolean;
  ticketWasTracked?: boolean;
  ticketNumber?: number;
  currentTicketNumber?: number | null;
  firstTicket?: number | null;
  ticketQuantity?: number | null;
  firstOrLastTicket?: string | null;
}): TicketStatusLabel {
  const { packStatus } = input;
  if (input.returned || packStatus === "RETURNED") return "Returned";
  switch (packStatus) {
    case "ACTIVE": {
      if (input.ticketWasTracked) return "Sold Out";
      if (input.ticketNumber == null || input.currentTicketNumber == null || input.ticketQuantity == null) return "Active";
      const remaining = Number(input.currentTicketNumber);
      const firstTicket = Number(input.firstTicket ?? 1);
      const quantity = Number(input.ticketQuantity);
      if (!Number.isInteger(remaining) || !Number.isInteger(firstTicket) || !Number.isInteger(quantity) ||
          input.ticketNumber < firstTicket || input.ticketNumber > quantity) return "Active";
      if (remaining <= 0) return "Sold Out";
      const nextPhysicalTicket = expectedPhysicalTicketByDirection(
        firstTicket, quantity, remaining, input.firstOrLastTicket,
      );
      if (nextPhysicalTicket === null) return "Active";
      const alreadySold = input.firstOrLastTicket === "LAST"
        ? input.ticketNumber > nextPhysicalTicket
        : input.ticketNumber < nextPhysicalTicket;
      return alreadySold ? "Sold Out" : "Active";
    }
    case "BACK_STOCK": return "In Backstock";
    case "SOLD_OUT":
    case "COMPLETED": return "Sold Out";
    case "RECEIVING": return "Receiving";
    default: return "Receiving";
  }
}

export function buildTicketStatusLookupDocument(result: TicketStatusLookupResult): ReportDocument {
  return {
    title: "Ticket Status Lookup",
    paper: "A4",
    metadata: [{ label: "Ticket barcode", value: result.ticketBarcode }],
    sections: [{
      title: "Current ticket and pack status",
      columns: ["Status", "Game", "Game #", "Pack #", "Pack serial", "Display #", "Ticket tracked at"],
      rows: [[
        result.status,
        result.gameName,
        result.gameNumber,
        result.packNumber,
        result.serialNumber,
        result.displayNumber,
        result.trackedAt ? formatReportTimestamp(result.trackedAt) : "Not recorded",
      ]],
    }],
    notes: ["Status is based on the current store-scoped pack record; a later recorded return takes precedence for this ticket."],
  };
}
