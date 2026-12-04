import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { NextRequest } from "next/server";

const require = createRequire(import.meta.url);

test("Pack Lifecycle uses stored shift ticket sales in descending order with stable game ties and store filters", async (context) => {
  const paths = ["../api-session", "../permissions", "../prisma"].map((path) => require.resolve(path));
  const originals = paths.map((path) => require.cache[path]);
  const session = { userId: "manager", storeId: "current-store", role: "MANAGER" };
  const packCalls: unknown[] = [];
  const shiftLineCalls: unknown[] = [];
  const packs = [
    { id: "pack-z", status: "ACTIVE", receivedAt: new Date("2026-11-01T00:00:00Z"), activatedAt: new Date("2026-11-02T00:00:00Z"), completedAt: null, retailValue: 100, currentTicketNumber: 1, ticketQuantity: 100, activeRemovalReason: null, game: { name: "Zeta", gameNumber: "010", price: 1 } },
    { id: "pack-a", status: "ACTIVE", receivedAt: new Date("2026-11-01T00:00:00Z"), activatedAt: new Date("2026-11-02T00:00:00Z"), completedAt: null, retailValue: 50, currentTicketNumber: 50, ticketQuantity: 100, activeRemovalReason: null, game: { name: "Alpha", gameNumber: "001", price: 1 } },
    { id: "pack-b", status: "BACK_STOCK", receivedAt: new Date("2026-11-01T00:00:00Z"), activatedAt: null, completedAt: null, retailValue: 25, currentTicketNumber: 1, ticketQuantity: 100, activeRemovalReason: null, game: { name: "Beta", gameNumber: "002", price: 1 } },
  ];
  const fakePrisma = {
    pack: { findMany: async (query: unknown) => { packCalls.push(query); return packs; } },
    shiftLine: { findMany: async (query: unknown) => {
      shiftLineCalls.push(query);
      return [
        { packId: "pack-z", ticketsSold: 3 },
        { packId: "pack-a", ticketsSold: 8 },
        { packId: "pack-b", ticketsSold: 8 },
      ];
    } },
  };
  const replacements = [
    { getApiSession: async () => session },
    { canAccessReports: () => true },
    { prisma: fakePrisma },
  ];
  paths.forEach((path, index) => {
    require.cache[path] = { id: path, filename: path, loaded: true, exports: replacements[index] } as NodeJS.Module;
  });
  context.after(() => paths.forEach((path, index) => {
    if (originals[index]) require.cache[path] = originals[index];
    else delete require.cache[path];
  }));

  const { GET } = await import("../../app/api/reports/analytics/route");
  const response = await GET(new NextRequest("http://localhost/api/reports/analytics?from=2026-11-01&to=2026-11-30"));
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.deepEqual(data.games.map((game: { gameNumber: string; tickets: number }) => [game.gameNumber, game.tickets]), [
    ["001", 8], ["002", 8], ["010", 3],
  ]);
  const packQuery = packCalls[0] as { where: { storeId: string } };
  assert.equal(packQuery.where.storeId, "current-store");
  const salesQuery = shiftLineCalls[0] as { where: { packId: { in: string[] }; shift: { storeId: string } }; select: Record<string, boolean> };
  assert.deepEqual(salesQuery.where.packId.in, ["pack-z", "pack-a", "pack-b"]);
  assert.equal(salesQuery.where.shift.storeId, "current-store");
  assert.equal(salesQuery.select.ticketsSold, true);
});
