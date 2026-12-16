import type { ReportDocument } from "@/lib/report-document";
import { formatReportTimestamp } from "@/lib/report-timestamp";

export interface TicketScanReportRow {
  id: string;
  ticketBarcode: string;
  scannedAt: string | Date;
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
  signedInAt: string | Date | null;
  endedAt: string | Date | null;
  ticketPrice: number | null;
}

export interface LoginReportRow {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  role: string;
  terminalId: string | null;
  shiftId: string | null;
  shiftNumber: number | null;
  signedInAt: string | Date;
  endedAt: string | Date | null;
  endedReason: string | null;
}

export function formatSecurityTimestamp(value: string | Date | null | undefined): string {
  if (!value) return "Not recorded";
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return "Not recorded";
  const formatted = new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h12",
    timeZone: "America/Chicago",
    timeZoneName: "short",
  }).format(date);
  return formatted;
}

function shiftLabel(shiftNumber: number | null): string {
  return shiftNumber == null ? "Unnumbered" : `Shift ${shiftNumber}`;
}

export function loginSessionStatus(row: Pick<LoginReportRow, "endedAt" | "endedReason">): string {
  if (!row.endedAt) return "Still signed in";
  if (row.endedReason === "LOGOUT") return "Signed out";
  if (row.endedReason === "SHIFT_CLOSED") return "Shift closed";
  if (row.endedReason === "SESSION_REPLACED") return "Replaced by new login";
  return "Session ended";
}

export function createTicketScanTimeReportDocument(
  rows: TicketScanReportRow[],
  range: { from: string; to: string },
): ReportDocument {
  return {
    title: "Ticket Scan Time Report",
    subtitle: "Successful ticket tracking events recorded by LottoOps. The scan time is the exact timestamp stored for each ticket event.",
    paper: "A4",
    metadata: [
      { label: "From", value: range.from },
      { label: "To", value: range.to },
      { label: "Ticket scans", value: rows.length },
    ],
    sections: [{
      title: "Ticket scan events",
      columns: ["Exact scan time", "Ticket barcode", "Game", "Pack", "Display", "Employee", "Terminal", "Shift", "Result"],
      rows: rows.map((row) => [
        formatSecurityTimestamp(row.scannedAt),
        row.ticketBarcode,
        `${row.gameName} #${row.gameNumber}`,
        row.packNumber ? `${row.packNumber} · ${row.packSerialNumber}` : row.packSerialNumber,
        row.displayNumber ?? "Not recorded",
        row.employeeName ?? "Not recorded",
        row.terminalId ?? "Not recorded",
        shiftLabel(row.shiftNumber),
        "Tracked successfully",
      ]),
      totals: ["Total scans", rows.length, "", "", "", "", "", "", ""],
    }],
    notes: [
      "This report is independent of Shift Report and is intended for operational and security review.",
      "Date filters use the store report timezone (America/Chicago).",
    ],
  };
}

export function createLoginReportDocument(
  rows: LoginReportRow[],
  range: { from: string; to: string },
): ReportDocument {
  const active = rows.filter((row) => !row.endedAt).length;
  return {
    title: "Login Report",
    subtitle: "Security audit of employee and management login sessions. A session without a sign-out timestamp is still active or did not record a logout.",
    paper: "A4",
    metadata: [
      { label: "From", value: range.from },
      { label: "To", value: range.to },
      { label: "Login sessions", value: rows.length },
      { label: "Still active", value: active },
    ],
    sections: [{
      title: "Login and logout sessions",
      columns: ["User", "Role", "Signed in", "Signed out", "Terminal", "Shift", "Status"],
      rows: rows.map((row) => [
        `${row.userName}\n${row.userEmail}`,
        row.role,
        formatSecurityTimestamp(row.signedInAt),
        formatSecurityTimestamp(row.endedAt),
        row.terminalId ?? "Not selected",
        shiftLabel(row.shiftNumber),
        loginSessionStatus(row),
      ]),
      totals: ["Total sessions", rows.length, "", "", "", "", `${active} active`],
    }],
    notes: [
      "This report is separate from Shift Report. It follows authentication sessions even when a user did not open or close a shift.",
      "Date filters include sessions that overlap the selected period, so an active login that began earlier is not hidden.",
      "All times are displayed in the store report timezone (America/Chicago), including seconds for investigation. A session ending at shift close is labeled separately from an explicit logout.",
    ],
  };
}

/** Keep the normal report timestamp helper available to callers that need minute-level context. */
export const formatSecurityReportDate = formatReportTimestamp;
