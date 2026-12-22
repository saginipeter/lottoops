export type ShiftWorkflowStep = "beginning" | "ending" | "track" | "close";
export type ShiftAuditPhase = "beginning" | "ending";

export interface ShiftWorkflowAuditLine {
  packId: string;
  beginningPhysicalTicket: number | null;
  endingPhysicalTicket: number | null;
  noTicketToScan?: boolean;
}

export function isShiftAuditPhaseComplete(
  phase: ShiftAuditPhase,
  activePackIds: readonly string[],
  lines: readonly ShiftWorkflowAuditLine[],
): boolean {
  const scannedTicket = phase === "beginning"
    ? "beginningPhysicalTicket"
    : "endingPhysicalTicket";

  return activePackIds.every((packId) =>
    lines.some((line) => line.packId === packId && (phase === "ending" && line.noTicketToScan === true || line[scannedTicket] != null)),
  );
}

/** Resolve workflow state without allowing a direct URL to skip either audit. */
export function resolveShiftWorkflowStep(
  requestedStep: string | undefined,
  openingAuditComplete: boolean,
  endingAuditComplete: boolean,
): ShiftWorkflowStep | null {
  if (!openingAuditComplete) return "beginning";
  if (requestedStep !== undefined && requestedStep !== "beginning" && requestedStep !== "ending" && requestedStep !== "track" && requestedStep !== "close") return null;
  if (requestedStep === undefined) return null;
  if (requestedStep === "beginning") return "track";
  if (requestedStep === "track") return "track";
  if (requestedStep === "ending" || requestedStep === "close") {
    return endingAuditComplete ? "close" : "ending";
  }
  return "beginning";
}
