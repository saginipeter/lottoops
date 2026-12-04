export function canReturnLatestTicket({
  role,
  requestedBarcode,
  latestBarcode,
}: {
  role: string;
  requestedBarcode: string;
  latestBarcode: string | null;
}): boolean {
  return ["EMPLOYEE", "SHIFT_LEAD", "MANAGER", "OWNER"].includes(role) &&
    Boolean(requestedBarcode) && requestedBarcode === latestBarcode;
}

export function resolveTicketReturnDisplayNumber(
  currentDisplayNumber: string | null | undefined,
  historicalDisplayNumber: string | null | undefined,
): string | null {
  return currentDisplayNumber?.trim() || historicalDisplayNumber?.trim() || null;
}

export function formatTicketReturnDisplayNumber(displayNumber: string | null | undefined): string {
  const value = displayNumber?.trim();
  return value ? `Display ${value}` : "Not available";
}

const RETURN_DISPLAY_SNAPSHOT_MARKER = "[RETURN_REQUEST_ORIGINAL_DISPLAY]";

/** A tagged sentence stored in the existing return-review notification detail. */
export function formatRecordedTicketReturnDisplaySnapshot(displayNumber: string | null | undefined): string {
  const value = displayNumber?.trim();
  return `Recorded original ticket display number at sale time: ${value ? `Display ${value}` : "Not available"}. ${RETURN_DISPLAY_SNAPSHOT_MARKER}`;
}

/** Read only the explicit return marker; ordinary historical prose is not authoritative. */
export function getRecordedTicketReturnDisplaySnapshot(detail: string | null | undefined): string | null {
  if (!detail) return null;
  const match = detail.match(/(?:^|\s)Recorded original ticket display number at sale time: (?:Display ([^\r\n]+?)|Not available)\. \[RETURN_REQUEST_ORIGINAL_DISPLAY\](?=\s|$)/);
  return match?.[1]?.trim() || null;
}

export function hasRecordedTicketReturnDisplaySnapshot(detail: string | null | undefined): boolean {
  return Boolean(detail && detail.includes(RETURN_DISPLAY_SNAPSHOT_MARKER));
}
