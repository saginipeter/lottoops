import assert from "node:assert/strict";
import test from "node:test";
import { orderLifecycleGamesBySales } from "@/lib/report-lifecycle-sales";
import { buildTicketStatusLookupDocument, ticketStatusLabel } from "@/lib/ticket-status-report";
import { buildBackStockSummaryDocument } from "@/lib/back-stock-report";
import { createInventoryStatusReportDocument, type InventoryReportRow } from "@/lib/activity-inventory-report-documents";

test("pack lifecycle games use actual tickets sold descending and deterministic game ties", () => {
  const input = [
    { gameNumber: "010", game: "Zeta", tickets: 8, packs: 1, value: 40 },
    { gameNumber: "002", game: "Beta", tickets: 8, packs: 1, value: 40 },
    { gameNumber: "001", game: "Alpha", tickets: 3, packs: 1, value: 15 },
    { gameNumber: "001", game: "Aardvark", tickets: 3, packs: 1, value: 15 },
  ];
  assert.deepEqual(orderLifecycleGamesBySales(input).map((game) => [game.gameNumber, game.game, game.tickets]), [
    ["002", "Beta", 8], ["010", "Zeta", 8], ["001", "Aardvark", 3], ["001", "Alpha", 3],
  ]);
  assert.deepEqual(input.map((game) => game.game), ["Zeta", "Beta", "Alpha", "Aardvark"]);
});

test("ticket status maps stored pack/return state and exact stored ticket tracking", () => {
  assert.equal(ticketStatusLabel({ packStatus: "BACK_STOCK" }), "In Backstock");
  assert.equal(ticketStatusLabel({ packStatus: "SOLD_OUT" }), "Sold Out");
  assert.equal(ticketStatusLabel({ packStatus: "RETURNED" }), "Returned");
  assert.equal(ticketStatusLabel({ packStatus: "ACTIVE", ticketNumber: 6, currentTicketNumber: 5, firstTicket: 1, ticketQuantity: 10, firstOrLastTicket: "FIRST" }), "Active");
  assert.equal(ticketStatusLabel({ packStatus: "ACTIVE", ticketNumber: 5, currentTicketNumber: 5, firstTicket: 1, ticketQuantity: 10, firstOrLastTicket: "FIRST" }), "Sold Out");
  assert.equal(ticketStatusLabel({ packStatus: "ACTIVE", ticketNumber: 6, currentTicketNumber: 5, firstTicket: 1, ticketQuantity: 10, firstOrLastTicket: "LAST" }), "Sold Out");
  assert.equal(ticketStatusLabel({ packStatus: "ACTIVE", ticketNumber: 5, currentTicketNumber: 5, firstTicket: 1, ticketQuantity: 10, firstOrLastTicket: "LAST" }), "Active");
  assert.equal(ticketStatusLabel({ packStatus: "ACTIVE", ticketWasTracked: true }), "Sold Out");
  assert.equal(ticketStatusLabel({ packStatus: "ACTIVE", returned: true }), "Returned");
});

test("ticket status lookup document includes status, ticket identity and tracked timestamp", () => {
  const document = buildTicketStatusLookupDocument({
    ticketBarcode: "12340000001006", status: "Active", gameName: "Lucky", gameNumber: "1234",
    packNumber: "0000001", serialNumber: "12340000001", displayNumber: "08", trackedAt: "2026-11-14T18:07:00Z",
  });
  assert.deepEqual(document.sections[0].rows[0], ["Active", "Lucky", "1234", "0000001", "12340000001", "08", "Nov 14, 2026, 12:07 PM"]);
});

test("backstock and active inventory data documents show actual dates and explicit non-activation", () => {
  const backstock = buildBackStockSummaryDocument({
    generatedAt: "2026-11-14T18:07:00Z", totalPackQuantity: 1, totalRetailValue: 50, costPayout95: 47.5,
    packs: [{ serialNumber: "serial", packNumber: "0001", gameName: "Lucky", gameNumber: "1234", ticketQuantity: 10,
      retailValue: 50, receivedAt: "2026-11-01T18:07:00Z", activatedAt: null }],
  });
  assert.deepEqual(backstock.sections[1].rows[0].slice(4, 6), ["Nov 1, 2026, 12:07 PM", "Not activated"]);

  const activePack: InventoryReportRow = {
    id: "active", status: "ACTIVE", serialNumber: "active-serial", game: { name: "Lucky" },
    gameNumber: "1234", packNumber: "0001", retailValue: 50,
    receivedAt: "2026-11-01T18:07:00Z", activatedAt: "2026-11-05T18:07:00Z",
  };
  const inventory = createInventoryStatusReportDocument([activePack], { ACTIVE: 1 }, { status: "ACTIVE", q: "" });
  assert.deepEqual(inventory.sections[1].rows[0].slice(7, 9), ["Nov 1, 2026, 12:07 PM", "Nov 5, 2026, 12:07 PM"]);
});
