import type { ReportDocument } from "./report-document";
import { compareDisplayNumberLabels } from "./display-number-order";
import { formatReportTimestamp } from "./report-timestamp";

export interface MidShiftAuditSnapshot {
  generatedAt: string;
  storeName: string;
  shift: { id: string; shiftNumber: number | null; terminalId?: string | null; status: string; openedAt: string; closedAt?: string | null; openedBy: string };
  audit: { id: string; status: string; begunAt: string; begunBy: string; endedAt: string | null; endedBy: string | null };
  activeDisplayCount: number;
  activePacks: Array<{
    display: string;
    pack: string;
    game: string;
    direction: string;
    openingExpectedTicket: number | null;
    openingPhysicalTicket: number | null;
    currentExpectedTicket: number | null;
    closingPhysicalTicket: number | null;
    provisionalVariance: number | null;
    scanStatus: string;
  }>;
}

function formatTimestamp(value: string | null): string {
  if (!value) return "Not recorded";
  return formatReportTimestamp(value);
}
function formatReportTime(value: string | null): string {
  return value ? formatReportTimestamp(value) : "Not recorded";
}

export function buildMidShiftAuditSnapshotDocument(snapshot: MidShiftAuditSnapshot): ReportDocument {
  const historical = snapshot.shift.status === "CLOSED";
  const activeRows = snapshot.activePacks.length
    ? [...snapshot.activePacks].sort((left, right) => compareDisplayNumberLabels(left.display, right.display)).map((line) => [
        line.display,
        line.pack,
        line.game,
        line.direction,
        line.openingExpectedTicket ?? "Not recorded",
        line.openingPhysicalTicket ?? "Not scanned",
        line.currentExpectedTicket ?? "Not recorded",
        line.closingPhysicalTicket ?? "Not scanned",
        line.provisionalVariance == null ? "Not available" : `${line.provisionalVariance > 0 ? "+" : ""}${line.provisionalVariance}`,
        historical ? line.closingPhysicalTicket == null ? "Closing scan needed" : "Recorded" : line.scanStatus,
      ])
    : [["—", "—", "—", "—", "—", "—", "—", "—", "—", "No active display packs in scope"]];

  return {
    title: "Physical Inventory Audit Report",
    subtitle: snapshot.storeName,
    paper: "A4",
    metadata: [
      { label: "Shift", value: snapshot.shift.shiftNumber == null ? "Unnumbered" : `Shift ${snapshot.shift.shiftNumber}` },
      { label: "Shift status", value: snapshot.shift.status },
      { label: "Terminal", value: snapshot.shift.terminalId ?? "Not recorded" },
      { label: "Shift opened", value: formatTimestamp(snapshot.shift.openedAt) },
      ...(snapshot.shift.closedAt ? [{ label: "Shift closed", value: formatTimestamp(snapshot.shift.closedAt) }] : []),
      { label: "Shift opened by", value: snapshot.shift.openedBy },
      { label: "Audit status", value: historical
        ? snapshot.audit.status === "COMPLETED" ? "Closing audit complete; historical record" : "Historical record; closing audit incomplete"
        : snapshot.audit.status === "COMPLETED" ? "Closing audit complete; shift remains open" : "In progress" },
      { label: "Audit begun", value: formatTimestamp(snapshot.audit.begunAt) },
      { label: "Audit begun by", value: snapshot.audit.begunBy },
      { label: "Audit ended", value: formatReportTime(snapshot.audit.endedAt) },
      { label: "Audit ended by", value: snapshot.audit.endedBy ?? "Not recorded" },
      { label: historical ? "Report generated at" : "Snapshot generated at", value: formatReportTime(snapshot.generatedAt) },
      { label: "Active displays in scope", value: snapshot.activeDisplayCount },
    ],
    sections: [{
      title: historical ? "Recorded Physical Inventory Audit" : "Current Physical Audit Snapshot",
      columns: ["Display #", "Pack", "Game", "Direction", "Opening expected", "Opening physical", historical ? "Closing expected" : "Current expected", "Closing physical", historical ? "Closing variance" : "Provisional variance", "Status"],
      rows: activeRows,
    }],
    notes: historical ? [
      "This report uses physical readings and display assignments recorded for the selected closed shift; it does not use current live display assignments.",
      "Closing physical readings and ticket variances are the values saved with the historical audit. Missing scans are not zero.",
      "This report is limited to physical inventory audit readings and does not replace the finalized shift ticket-tracking or Register Scratch Off Sales report.",
    ] : [
      "This is a read-only snapshot of a shift that is still open. It does not close the shift or complete an audit.",
      "Active display membership, current expected ticket, physical scans, and variance are as of the generated timestamp above.",
      "Any closing physical scan and variance shown before shift close are provisional and may change; missing scans are not zero.",
      "Opening expected and physical readings are the values recorded at the opening audit. This snapshot is not the finalized shift ticket-tracking or Register Scratch Off Sales report.",
    ],
  };
}

export async function loadMidShiftAuditSnapshotDocument(auditId: string): Promise<ReportDocument> {
  const response = await fetch(`/api/inventory-audits/${encodeURIComponent(auditId)}/snapshot`, { cache: "no-store" });
  if (!response.ok) throw new Error("Unable to load the current audit snapshot.");
  const snapshot = await response.json() as MidShiftAuditSnapshot;
  return buildMidShiftAuditSnapshotDocument(snapshot);
}
