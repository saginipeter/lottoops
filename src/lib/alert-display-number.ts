import { getRecordedTicketReturnDisplaySnapshot, hasRecordedTicketReturnDisplaySnapshot } from "@/lib/ticket-return";

const ticketRelatedAlertTypes = new Set([
  "LOW_TICKETS",
  "TICKET_EXCEPTION",
  "EXPECTED_TICKET_MISMATCH",
  "WRONG_PACK_OR_GAME",
  "DUPLICATE_PACK",
  "TICKET_RETURN_REVIEW",
  "RETURN_REQUEST",
  "INVENTORY_AUDIT_VARIANCE",
  "PACK_UPDATE",
]);

export function isTicketRelatedAlert(type: string): boolean {
  return ticketRelatedAlertTypes.has(type);
}

export function normalizeDisplayNumber(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const displayNumber = value.trim();
  if (!displayNumber || /^(?:[-—–]+|not\s+(?:recorded|available|assigned)|unassigned|unknown|n\/a)$/i.test(displayNumber)) return null;
  return displayNumber;
}

/** Read a display number that was saved in an alert's source detail at event time. */
export function getPersistedDisplayNumber(detail: string | null | undefined): string | null {
  if (!detail) return null;
  const match = detail.match(/\b(?:at|to|from)\s+Display\s+#?([A-Za-z0-9][A-Za-z0-9_-]*|[-—–]+|not\s+(?:recorded|available|assigned)|unassigned|unknown|n\/a)(?=\s|[.,;:]|$)/i);
  return normalizeDisplayNumber(match?.[1]);
}

export function resolveTicketAlertDisplayNumber(input: {
  type?: string;
  currentDisplayNumber?: unknown;
  detail?: string | null;
  auditDisplaySnapshot?: unknown;
}): string | null {
  if (input.type === "TICKET_RETURN_REVIEW") {
    return hasRecordedTicketReturnDisplaySnapshot(input.detail)
      ? normalizeDisplayNumber(getRecordedTicketReturnDisplaySnapshot(input.detail))
      : null;
  }
  const detailHasDisplaySnapshot = /\b(?:at|to|from)\s+Display\s+#?(?:[A-Za-z0-9][A-Za-z0-9_-]*|[-—–]+|not\s+(?:recorded|available|assigned)|unassigned|unknown|n\/a)(?=\s|[.,;:]|$)/i.test(input.detail ?? "");
  if (detailHasDisplaySnapshot) return getPersistedDisplayNumber(input.detail);
  return normalizeDisplayNumber(input.auditDisplaySnapshot)
    ?? normalizeDisplayNumber(input.currentDisplayNumber);
}

export function getOperationalAlertDisplayLabel(alert: {
  type: string;
  displayNumber?: unknown;
  detail?: string | null;
}): string | null {
  if (!isTicketRelatedAlert(alert.type)) return null;
  const displayNumber = resolveTicketAlertDisplayNumber({
    type: alert.type,
    currentDisplayNumber: alert.displayNumber,
    detail: alert.detail,
  });
  return `Display ${displayNumber ?? "not recorded"}`;
}
