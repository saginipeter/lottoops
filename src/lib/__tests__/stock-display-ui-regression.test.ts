import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const backStockList = readFileSync(new URL("../../components/inventory/back-stock-list.tsx", import.meta.url), "utf8");
const activePackActions = readFileSync(new URL("../../components/inventory/pack-actions.tsx", import.meta.url), "utf8");
const displaySlotCard = readFileSync(new URL("../../components/display-slots/display-slot-card.tsx", import.meta.url), "utf8");

test("backstock highlights pack number and receive date while keeping Activate compact", () => {
  assert.match(backStockList, /Pack Number/);
  assert.match(backStockList, /text-2xl font-bold text-text/);
  assert.match(backStockList, /Receive Date/);
  assert.match(backStockList, /<Button size="sm" className="min-h-8 px-2 py-1 text-xs" onClick=\{\(\) => openActivateModal\(pack\)\}>/);
  assert.match(backStockList, /<Button variant="destructive" className="min-h-11"/);
});

test("display cards enlarge game name and pack number details", () => {
  assert.match(displaySlotCard, /Game Name/);
  assert.match(displaySlotCard, /text-xl font-bold text-text">\{slot\.pack\.game\.name\}/);
  assert.match(displaySlotCard, /Pack Number/);
  assert.match(displaySlotCard, /font-mono text-lg font-bold/);
});

test("active stock renames ticket correction and removes only the sold-out action UI", () => {
  assert.match(activePackActions, /Correct Ticket Number/);
  assert.match(activePackActions, /fetch\("\/api\/packs\/update-ticket"/);
  assert.doesNotMatch(activePackActions, /Mark No Tickets Remaining/);
});
