import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);

test("Back Stock report is authorized and returns store-scoped pack and 100%/95% totals", async (context) => {
  const paths = ["../api-session", "../permissions", "../prisma"].map((path) => require.resolve(path));
  const originals = paths.map((path) => require.cache[path]);
  let session: { storeId: string; role: string } | null = null;
  const calls: unknown[] = [];
  const database = {
    prisma: {
      pack: {
        aggregate: async (query: unknown) => {
          calls.push(query);
          return { _count: { _all: 60 }, _sum: { retailValue: "50000.00" } };
        },
        findMany: async (query: unknown) => {
          calls.push(query);
          return [{
            serialNumber: "serial-1", packNumber: "0001", ticketQuantity: 10,
            retailValue: "50.00", receivedAt: new Date("2026-11-01T08:00:00Z"), activatedAt: null,
            game: { name: "Lucky", gameNumber: "0042" },
          }];
        },
      },
    },
  };
  const replacements = [
    { getApiSession: async () => session },
    { canAccessReports: (candidate: { role: string }) => candidate.role === "OWNER" || candidate.role === "MANAGER" || candidate.role === "AUDITOR" },
    database,
  ];
  paths.forEach((path, index) => {
    require.cache[path] = { id: path, filename: path, loaded: true, exports: replacements[index] } as NodeJS.Module;
  });
  context.after(() => {
    paths.forEach((path, index) => {
      if (originals[index]) require.cache[path] = originals[index];
      else delete require.cache[path];
    });
  });

  const { GET } = await import("../../app/api/reports/back-stock/route");
  assert.equal((await GET()).status, 401);
  session = { storeId: "store-approved", role: "OWNER" };
  const response = await GET();
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.totalPackQuantity, 60);
  assert.equal(data.totalRetailValue, 50000);
  assert.equal(data.costPayout95, 47500);
  assert.equal(typeof data.generatedAt, "string");
  assert.equal(data.packs[0].serialNumber, "serial-1");
  assert.equal(data.packs[0].receivedAt, "2026-11-01T08:00:00.000Z");
  assert.equal(data.packs[0].activatedAt, null);
  const query = calls[0] as { where: { storeId: string; status: string }; _count: { _all: boolean }; _sum: { retailValue: boolean } };
  assert.deepEqual(query, {
    where: { storeId: "store-approved", status: "BACK_STOCK" },
    _count: { _all: true },
    _sum: { retailValue: true },
  });
  assert.deepEqual((calls[1] as { where: { storeId: string; status: string } }).where, {
    storeId: "store-approved", status: "BACK_STOCK",
  });
  assert.equal("take" in (calls[1] as Record<string, unknown>), false, "Back Stock details must cover the same all-pack scope as its totals");
});
