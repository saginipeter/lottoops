import type { ReportDocument } from "@/lib/report-document";
import { formatReportTimestamp } from "@/lib/report-timestamp";

export interface BackStockSummary {
  generatedAt: string;
  totalPackQuantity: number;
  totalRetailValue: number;
  costPayout95: number;
  packs?: Array<{
    serialNumber: string;
    packNumber: string | null;
    gameName: string;
    gameNumber: string;
    ticketQuantity: number | null;
    retailValue: number | string;
    receivedAt: string | Date;
    activatedAt: string | Date | null;
  }>;
}

function money(value: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(value);
}

export function buildBackStockSummaryDocument(summary: BackStockSummary): ReportDocument {
  const packRows = summary.packs ?? [];
  return {
    title: "Back Stock Summary Report",
    paper: "A4",
    metadata: [{ label: "Snapshot generated", value: formatReportTimestamp(summary.generatedAt) }],
    sections: [{
      title: "Current Back Stock Totals",
      columns: ["Total Pack Quantity", "Total Retail Value (100%)", "Cost Payout (95%)"],
      rows: [[summary.totalPackQuantity, money(summary.totalRetailValue), money(summary.costPayout95)]],
    }, {
      title: "Back Stock Packs",
      columns: ["Game", "Game #", "Pack #", "Serial", "Receiving Date", "Activation Date/Timestamp", "Qty", "Retail Value"],
      rows: packRows.map((pack) => [pack.gameName, pack.gameNumber, pack.packNumber, pack.serialNumber,
        formatReportTimestamp(pack.receivedAt), pack.activatedAt ? formatReportTimestamp(pack.activatedAt) : "Not activated",
        pack.ticketQuantity ?? 0, money(Number(pack.retailValue ?? 0))]),
    }],
    notes: ["Counts current BACK_STOCK packs for this store. This is a pack count, not a ticket count."],
  };
}
