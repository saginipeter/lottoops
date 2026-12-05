import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { NextRequest } from "next/server";
import { endOfReportDate, startOfReportDate } from "../report-timestamp";

const require = createRequire(import.meta.url);

test("physical inventory audit report lists store-scoped open and historical audits with date and terminal/shift filters", async (context) => {
  const paths = ["../api-session", "../permissions", "../prisma"].map((path) => require.resolve(path));
  const originals = paths.map((path) => require.cache[path]);
  let session: { role: string; storeId: string } | null = null;
  const queries: unknown[] = [];
  const auditRows = [
    { id: "shift-t1-2", shiftNumber: 2, terminalId: "T1", status: "OPEN", openedAt: new Date("2026-12-04T08:00:00.000Z"), closedAt: null, openedBy: { name: "T1 Shift 2 opener" }, inventoryAudit: { id: "audit-t1-2", status: "OPEN" } },
    { id: "shift-t1-1", shiftNumber: 1, terminalId: "T1", status: "CLOSED", openedAt: new Date("2026-12-03T08:00:00.000Z"), closedAt: new Date("2026-12-03T16:00:00.000Z"), openedBy: { name: "T1 Shift 1 opener" }, inventoryAudit: { id: "audit-t1-1", status: "COMPLETED" } },
    { id: "shift-t2-2", shiftNumber: 2, terminalId: "T2", status: "CLOSED", openedAt: new Date("2026-12-02T08:00:00.000Z"), closedAt: new Date("2026-12-02T16:00:00.000Z"), openedBy: { name: "T2 Shift 2 opener" }, inventoryAudit: { id: "audit-t2-2", status: "COMPLETED" } },
    { id: "shift-t2-1", shiftNumber: 1, terminalId: "T2", status: "CLOSED", openedAt: new Date("2026-12-01T08:00:00.000Z"), closedAt: new Date("2026-12-01T16:00:00.000Z"), openedBy: { name: "T2 Shift 1 opener" }, inventoryAudit: { id: "audit-t2-1", status: "COMPLETED" } },
  ];
  const prisma = {
    shift: {
      findMany: async (query: unknown) => {
        queries.push(query);
        return auditRows;
      },
    },
  };
  const replacements = [
    { getApiSession: async () => session },
    { canAccessReports: () => true },
    { prisma },
  ];
  paths.forEach((path, index) => {
    require.cache[path] = { id: path, filename: path, loaded: true, exports: replacements[index] } as NodeJS.Module;
  });
  context.after(() => paths.forEach((path, index) => {
    if (originals[index]) require.cache[path] = originals[index];
    else delete require.cache[path];
  }));

  const { GET } = await import("../../app/api/reports/physical-inventory-audits/route");
  const request = (query = "") => new NextRequest(`http://localhost/api/reports/physical-inventory-audits${query}`);
  assert.equal((await GET(request())).status, 401);
  assert.equal(queries.length, 0, "unauthenticated users must not query shift data");

  session = { role: "EMPLOYEE", storeId: "employee-store" };
  assert.equal((await GET(request())).status, 403);
  session = { role: "SHIFT_LEAD", storeId: "lead-store" };
  assert.equal((await GET(request())).status, 403);
  session = { role: "AUDITOR", storeId: "auditor-store" };
  assert.equal((await GET(request())).status, 403);
  assert.equal(queries.length, 0, "non-manager roles must not query operational shift data");

  session = { role: "MANAGER", storeId: "manager-store" };
  const allResponse = await GET(request("?from=2026-12-01&to=2026-12-05"));
  assert.equal(allResponse.status, 200);
  assert.equal(allResponse.headers.get("cache-control"), "no-store, max-age=0");
  const allBody = await allResponse.json();
  assert.deepEqual(allBody.audits.map((audit: { auditId: string }) => audit.auditId), ["audit-t1-2", "audit-t1-1", "audit-t2-2", "audit-t2-1"]);
  assert.equal(allBody.audits[0].shiftStatus, "OPEN");
  assert.equal(allBody.audits[1].shiftStatus, "CLOSED");
  assert.equal(allBody.audits[1].closedAt, "2026-12-03T16:00:00.000Z");
  const baseWhere = (queries[0] as { where: Record<string, unknown> }).where;
  assert.equal(baseWhere.storeId, "manager-store");
  assert.deepEqual(baseWhere.openedAt, { gte: startOfReportDate("2026-12-01"), lte: endOfReportDate("2026-12-05") });
  assert.deepEqual(baseWhere.inventoryAudit, { isNot: null });
  assert.equal(baseWhere.status, undefined, "historical closed shifts and currently open shifts are both included");

  const combinations = [
    ["T1", "1"], ["T1", "2"], ["T2", "1"], ["T2", "2"],
  ] as const;
  for (const [terminalId, shiftNumber] of combinations) {
    const response = await GET(request(`?from=2026-12-01&to=2026-12-05&terminalId=${terminalId}&shiftNumber=${shiftNumber}`));
    assert.equal(response.status, 200, `${terminalId} Shift ${shiftNumber} should be a supported report filter`);
    const where = (queries.at(-1) as { where: Record<string, unknown> }).where;
    assert.equal(where.storeId, "manager-store");
    assert.equal(where.terminalId, terminalId);
    assert.equal(where.shiftNumber, Number(shiftNumber));
    assert.deepEqual(where.openedAt, baseWhere.openedAt);
  }

  const invalidRange = await GET(request("?from=2026-12-05&to=2026-12-01"));
  assert.equal(invalidRange.status, 400);
  const invalidShift = await GET(request("?from=2026-12-01&to=2026-12-05&shiftNumber=3"));
  assert.equal(invalidShift.status, 400);
  assert.equal(queries.length, 5, "invalid filters must be rejected before querying shift data");

  session = { role: "OWNER", storeId: "owner-current-store" };
  assert.equal((await GET(request("?from=2026-12-01&to=2026-12-05"))).status, 200);
  assert.equal((queries[5] as { where: { storeId: string } }).where.storeId, "owner-current-store");
});

test("Reports exposes Physical Inventory Audit outside the shift audit controls and provides historical filters", () => {
  const { readFileSync } = require("node:fs") as typeof import("node:fs");
  const reports = readFileSync(new URL("../../components/reports/reports-workspace.tsx", import.meta.url), "utf8");
  const report = readFileSync(new URL("../../components/reports/physical-inventory-audit-report.tsx", import.meta.url), "utf8");
  const panel = readFileSync(new URL("../../components/inventory/physical-audit-panel.tsx", import.meta.url), "utf8");

  assert.match(reports, /key: "physical-inventory", label: "Physical Inventory Audit"/);
  assert.match(reports, /minimumRole: "MANAGER"/);
  assert.match(reports, /case "physical-inventory": return <PhysicalInventoryAuditReport \/>/);
  assert.match(report, /ReportDateFilter/);
  assert.match(report, /Audit terminal filter/);
  assert.match(report, /Audit shift filter/);
  assert.doesNotMatch(panel, /ReportActions|Print audit snapshot|Preview audit snapshot/);
});
