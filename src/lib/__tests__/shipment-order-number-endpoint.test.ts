import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { NextRequest } from "next/server";

test("shipment receiving accepts and persists the state Order Number and alphanumeric Tracking Number", async (context) => {
  const require = createRequire(import.meta.url);
  const paths = ["../api-session", "../prisma", "../permissions"].map((path) => require.resolve(path));
  const originals = paths.map((path) => require.cache[path]);
  const session = { userId: "manager", storeId: "store-a", name: "Manager", role: "MANAGER" };
  const createdRows: Record<string, unknown>[] = [];
  const fakePrisma = {
    shipment: {
      findFirst: async () => null,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        createdRows.push(data);
        return { id: "shipment-a", ...data, receivedBy: { name: "Manager" } };
      },
    },
  };
  require.cache[paths[0]] = { id: paths[0], filename: paths[0], loaded: true, exports: { getApiSession: async () => session } } as NodeJS.Module;
  require.cache[paths[1]] = { id: paths[1], filename: paths[1], loaded: true, exports: { prisma: fakePrisma } } as NodeJS.Module;
  require.cache[paths[2]] = { id: paths[2], filename: paths[2], loaded: true, exports: { canReceiveShipments: () => true } } as NodeJS.Module;
  context.after(() => paths.forEach((path, index) => {
    if (originals[index]) require.cache[path] = originals[index];
    else delete require.cache[path];
  }));

  const { POST } = await import("../../app/api/shipments/route");
  const request = new NextRequest("https://lottoops.test/api/shipments", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      invoiceNumber: "04-24506465-01",
      invoicePhoto: "https://files.example/invoice.jpg",
      shipmentConfirmationNumber: "1Z 788 6E4 03 8476 8559",
      confirmationReceiptPhoto: "https://files.example/confirmation.jpg",
      shipmentDate: "2026-12-14",
      expectedPacks: 5,
      expectedRetailValue: 1900,
    }),
  });

  const response = await POST(request);
  assert.equal(response.status, 200);
  assert.equal(createdRows[0]?.invoiceNumber, "04-24506465-01");
  assert.equal(createdRows[0]?.shipmentConfirmationNumber, "1Z 788 6E4 03 8476 8559");
  const payload = await response.json();
  assert.equal(payload.invoiceNumber, "04-24506465-01");
  assert.equal(payload.shipmentConfirmationNumber, "1Z 788 6E4 03 8476 8559");
});
