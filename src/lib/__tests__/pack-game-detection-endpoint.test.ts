import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { NextRequest } from "next/server";

test("game detection preserves the store's saved ticket quantity and never mutates it", async (context) => {
  const require = createRequire(import.meta.url);
  const paths = ["../api-session", "../prisma"].map((path) => require.resolve(path));
  const originals = paths.map((path) => require.cache[path]);
  let storeGame: {
    id: string;
    storeId: string;
    gameNumber: string;
    name: string;
    price: number;
    ticketsPerPack: number;
  } | null = {
    id: "game-3-dollar",
    storeId: "store-a",
    gameNumber: "3000",
    name: "Three Dollar Game",
    price: 3,
    ticketsPerPack: 125,
  };
  let catalogRows: Array<{ name: string; game_number: string; ticket_price: number | null }> = [];
  let updateCalls = 0;
  let catalogQueries = 0;
  const fakePrisma = {
    game: {
      findFirst: async ({ where }: { where: { storeId: string; gameNumber: string } }) =>
        storeGame?.storeId === where.storeId && storeGame.gameNumber === where.gameNumber ? storeGame : null,
      update: async () => { updateCalls += 1; throw new Error("game detection must not mutate the store catalog"); },
    },
    $queryRawUnsafe: async () => {
      catalogQueries += 1;
      return catalogRows;
    },
  };
  require.cache[paths[0]] = { id: paths[0], filename: paths[0], loaded: true, exports: { getApiSession: async () => ({ userId: "manager", storeId: "store-a", name: "Manager", role: "MANAGER" }) } } as NodeJS.Module;
  require.cache[paths[1]] = { id: paths[1], filename: paths[1], loaded: true, exports: { prisma: fakePrisma } } as NodeJS.Module;
  context.after(() => paths.forEach((path, index) => {
    if (originals[index]) require.cache[path] = originals[index];
    else delete require.cache[path];
  }));

  const { GET } = await import("../../app/api/packs/detect-game/route");
  const request = (gameNumber: string) => new NextRequest(`https://lottoops.test/api/packs/detect-game?gameNumber=${gameNumber}`);

  const savedThreeDollarGame = await GET(request("3000"));
  assert.equal(savedThreeDollarGame.status, 200);
  assert.deepEqual(await savedThreeDollarGame.json(), {
    found: true,
    source: "store",
    gameNumber: "3000",
    name: "Three Dollar Game",
    price: 3,
    ticketsPerPack: 125,
  });
  assert.equal(updateCalls, 0, "detecting a store game never overwrites its saved quantity");
  assert.equal(catalogQueries, 0, "the store catalog remains the first source");

  await context.test("a saved custom quantity is preserved even when it differs from the price suggestion", async () => {
    storeGame = { ...storeGame!, gameNumber: "5000", price: 5, ticketsPerPack: 90 };
    const response = await GET(request("5000"));
    assert.equal(response.status, 200);
    assert.equal((await response.json()).ticketsPerPack, 90);
    assert.equal(updateCalls, 0);
  });

  await context.test("catalog-only detection still suggests 125 for a $3 game without writing", async () => {
    storeGame = null;
    catalogRows = [{ name: "Catalog Three Dollar Game", game_number: "3001", ticket_price: 3 }];
    const response = await GET(request("3001"));
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      found: true,
      source: "catalog",
      gameNumber: "3001",
      name: "Catalog Three Dollar Game",
      price: 3,
      ticketsPerPack: 125,
    });
    assert.equal(updateCalls, 0);
    assert.equal(catalogQueries, 1);
  });
});
