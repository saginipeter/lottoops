import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);

test("physical inventory audit report lists only store-scoped open audits for managers and owners", async (context) => {
  const paths = ["../api-session", "../permissions", "../prisma"].map((path) => require.resolve(path));
  const originals = paths.map((path) => require.cache[path]);
  let session: { role: string; storeId: string } | null = null;
  const queries: unknown[] = [];
  const prisma = {
    shift: {
      findMany: async (query: unknown) => {
        queries.push(query);
        return [{
          shiftNumber: 2,
          terminalId: "T1",
          openedAt: new Date("2026-12-04T08:00:00.000Z"),
          openedBy: { name: "Shift opener" },
          inventoryAudit: { id: "audit-open", status: "OPEN" },
        }];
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
  assert.equal((await GET()).status, 401);
  assert.equal(queries.length, 0, "unauthenticated users must not query shift data");

  session = { role: "EMPLOYEE", storeId: "employee-store" };
  assert.equal((await GET()).status, 403);
  session = { role: "SHIFT_LEAD", storeId: "lead-store" };
  assert.equal((await GET()).status, 403);
  session = { role: "AUDITOR", storeId: "auditor-store" };
  assert.equal((await GET()).status, 403);
  assert.equal(queries.length, 0, "non-manager roles must not query operational shift data");

  session = { role: "MANAGER", storeId: "manager-store" };
  const response = await GET();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store, max-age=0");
  const body = await response.json();
  assert.deepEqual(body.audits, [{
    auditId: "audit-open",
    auditStatus: "OPEN",
    shiftNumber: 2,
    terminalId: "T1",
    openedAt: "2026-12-04T08:00:00.000Z",
    openedBy: "Shift opener",
  }]);
  assert.deepEqual(queries[0], {
    where: { storeId: "manager-store", status: "OPEN" },
    select: {
      shiftNumber: true,
      terminalId: true,
      openedAt: true,
      openedBy: { select: { name: true } },
      inventoryAudit: { select: { id: true, status: true } },
    },
    orderBy: [{ terminalId: "asc" }, { shiftNumber: "asc" }, { openedAt: "desc" }],
  });

  session = { role: "OWNER", storeId: "owner-current-store" };
  assert.equal((await GET()).status, 200);
  assert.equal((queries[1] as { where: { storeId: string } }).where.storeId, "owner-current-store");
});

test("Reports exposes Physical Inventory Audit outside the shift audit controls", () => {
  const { readFileSync } = require("node:fs") as typeof import("node:fs");
  const reports = readFileSync(new URL("../../components/reports/reports-workspace.tsx", import.meta.url), "utf8");
  const panel = readFileSync(new URL("../../components/inventory/physical-audit-panel.tsx", import.meta.url), "utf8");

  assert.match(reports, /key: "physical-inventory", label: "Physical Inventory Audit"/);
  assert.match(reports, /minimumRole: "MANAGER"/);
  assert.match(reports, /case "physical-inventory": return <PhysicalInventoryAuditReport \/>/);
  assert.doesNotMatch(panel, /ReportActions|Print audit snapshot|Preview audit snapshot/);
});
