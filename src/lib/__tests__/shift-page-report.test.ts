import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

test("recent closed shift projection includes the ID used to load its report", () => {
  const pageSource = readFileSync("src/app/(dashboard)/shifts/page.tsx", "utf8");
  const clientSource = readFileSync("src/components/shifts/shift-pos.tsx", "utf8");
  const recentShiftStart = pageSource.indexOf("const recentClosedShift = openShift");
  const recentShiftEnd = pageSource.indexOf("let inventoryAudit", recentShiftStart);
  assert.ok(recentShiftStart >= 0 && recentShiftEnd > recentShiftStart, "recent closed-shift query should remain present");
  const recentShiftQuery = pageSource.slice(recentShiftStart, recentShiftEnd);
  assert.match(recentShiftQuery, /status: "CLOSED"/);
  assert.match(recentShiftQuery, /id:\s*true/);
  assert.match(clientSource, /loadShiftReportDocument\(recentClosedShift\.id\)/);
});
