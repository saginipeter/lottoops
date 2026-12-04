import assert from "node:assert/strict";
import test from "node:test";
import {
  createNavigationHistory,
  pushNavigationHistoryEntry,
  replaceNavigationHistoryEntry,
  resolveBackNavigationTarget,
  traverseNavigationHistory,
} from "../navigation-history";

const origin = "https://lottoops.example";
const entry = (id: string, href: string) => ({ id, href });

test("contextual Back returns to the immediate previous module page", () => {
  let history = createNavigationHistory(entry("1", "/"));
  history = pushNavigationHistoryEntry(history, entry("2", "/inventory/back-stock"));
  history = pushNavigationHistoryEntry(history, entry("3", "/reports?range=week"));

  assert.deepEqual(
    resolveBackNavigationTarget(history, "/reports?range=week", "/", origin),
    { type: "history", href: "/inventory/back-stock", stepsBack: 1 },
  );
});

test("query-string workflow steps are separate immediate history entries", () => {
  let history = createNavigationHistory(entry("shift", "/shifts?terminal=T1"));
  history = pushNavigationHistoryEntry(history, entry("open", "/shifts?terminal=T1&shiftId=shift-a"));
  history = pushNavigationHistoryEntry(history, entry("audit", "/shifts?terminal=T1&shiftId=shift-a#physical-audit"));

  assert.deepEqual(
    resolveBackNavigationTarget(history, "/shifts?terminal=T1&shiftId=shift-a#physical-audit", "/", origin),
    { type: "history", href: "/shifts?terminal=T1&shiftId=shift-a", stepsBack: 1 },
  );
});

test("replace navigation updates the current entry without adding a Back step", () => {
  let history = createNavigationHistory(entry("home", "/"));
  history = pushNavigationHistoryEntry(history, entry("settings", "/settings"));
  history = replaceNavigationHistoryEntry(history, entry("replacement", "/settings/users"));

  assert.equal(history.entries.length, 2);
  assert.deepEqual(
    resolveBackNavigationTarget(history, "/settings/users", "/", origin),
    { type: "history", href: "/", stepsBack: 1 },
  );
});

test("browser traversal returns to its recorded entry before resolving the predecessor", () => {
  let history = createNavigationHistory(entry("home", "/"));
  history = pushNavigationHistoryEntry(history, entry("inventory", "/inventory/back-stock"));
  history = pushNavigationHistoryEntry(history, entry("reports", "/reports"));
  history = traverseNavigationHistory(history, entry("inventory", "/inventory/back-stock"));

  assert.deepEqual(
    resolveBackNavigationTarget(history, "/inventory/back-stock", "/", origin),
    { type: "history", href: "/", stepsBack: 1 },
  );
});

test("direct entry uses a safe in-app fallback instead of external browser history", () => {
  const history = createNavigationHistory(entry("direct", "/reports?from=external"));

  assert.deepEqual(
    resolveBackNavigationTarget(history, "/reports?from=external", "/", origin),
    { type: "fallback", href: "/" },
  );
});

test("fallback never loops to the current page and unsafe targets are rejected", () => {
  const history = createNavigationHistory(entry("direct", "/reports"));

  assert.deepEqual(resolveBackNavigationTarget(history, "/reports", "/reports", origin), { type: "none" });
  assert.deepEqual(resolveBackNavigationTarget(history, "/reports", "https://evil.example/", origin), { type: "none" });
  assert.equal(resolveBackNavigationTarget(history, "https://evil.example/reports", "/", origin).type, "none");
});

test("a repeated current URL does not create a Back loop", () => {
  let history = createNavigationHistory(entry("one", "/reports"));
  history = pushNavigationHistoryEntry(history, entry("two", "/inventory/back-stock"));
  history = pushNavigationHistoryEntry(history, entry("three", "/reports"));

  assert.deepEqual(resolveBackNavigationTarget(history, "/reports", "/", origin), {
    type: "history",
    href: "/inventory/back-stock",
    stepsBack: 1,
  });
  const directHistory = createNavigationHistory(entry("same", "/reports"));
  assert.deepEqual(resolveBackNavigationTarget(directHistory, "/reports", "/reports", origin), { type: "none" });
});

test("repeated adjacent URLs are skipped to prevent self/back loops", () => {
  let history = createNavigationHistory(entry("one", "/"));
  history = pushNavigationHistoryEntry(history, entry("two", "/reports"));
  history = pushNavigationHistoryEntry(history, entry("three", "/reports"));
  history = pushNavigationHistoryEntry(history, entry("four", "/reports"));

  assert.deepEqual(resolveBackNavigationTarget(history, "/reports", "/", origin), {
    type: "history",
    href: "/",
    stepsBack: 3,
  });
});
