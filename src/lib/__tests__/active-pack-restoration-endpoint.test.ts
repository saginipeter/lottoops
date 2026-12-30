import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { NextRequest } from "next/server";

test("active pack removals and restorations are store-scoped, reversible, and conflict-safe", async (context) => {
  await context.test("active removal must pass the confirmation step before the request is submitted", async () => {
    const modal = await readFile(new URL("../../components/inventory/remove-active-pack-modal.tsx", import.meta.url), "utf8");
    const reviewStart = modal.indexOf("function reviewRemoval()");
    const submitStart = modal.indexOf("async function submitRemoval()");
    const closeStart = modal.indexOf("function closeModal()");
    assert.ok(reviewStart >= 0 && submitStart > reviewStart && closeStart > submitStart);
    assert.doesNotMatch(modal.slice(reviewStart, submitStart), /\bfetch\s*\(/);
    assert.match(modal.slice(submitStart, closeStart), /fetch\("\/api\/packs\/active\/remove"/);
    assert.match(modal, /onClick=\{reviewRemoval\}[^>]*>Review Removal/);
    assert.match(modal, /onClick=\{\(\) => void submitRemoval\(\)\}[^>]*>[\s\S]*?Confirm Removal/);
    assert.match(modal, /onClick=\{\(\) => setConfirming\(false\)\}>Back/);
  });

  await context.test("returned inventory exposes reversal for previously returned active-display packs", async () => {
    const page = await readFile(new URL("../../app/(dashboard)/inventory/returned/page.tsx", import.meta.url), "utf8");
    const list = await readFile(new URL("../../components/inventory/returned-tickets-list.tsx", import.meta.url), "utf8");
    assert.match(page, /status: "RETURNED"/);
    assert.match(page, /activeRemovalReason: \{ not: null \}/);
    assert.match(list, /pack\.activeRemovalReason && !pack\.activeRemovalReversedAt/);
    assert.match(list, /<RestorePackAction pack=\{pack\} slots=\{slots\} \/>/);
  });

  const require = createRequire(import.meta.url);
  const paths = [
    require.resolve("../get-session"),
    require.resolve("../prisma"),
    require.resolve("../permissions"),
    require.resolve("../activation-audit-snapshot"),
  ];
  const originals = paths.map((path) => require.cache[path]);
  const manager = { userId: "manager", storeId: "store", name: "Manager", role: "MANAGER" };
  let session: typeof manager | null = manager;
  let allowed = true;
  const makeState = () => ({
    pack: {
      id: "pack", storeId: "store", serialNumber: "P-100", packNumber: "100", status: "ACTIVE",
      sequenceLocked: false, currentTicketNumber: 8, firstTicket: 1, ticketQuantity: 10,
      activeRemovalReason: null as string | null, activeRemovalSourceSlotId: null as string | null,
      activeRemovalReversedAt: null as Date | null, activeRemovalReversedById: null as string | null,
      reassignedToSlotId: null as string | null,
      slot: { id: "slot-a", storeId: "store", slotNumber: "1", packId: "pack" } as { id: string; storeId: string; slotNumber: string; packId: string | null } | null,
    },
    slots: [
      { id: "slot-a", storeId: "store", slotNumber: "1", packId: "pack" as string | null },
      { id: "slot-b", storeId: "store", slotNumber: "2", packId: null as string | null },
      { id: "slot-c", storeId: "store", slotNumber: "3", packId: null as string | null },
    ],
    activity: [] as unknown[][],
    scanLogs: [] as unknown[],
  });
  let state = makeState();
  let txCalls = 0;
  let transactionActive = false;
  const tx = {
    $queryRawUnsafe: async (sql: string, ..._values: unknown[]) => {
      void _values;
      assert.equal(transactionActive, true);
      return sql.includes("FROM shifts") ? [] : [];
    },
    pack: {
      findFirst: async ({ where }: { where: { id: string; storeId: string } }) =>
        where.id === state.pack.id && where.storeId === state.pack.storeId
          ? { ...state.pack, slot: state.pack.slot ? { ...state.pack.slot } : null }
          : null,
      update: async ({ data }: { data: Record<string, unknown> }) => {
        Object.assign(state.pack, data);
        return { ...state.pack };
      },
    },
    displaySlot: {
      findFirst: async ({ where }: { where: { id: string; storeId: string } }) =>
        state.slots.find((slot) => slot.id === where.id && slot.storeId === where.storeId) ?? null,
      updateMany: async ({ where, data }: { where: { id: string; storeId: string; packId: string | null }; data: { packId: string | null } }) => {
        const slot = state.slots.find((item) => item.id === where.id && item.storeId === where.storeId);
        if (!slot || slot.packId !== where.packId) return { count: 0 };
        slot.packId = data.packId;
        if (data.packId === null && state.pack.slot?.id === slot.id) state.pack.slot = null;
        if (data.packId === state.pack.id) state.pack.slot = { ...slot };
        return { count: 1 };
      },
    },
    inventoryAudit: { findMany: async () => [] },
    inventoryAuditLine: { deleteMany: async () => ({ count: 1 }), updateMany: async () => ({ count: 1 }) },
    shiftLine: { updateMany: async () => ({ count: 1 }) },
    scanLogEntry: { create: async ({ data }: { data: unknown }) => { state.scanLogs.push(data); return data; } },
    $executeRawUnsafe: async (_sql: string, ...values: unknown[]) => { state.activity.push(values); return 1; },
  };
  const fakePrisma = {
    $transaction: async (callback: (tx: object) => Promise<unknown>, options?: { isolationLevel: string }) => {
      txCalls++;
      assert.equal(options?.isolationLevel, "Serializable");
      transactionActive = true;
      const before = structuredClone(state);
      try {
        return await callback(tx);
      } catch (error) {
        state = before;
        throw error;
      } finally {
        transactionActive = false;
      }
    },
  };

  require.cache[paths[0]] = { id: paths[0], filename: paths[0], loaded: true, exports: { getSession: async () => session } } as NodeJS.Module;
  require.cache[paths[1]] = { id: paths[1], filename: paths[1], loaded: true, exports: { prisma: fakePrisma } } as NodeJS.Module;
  require.cache[paths[2]] = { id: paths[2], filename: paths[2], loaded: true, exports: { canManageDisplay: () => allowed } } as NodeJS.Module;
  require.cache[paths[3]] = { id: paths[3], filename: paths[3], loaded: true, exports: { recordActivationInOpenAudits: async () => undefined } } as NodeJS.Module;
  context.after(() => {
    for (const [index, path] of paths.entries()) {
      if (originals[index]) require.cache[path] = originals[index];
      else delete require.cache[path];
    }
  });

  const { POST: remove } = await import("../../app/api/packs/active/remove/route");
  const { POST: restore } = await import("../../app/api/packs/active/restore/route");
  context.mock.method(console, "error", () => {});
  const request = (url: string, body: Record<string, unknown>) => new NextRequest(url, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const removalRequest = (reason: string, extra: Record<string, unknown> = {}) => request(
    "http://localhost/api/packs/active/remove",
    { packId: "pack", activeRemovalReason: reason, ...extra },
  );
  const restoreRequest = (slotId: string) => request("http://localhost/api/packs/active/restore", { packId: "pack", slotId });

  await context.test("authentication and display-management permission gate mutations", async () => {
    session = null;
    assert.equal((await restore(restoreRequest("slot-a"))).status, 401);
    assert.equal((await remove(removalRequest("RETURNED"))).status, 401);
    session = manager;
    allowed = false;
    assert.equal((await restore(restoreRequest("slot-a"))).status, 403);
    assert.equal((await remove(removalRequest("RETURNED"))).status, 403);
    allowed = true;
  });

  await context.test("required reason, other-description, and reassignment-target fields are validated", async () => {
    state = makeState();
    const beforeTransactions = txCalls;
    assert.equal((await remove(removalRequest("INVALID"))).status, 400);
    assert.equal((await remove(removalRequest("OTHER"))).status, 400);
    assert.equal((await remove(removalRequest("REASSIGNED"))).status, 400);
    assert.equal((await restore(request("http://localhost/api/packs/active/restore", { packId: "pack" }))).status, 400);
    assert.equal(txCalls, beforeTransactions, "invalid requests must be rejected before transaction writes");
  });

  await context.test("all supported reasons record a restorable inactive pack", async () => {
    for (const reason of ["RETURNED", "STOLEN", "OTHER"]) {
      state = makeState();
      const extras = reason === "OTHER" ? { activeRemovalReasonText: "Damaged pack" } : {};
      const response = await remove(removalRequest(reason, extras));
      assert.equal(response.status, 200, reason);
      assert.equal(state.pack.status, "RETURNED");
      assert.equal(state.pack.activeRemovalReason, reason);
      assert.equal(state.pack.activeRemovalSourceSlotId, "slot-a");
      assert.equal(state.slots[0].packId, null);
      assert.equal(state.activity.length, 1);

      const restored = await restore(restoreRequest("slot-a"));
      assert.equal(restored.status, 200, reason);
      assert.equal(state.pack.status, "ACTIVE");
      assert.ok(state.pack.activeRemovalReversedAt);
      assert.equal(state.pack.activeRemovalReversedById, "manager");
      assert.equal(state.slots[0].packId, "pack");
      assert.equal(state.scanLogs.length, 1);
      assert.equal(state.activity.length, 2);
    }
  });

  await context.test("mistaken activation returns directly to back stock without marking a vendor return", async () => {
    state = makeState();
    const response = await remove(removalRequest("ACTIVATED_BY_MISTAKE", { destination: "BACK_STOCK" }));
    assert.equal(response.status, 200);
    assert.equal(state.pack.status, "BACK_STOCK");
    assert.equal(state.pack.activeRemovalReason, null);
    assert.equal(state.pack.activeRemovalSourceSlotId, null);
    assert.equal(state.slots[0].packId, null);
    assert.equal(state.activity[0][1], "RETURN_TO_BACKSTOCK");
    assert.match(String(state.activity[0][3]), /mistakenly activated.*to back stock/i);
  });

  await context.test("a pack already returned before this migration restores to a manager-selected free display", async () => {
    state = makeState();
    state.pack.status = "RETURNED";
    state.pack.activeRemovalReason = "RETURNED";
    state.pack.activeRemovalSourceSlotId = null;
    state.pack.slot = null;
    state.slots[0].packId = null;

    const response = await restore(restoreRequest("slot-b"));

    assert.equal(response.status, 200);
    assert.equal(state.pack.status, "ACTIVE");
    assert.equal(state.pack.activeRemovalReason, "RETURNED");
    assert.ok(state.pack.activeRemovalReversedAt);
    assert.equal(state.pack.activeRemovalReversedById, "manager");
    assert.equal(state.slots[1].packId, "pack");
    assert.equal(state.scanLogs.length, 1);
    assert.match(String((state.scanLogs[0] as { detail?: string }).detail), /Reversed returned removal/);
  });

  await context.test("reassignment can be reversed to its original display without losing the pack", async () => {
    state = makeState();
    const moved = await remove(removalRequest("REASSIGNED", { reassignToSlotId: "slot-b" }));
    assert.equal(moved.status, 200);
    assert.equal(state.pack.status, "ACTIVE");
    assert.equal(state.slots[0].packId, null);
    assert.equal(state.slots[1].packId, "pack");

    const reversed = await restore(restoreRequest("slot-a"));
    assert.equal(reversed.status, 200);
    assert.equal(state.slots[0].packId, "pack");
    assert.equal(state.slots[1].packId, null);
    assert.ok(state.pack.activeRemovalReversedAt);
  });

  await context.test("removal reassignment rejects occupied or unchanged displays without changing inventory", async () => {
    state = makeState();
    state.slots[1].packId = "other-pack";
    let before = structuredClone(state);
    assert.equal((await remove(removalRequest("REASSIGNED", { reassignToSlotId: "slot-b" }))).status, 409);
    assert.deepEqual(state, before);

    state = makeState();
    before = structuredClone(state);
    assert.equal((await remove(removalRequest("REASSIGNED", { reassignToSlotId: "slot-a" }))).status, 400);
    assert.deepEqual(state, before);
  });

  await context.test("occupied displays, foreign-store packs, and repeated reversal are rejected", async () => {
    state = makeState();
    state.pack.status = "RETURNED";
    state.pack.activeRemovalReason = "STOLEN";
    state.pack.activeRemovalSourceSlotId = "slot-a";
    state.pack.slot = null;
    state.slots[0].packId = "some-other-pack";
    const before = structuredClone(state);
    assert.equal((await restore(restoreRequest("slot-a"))).status, 409);
    assert.deepEqual(state, before, "an occupied target must not change inventory");

    state = makeState();
    session = { ...manager, storeId: "other-store" };
    assert.equal((await restore(restoreRequest("slot-a"))).status, 404);
    session = manager;

    state = makeState();
    state.pack.status = "RETURNED";
    state.pack.activeRemovalReason = "OTHER";
    state.pack.activeRemovalReversedAt = new Date();
    state.pack.slot = null;
    state.slots[0].packId = null;
    assert.equal((await restore(restoreRequest("slot-a"))).status, 409);
    assert.equal(txCalls > 0, true);
  });
});
