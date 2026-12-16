import assert from "node:assert/strict";
import test from "node:test";
import {
  createLoginReportDocument,
  createTicketScanTimeReportDocument,
  formatSecurityTimestamp,
  loginSessionStatus,
} from "../security-report-documents";

const scanRow = {
  id: "scan-1",
  ticketBarcode: "12345678901001",
  scannedAt: "2026-12-15T02:34:56.789Z",
  packSerialNumber: "PACK-1",
  packNumber: "0001",
  gameNumber: "1234",
  gameName: "Lucky Game",
  displayNumber: "7",
  employeeId: "employee-1",
  employeeName: "Night Operator",
  employeeEmail: "night@example.test",
  employeeRole: "EMPLOYEE",
  terminalId: "T2",
  shiftId: "shift-2",
  shiftNumber: 2,
  loginSessionId: "login-1",
  signedInAt: "2026-12-15T01:00:00.000Z",
  endedAt: null,
  ticketPrice: 5,
};

const loginRow = {
  id: "login-1",
  userId: "employee-1",
  userName: "Night Operator",
  userEmail: "night@example.test",
  role: "EMPLOYEE",
  terminalId: "T2",
  shiftId: "shift-2",
  shiftNumber: 2,
  signedInAt: "2026-12-15T01:00:00.000Z",
  endedAt: "2026-12-15T04:00:00.000Z",
  endedReason: "LOGOUT",
};

test("security timestamp includes seconds and store timezone", () => {
  assert.equal(formatSecurityTimestamp(scanRow.scannedAt), "Dec 14, 2026, 8:34:56 PM CST");
});

test("ticket scan document preserves the exact scan time and stays independent from shift report", () => {
  const report = createTicketScanTimeReportDocument([scanRow], { from: "2026-12-15", to: "2026-12-15" });
  assert.equal(report.title, "Ticket Scan Time Report");
  assert.match(String(report.sections[0].rows[0][0]), /8:34:56 PM/);
  assert.equal(report.sections[0].rows[0][1], "12345678901001");
  assert.equal(report.sections[0].rows[0][8], "Tracked successfully");
});

test("login document shows explicit logout and distinguishes automatic session endings", () => {
  const report = createLoginReportDocument([loginRow], { from: "2026-12-15", to: "2026-12-15" });
  assert.equal(report.title, "Login Report");
  assert.equal(report.sections[0].rows[0][6], "Signed out");
  assert.equal(loginSessionStatus({ endedAt: "2026-12-15T04:00:00.000Z", endedReason: "SHIFT_CLOSED" }), "Shift closed");
  assert.equal(loginSessionStatus({ endedAt: "2026-12-15T04:00:00.000Z", endedReason: "SESSION_REPLACED" }), "Replaced by new login");
  assert.equal(loginSessionStatus({ endedAt: null, endedReason: null }), "Still signed in");
});
