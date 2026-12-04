import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  isShiftAuditPhaseComplete,
  resolveShiftWorkflowStep,
} from "../../components/shifts/workflow-state";

const lines = [
  { packId: "pack-1", beginningPhysicalTicket: 12, endingPhysicalTicket: null },
  { packId: "pack-2", beginningPhysicalTicket: 24, endingPhysicalTicket: 23 },
];

test("guided audit completion requires a recorded scan for every active display", () => {
  assert.equal(isShiftAuditPhaseComplete("beginning", ["pack-1", "pack-2"], lines), true);
  assert.equal(isShiftAuditPhaseComplete("ending", ["pack-1", "pack-2"], lines), false);
  assert.equal(isShiftAuditPhaseComplete("ending", ["pack-2"], lines), true);
  assert.equal(isShiftAuditPhaseComplete("beginning", ["pack-1", "new-pack"], lines), false);
  assert.equal(isShiftAuditPhaseComplete("beginning", [], []), true);
});

test("direct guided URLs cannot skip the required beginning audit", () => {
  assert.equal(resolveShiftWorkflowStep(undefined, false, false), "beginning");
  assert.equal(resolveShiftWorkflowStep("ending", false, false), "beginning");
  assert.equal(resolveShiftWorkflowStep("track", false, false), "beginning");
  assert.equal(resolveShiftWorkflowStep("close", false, false), "beginning");
});

test("ending audit remains required and final close requires server-completed audit state", () => {
  assert.equal(resolveShiftWorkflowStep("beginning", true, false), "track");
  assert.equal(resolveShiftWorkflowStep("ending", true, false), "ending");
  assert.equal(resolveShiftWorkflowStep("close", true, false), "ending");
  assert.equal(resolveShiftWorkflowStep("close", true, true), "close");
  assert.equal(resolveShiftWorkflowStep("track", true, false), "track");
  assert.equal(resolveShiftWorkflowStep("unexpected", true, false), null);
  assert.equal(resolveShiftWorkflowStep(undefined, true, false), null);
});

test("shift routes expose the exclusive audit steps and exact completion prompts", () => {
  const page = readFileSync("src/app/(dashboard)/shifts/page.tsx", "utf8");
  const workflow = readFileSync("src/components/shifts/shift-workflow.tsx", "utf8");
  const posPage = readFileSync("src/app/(dashboard)/pos/page.tsx", "utf8");

  assert.match(page, /<ShiftWorkflow[\s\S]*?step=\{workflowStep\}/);
  assert.match(workflow, /Beginning audit scan successful, proceed to track ticket/);
  assert.match(workflow, /Ending audit successful, please enter scratch-off sales and close the shift/);
  assert.match(workflow, /fetch\("\/api\/inventory-audits\/scan"/);
  assert.match(workflow, /fetch\("\/api\/inventory-audits\/end"/);
  assert.match(workflow, /fetch\("\/api\/shifts\/close"/);
  assert.match(posPage, /href=\{`\/shifts\?terminal=[\s\S]*?&step=ending`\}/);
  assert.match(posPage, />\s*Close Shift\s*</);
});

test("complete audit barcodes auto-submit without requiring Enter", () => {
  const workflow = readFileSync("src/components/shifts/shift-workflow.tsx", "utf8");

  assert.match(workflow, /!\/\^\\d\{14\}\$\/.test\(barcode\)/);
  assert.match(workflow, /setTimeout\(\(\) => \{ void submitAuditScan\(barcode\); \}, 120\)/);
  assert.match(workflow, /const auditRequestRef = useRef\(false\)/);
  assert.match(workflow, /if \(auditRequestRef\.current\) return/);
});

test("closed shift route reload preserves the finalized report and logout screen", () => {
  const page = readFileSync("src/app/(dashboard)/shifts/page.tsx", "utf8");
  const workflow = readFileSync("src/components/shifts/shift-workflow.tsx", "utf8");

  assert.match(page, /requestedStep === "close" && requestedShiftId[\s\S]*?storeId: session\.storeId, status: "CLOSED"/);
  assert.match(page, /!closedShiftForReport && <LivePageRefresh/);
  assert.match(page, /shift=\{closedShiftForReport\}[\s\S]*?step="close"[\s\S]*?isClosed/);
  assert.match(workflow, /ReportActions[\s\S]*?loadShiftReportDocument\(shift\.id\)/);
  assert.match(workflow, /printLabel="Print Shift Report"/);
  assert.match(workflow, /LogoutButton label="Sign out now"/);
  assert.match(workflow, /Review or print the shift report, then sign out before the next employee uses this terminal\./);
  assert.match(workflow, /!isClosed && !closed/);
});
