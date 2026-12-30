import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { NextRequest } from "next/server";

test("inventory status defaults to all stock and keeps current stock outside the date filter", async (context) => {
  const require = createRequire(import.meta.url);
  const paths = ["../api-session", "../prisma"].map((path) => require.resolve(path));
  const originals = paths.map((path) => require.cache[path]);
  const queries: Array<{ where: Record<string, unknown> }> = [];
  const fakePrisma = {
    pack: {
      findMany: async (query: { where: Record<string, unknown> }) => {
        queries.push(query);
        return [];
      },
    },
  };
  require.cache[paths[0]] = { id: paths[0], filename: paths[0], loaded: true, exports: { getApiSession: async () => ({ storeId: "store" }) } } as NodeJS.Module;
  require.cache[paths[1]] = { id: paths[1], filename: paths[1], loaded: true, exports: { prisma: fakePrisma } } as NodeJS.Module;
  context.after(() => paths.forEach((path, index) => {
    if (originals[index]) require.cache[path] = originals[index];
    else delete require.cache[path];
  }));

  const { GET } = await import("../../app/api/reports/inventory-status/route");
  const request = (query: string) => new NextRequest(`http://localhost/api/reports/inventory-status?${query}`);

  assert.equal((await GET(request("status=ALL&from=&to="))).status, 200);
  assert.deepEqual(queries.at(-1)?.where, { storeId: "store" });

  for (const status of ["BACK_STOCK", "ACTIVE"]) {
    assert.equal((await GET(request(`status=${status}&from=2026-12-01&to=2026-12-30`))).status, 200);
    assert.deepEqual(queries.at(-1)?.where, { storeId: "store", status });
  }

  assert.equal((await GET(request("status=ALL&from=2026-12-01&to=2026-12-30"))).status, 200);
  const allStatusWhere = queries.at(-1)?.where;
  const dateScope = (allStatusWhere?.AND as Array<{ OR: Array<Record<string, unknown>> }>)[0];
  assert.deepEqual(dateScope.OR[0], { status: { in: ["BACK_STOCK", "ACTIVE"] } });
  assert.ok("receivedAt" in dateScope.OR[1]);

  assert.equal((await GET(request("status=RETURNED&from=2026-12-01&to=2026-12-30"))).status, 200);
  const returnedWhere = queries.at(-1)?.where;
  assert.equal(returnedWhere?.status, "RETURNED");
  assert.ok("receivedAt" in (returnedWhere?.AND as Array<Record<string, unknown>>)[0]);
});