import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { NextRequest } from "next/server";

test("back-stock returned packs can be reversed safely to BACK_STOCK", async (context) => {
  await context.test("the inventory status report exposes the requested reverse action and the two restore paths", async () => {
    const action = await readFile(new URL("../../components/reports/reverse-returned-pack-action.tsx", import.meta.url), "utf8");
    const report = await readFile(new URL("../../components/reports/inventory-status-report.tsx", import.meta.url), "utf8");
    assert.match(action, /Reverse Returned/);
    assert.match(action, /Confirm Reversal/);
    assert.match(action, /\/api\/packs\/active\/restore/);
    assert.match(action, /\/api\/packs\/back-stock\/restore/);
    assert.match(report, /<ReverseReturnedPackAction/);
  });

  const require = createRequire(import.meta.url);
  const paths = [require.resolve("../api-session"), require.resolve("../prisma"), require.resolve("../permissions")];
  const originals = paths.map((path) => require.cache[path]);
  const manager = { userId: "manager", storeId: "store", name: "Manager", role: "MANAGER" };
  let session: typeof manager | null = manager;
  let allowed = true;
  let failCompareAndSet = false;
  const makePack = () => ({
    id: "pack",
    status: "RETURNED",
    serialNumber: "SERIAL-1",
    packNumber: "0001",
    removalReason: "RETURNED" as string | null,
    removalReasonText: "Returned by mistake" as string | null,
    removalReasonAt: new Date("2026-12-01T10:00:00Z") as Date | null,
    activeRemovalReason: null as string | null,
  });
  let pack = makePack();
  let audit: unknown[][] = [];
  let transactionActive = false;
  let txCalls = 0;
  const tx = {
    $queryRawUnsafe: async (sql: string, ...values: unknown[]) => {
      assert.equal(transactionActive, true);
      assert.match(sql, /FROM packs[\s\S]*FOR UPDATE/);
      assert.deepEqual(values, [session?.storeId, "pack"]);
      return session?.storeId === "store" && values[1] === pack.id ? [{ id: pack.id }] : [];
    },
    pack: {
      findFirst: async ({ where }: { where: { id: string; storeId: string } }) =>
        where.id === pack.id && where.storeId === session?.storeId ? { ...pack } : null,
      updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        assert.equal(transactionActive, true);
        assert.equal(where.id, pack.id);
        assert.equal(where.storeId, session?.storeId);
        assert.equal(where.status, "RETURNED");
        assert.equal(where.removalReason, pack.removalReason);
        assert.equal(where.removalReasonAt, pack.removalReasonAt);
        assert.equal(where.activeRemovalReason, null);
        if (failCompareAndSet || pack.status !== "RETURNED" || pack.activeRemovalReason || !pack.removalReason) return { count: 0 };
        Object.assign(pack, data);
        return { count: 1 };
      },
    },
    $executeRawUnsafe: async (sql: string, ...values: unknown[]) => {
      assert.equal(transactionActive, true);
      assert.match(sql, /RESTORE_TO_BACK_STOCK/);
      audit.push(values);
      return 1;
    },
  };
  const fakePrisma = {
    $transaction: async (callback: (tx: object) => Promise<unknown>, options?: { isolationLevel: string }) => {
      txCalls++;
      assert.equal(options?.isolationLevel, "Serializable");
      transactionActive = true;
      const before = structuredClone({ pack, audit });
      try {
        return await callback(tx);
      } catch (error) {
        ({ pack, audit } = before);
        throw error;
      } finally {
        transactionActive = false;
      }
    },
  };

  require.cache[paths[0]] = { id: paths[0], filename: paths[0], loaded: true, exports: { getApiSession: async () => session } } as NodeJS.Module;
  require.cache[paths[1]] = { id: paths[1], filename: paths[1], loaded: true, exports: { prisma: fakePrisma } } as NodeJS.Module;
  require.cache[paths[2]] = { id: paths[2], filename: paths[2], loaded: true, exports: { canManageBackstock: () => allowed } } as NodeJS.Module;
  context.after(() => {
    for (const [index, path] of paths.entries()) {
      if (originals[index]) require.cache[path] = originals[index];
      else delete require.cache[path];
    }
  });

  const { POST } = await import("../../app/api/packs/back-stock/restore/route");
  const request = (body: Record<string, unknown> = { packId: "pack" }) => new NextRequest("http://localhost/api/packs/back-stock/restore", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });

  await context.test("authentication, permission and required pack ID gate the route", async () => {
    session = null;
    assert.equal((await POST(request())).status, 401);
    session = manager;
    allowed = false;
    assert.equal((await POST(request())).status, 403);
    allowed = true;
    assert.equal((await POST(request({}))).status, 400);
  });

  await context.test("a returned back-stock pack is restored, its reason is retained in audit, and duplicate undo is rejected", async () => {
    pack = makePack();
    audit = [];
    const response = await POST(request());
    assert.equal(response.status, 200);
    assert.equal(pack.status, "BACK_STOCK");
    assert.equal(pack.removalReason, null);
    assert.equal(pack.removalReasonText, null);
    assert.equal(pack.removalReasonAt, null);
    assert.equal(audit.length, 1);
    assert.match(String(audit[0][2]), /Reversed returned removal/);
    assert.match(String(audit[0][2]), /Returned by mistake/);
    assert.equal((await POST(request())).status, 409);
  });

  await context.test("active-display returns, non-returned packs, foreign-store packs and stale writes cannot be restored as back stock", async () => {
    pack = { ...makePack(), activeRemovalReason: "RETURNED" };
    assert.equal((await POST(request())).status, 409);

    pack = { ...makePack(), status: "ACTIVE" };
    assert.equal((await POST(request())).status, 409);

    pack = makePack();
    session = { ...manager, storeId: "other-store" };
    assert.equal((await POST(request())).status, 404);
    session = manager;

    pack = makePack();
    failCompareAndSet = true;
    const before = structuredClone({ pack, audit });
    assert.equal((await POST(request())).status, 409);
    assert.deepEqual({ pack, audit }, before);
    failCompareAndSet = false;
    assert.ok(txCalls > 0);
  });
});
