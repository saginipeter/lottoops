import { normalizeBarcodeInput } from "./barcode";

/** Normalize a scanner value only when it contains one complete 14-digit barcode. */
export function normalizeCompleteScannedBarcode(value: string): string | null {
  const normalized = normalizeBarcodeInput(value).replace(/\D/g, "");
  return /^\d{14}$/.test(normalized) ? normalized : null;
}

/** Live ticket tracking cannot accept the invalid 000 ticket-number suffix. */
export function normalizeTrackableTicketBarcode(value: string): string | null {
  const normalized = normalizeCompleteScannedBarcode(value);
  if (!normalized || normalized.slice(11) === "000") return null;
  return normalized;
}

/** Receiving-session lookup expects the full 14-digit barcode, including suffix. */
export function normalizeReceivingPackBarcode(value: string): string | null {
  return normalizeCompleteScannedBarcode(value);
}

export function isValidActivationNumber(value: string): boolean {
  return /^\d{19}$/.test(value);
}
