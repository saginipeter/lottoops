import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isValidActivationNumber,
  normalizeCompleteScannedBarcode,
  normalizeReceivingPackBarcode,
  normalizeTrackableTicketBarcode,
} from "../scanner-validation";
import { getMobileBarcodeScanRegion, MOBILE_BARCODE_SCANNER_FPS } from "../mobile-scanner-config";

test("ticket scanner accepts only one complete barcode for a pack scan", () => {
  assert.equal(normalizeCompleteScannedBarcode("12345678901234"), "12345678901234");
  assert.equal(normalizeCompleteScannedBarcode(" 12345678901234 "), "12345678901234");
  assert.equal(normalizeCompleteScannedBarcode("1234567890123"), null);
  assert.equal(normalizeCompleteScannedBarcode("123456789012345"), null);
});

test("live ticket scans reject invalid 000 ticket suffixes before queueing", () => {
  assert.equal(normalizeTrackableTicketBarcode("12345678901001"), "12345678901001");
  assert.equal(normalizeTrackableTicketBarcode("12345678901000"), null);
  assert.equal(normalizeTrackableTicketBarcode("short"), null);
});

test("legacy receiving scanner accepts only the complete 14-digit pack barcode", () => {
  assert.equal(normalizeReceivingPackBarcode("12345678901001"), "12345678901001");
  assert.equal(normalizeReceivingPackBarcode("12345678901"), null);
  assert.equal(normalizeReceivingPackBarcode("123456789010011"), null);
  assert.equal(normalizeReceivingPackBarcode("1234-567-890-1001"), "12345678901001");
});

test("activation number is valid only when it contains exactly 19 digits", () => {
  assert.equal(isValidActivationNumber("1234567890123456789"), true);
  assert.equal(isValidActivationNumber("123456789012345678"), false);
  assert.equal(isValidActivationNumber("12345678901234567890"), false);
  assert.equal(isValidActivationNumber("123456789012345678A"), false);
});

test("mobile barcode camera uses a focused region at a moderate decode rate", () => {
  assert.equal(MOBILE_BARCODE_SCANNER_FPS, 8);
  assert.deepEqual(getMobileBarcodeScanRegion(360, 220), { width: 324, height: 96 });
  assert.deepEqual(getMobileBarcodeScanRegion(1280, 720), { width: 640, height: 160 });
});
