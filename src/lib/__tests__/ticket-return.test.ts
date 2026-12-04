import assert from "node:assert/strict";
import test from "node:test";
import { canReturnLatestTicket, formatRecordedTicketReturnDisplaySnapshot, formatTicketReturnDisplayNumber, getRecordedTicketReturnDisplaySnapshot, hasRecordedTicketReturnDisplaySnapshot, resolveTicketReturnDisplayNumber } from "@/lib/ticket-return";

test("all ticket-selling staff can return the matching latest sold ticket", () => {
  for (const role of ["EMPLOYEE", "SHIFT_LEAD", "MANAGER", "OWNER"]) {
    assert.equal(canReturnLatestTicket({ role, requestedBarcode: "ticket", latestBarcode: "ticket" }), true);
  }
});

test("returns reject read-only/unknown roles, missing sales and mismatched barcodes", () => {
  for (const role of ["AUDITOR", "PLATFORM_ADMIN", "unknown"]) {
    assert.equal(canReturnLatestTicket({ role, requestedBarcode: "ticket", latestBarcode: "ticket" }), false);
  }
  for (const latestBarcode of [null, "", "other"]) {
    assert.equal(canReturnLatestTicket({ role: "EMPLOYEE", requestedBarcode: "ticket", latestBarcode }), false);
  }
  assert.equal(canReturnLatestTicket({ role: "EMPLOYEE", requestedBarcode: "", latestBarcode: "" }), false);
});

test("return display identity uses an exact saved event snapshot and never falls back to current assignment", () => {
  assert.equal(resolveTicketReturnDisplayNumber(null, " 07 "), "07");
  assert.equal(resolveTicketReturnDisplayNumber(null, null), null);
  assert.equal(resolveTicketReturnDisplayNumber("08", null), "08", "other surfaces may still explicitly prefer current associations");
  const detail = `Staff returned ticket. to Display A. ${formatRecordedTicketReturnDisplaySnapshot("B")}`;
  assert.equal(getRecordedTicketReturnDisplaySnapshot(detail), "B");
  assert.equal(hasRecordedTicketReturnDisplaySnapshot(detail), true);
  assert.equal(getRecordedTicketReturnDisplaySnapshot("Old return notification said to Display A."), null, "legacy narrative is not an event-time record");
  const missing = formatRecordedTicketReturnDisplaySnapshot(null);
  assert.equal(hasRecordedTicketReturnDisplaySnapshot(missing), true);
  assert.equal(getRecordedTicketReturnDisplaySnapshot(missing), null, "an explicit unavailable marker remains null");
  assert.equal(hasRecordedTicketReturnDisplaySnapshot("Old return without marker to Display A"), false);
  assert.equal(formatTicketReturnDisplayNumber("08"), "Display 08");
  assert.equal(formatTicketReturnDisplayNumber(null), "Not available");
});
