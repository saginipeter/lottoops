import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { NextRequest } from "next/server";

const require = createRequire(import.meta.url);

test("Reports ticket status lookup authenticates, authorizes Reports access, scopes pack/sale/return data to store, and maps actual status", async (context) => {
  const paths = ["../api-session", "../permissions", "../prisma"].map((path) => require.resolve(path));
  const originals = paths.map((path) => require.cache[path]);
  let session: { userId: string; storeId: string; role: string } | null = null;
  let allowReports = true;
  const packQueries: unknown[] = [];
  const rawQueries: Array<{ sql: string; values: unknown[] }> = [];
  let trackedAt: Date | null = null;
  let returnedAt: Date | null = null;
  const pack = {
    id: "store-pack",
    serialNumber: "12340000001",
    packNumber: "0000001",
    status: "ACTIVE",
    currentTicketNumber: 5,
    firstTicket: 1,
    ticketQuantity: 10,
    firstOrLastTicket: "FIRST",
    game: { name: "Lucky Game", gameNumber: "1234" },
    slot: { slotNumber: "08" },
  };
  const fakePrisma = {
    pack: { findFirst: async (query: unknown) => { packQueries.push(query); return pack; } },
    $queryRawUnsafe: async (sql: string, ...values: unknown[]) => {
      rawQueries.push({ sql, values });
      if (sql.includes("to_regclass")) return [{ exists: true }];
      if (sql.includes("FROM live_scan_events")) return trackedAt ? [{ scannedAt: trackedAt }] : [];
      if (sql.includes("FROM ticket_return_requests")) return returnedAt ? [{ status: "RETURNED_PENDING_REVIEW", returnedAt }] : [];
      return [];
    },
  };
  const replacements = [
    { getApiSession: async () => session },
    { canAccessReports: () => allowReports },
    { prisma: fakePrisma },
  ];
  paths.forEach((path, index) => {
    require.cache[path] = { id: path, filename: path, loaded: true, exports: replacements[index] } as NodeJS.Module;
  });
  context.after(() => paths.forEach((path, index) => {
    if (originals[index]) require.cache[path] = originals[index];
    else delete require.cache[path];
  }));

  const { GET } = await import("../../app/api/reports/ticket-status/route");
  const request = (ticket = "12340000001006") => new NextRequest(`http://localhost/api/reports/ticket-status?ticket=${ticket}`);
  assert.equal((await GET(request())).status, 401);
  session = { userId: "employee", storeId: "authorized-store", role: "EMPLOYEE" };
  allowReports = false;
  assert.equal((await GET(request())).status, 403);
  allowReports = true;
  assert.equal((await GET(request("bad"))).status, 400);

  const response = await GET(request());
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.status, "Active");
  assert.equal(payload.pack.displayNumber, "08");
  assert.equal(payload.trackedAt, null);
  const firstTicketResponse = await GET(request("12340000001001"));
  assert.equal(firstTicketResponse.status, 200);
  assert.equal((await firstTicketResponse.json()).status, "Sold Out", "the first ticket in the recorded pack range resolves");
  const lastTicketResponse = await GET(request("12340000001010"));
  assert.equal(lastTicketResponse.status, 200);
  assert.equal((await lastTicketResponse.json()).status, "Active", "the final ticket in the recorded pack range resolves");
  const packQuery = packQueries[0] as { where: { storeId: string; gameNumber: { in: string[] }; packNumber: { in: string[] } } };
  assert.equal(packQuery.where.storeId, "authorized-store");
  assert.deepEqual(packQuery.where.gameNumber.in, ["1234"]);
  assert.deepEqual(packQuery.where.packNumber.in, ["0000001", "1"]);
  for (const query of rawQueries.filter(({ sql }) => sql.includes("FROM live_scan_events") || sql.includes("FROM ticket_return_requests"))) {
    assert.deepEqual(query.values.slice(0, 2), ["authorized-store", "store-pack"]);
  }

  const saleQuery = rawQueries.find(({ sql }) => sql.includes("FROM live_scan_events"));
  assert.deepEqual(saleQuery?.values, ["authorized-store", "store-pack", "12340000001006"]);

  trackedAt = new Date("2026-11-14T18:07:00Z");
  const soldResponse = await GET(request());
  assert.equal((await soldResponse.json()).status, "Sold Out");
  trackedAt = null;
  returnedAt = new Date("2026-11-14T18:08:00Z");
  const returnedResponse = await GET(request());
  assert.equal((await returnedResponse.json()).status, "Returned");
});
