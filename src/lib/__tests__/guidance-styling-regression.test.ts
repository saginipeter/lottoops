import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const inlineGuidance = read("../../components/ui/inline-guidance.tsx");
const globals = read("../../app/globals.css");

test("shared inline and operator guidance styles are larger, bold, and high-contrast blue/teal", () => {
  assert.match(inlineGuidance, /inline-guidance__title/);
  assert.match(inlineGuidance, /inline-guidance__body/);
  assert.match(globals, /\.inline-guidance__body\s*\{[\s\S]*font-size:\s*1rem;[\s\S]*font-weight:\s*700;[\s\S]*color:\s*#075985;/);
  assert.match(globals, /\.operator-guidance\s*\{[\s\S]*border-left-width:\s*4px;[\s\S]*font-weight:\s*700;/);
  assert.match(globals, /\.operator-guidance-hint\s*\{[\s\S]*font-size:\s*1rem;[\s\S]*font-weight:\s*700;/);
  assert.match(globals, /\.operator-guidance-list\s*\{[\s\S]*font-size:\s*1rem;[\s\S]*font-weight:\s*700;/);
});

test("major module action instructions opt into shared high-visibility guidance styles", () => {
  const instructionTargets = [
    "../../components/receive/guided-prompt.tsx",
    "../../components/receive/steps/invoice-step.tsx",
    "../../components/receive/steps/scan-step.tsx",
    "../../components/receive/steps/review-step.tsx",
    "../../components/receive/steps/confirm-step.tsx",
    "../../components/inventory/physical-audit-panel.tsx",
    "../../components/inventory/activate-pack-modal.tsx",
    "../../components/pos/lottery-pos.tsx",
    "../../components/alerts/operational-alerts-panel.tsx",
    "../../components/alerts/alerts-center.tsx",
    "../../components/display-slots/display-slot-card.tsx",
    "../../components/inventory/live-scan-dashboard.tsx",
    "../../components/onboarding/onboarding-checklist.tsx",
    "../../components/reports/ticket-status-lookup-report.tsx",
  ];
  for (const path of instructionTargets) {
    assert.match(read(path), /operator-guidance/, path);
  }
});
