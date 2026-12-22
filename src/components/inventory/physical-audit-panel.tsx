"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import { PhoneBarcodeScanner } from "@/components/inventory/phone-barcode-scanner";
import { calculatePhysicalAuditInventory } from "@/lib/core-validation";
import { sortByDisplayNumber } from "@/lib/display-number-order";

interface AuditLine {
  id: string;
  packId?: string;
  slotNumber?: string;
  expectedTicket?: number;
  endingExpectedTicket?: number | null;
  variance?: number | null;
  noTicketToScan?: boolean;
  beginningPhysicalTicket: number | null;
  endingPhysicalTicket: number | null;
  beginningSource?: string;
  pack?: { serialNumber: string; game: { name: string } };
}

interface AuditState {
  id: string;
  status: string;
  lines: AuditLine[];
}

interface LiveAuditPack {
  packId: string;
  slotNumber: string;
  serialNumber: string;
  gameName: string;
  currentTicketNumber: number | null;
  firstTicket: number | null;
  ticketQuantity: number | null;
  firstOrLastTicket: string | null;
  ticketsPerPack: number | null;
  lineId: string | null;
  expectedTicket: number;
  endingExpectedTicket: number | null;
  beginningPhysicalTicket: number | null;
  beginningSource: string;
  endingPhysicalTicket: number | null;
  variance: number | null;
  noTicketToScan?: boolean;
}

interface InventoryLine {
  packId: string;
  beginningTicket: number;
  pack: {
    currentTicketNumber: number | null;
    firstTicket: number | null;
    ticketQuantity: number | null;
    firstOrLastTicket: string | null;
    game: { ticketsPerPack: number };
  };
}

export function sortPhysicalAuditLines(lines: readonly AuditLine[]): AuditLine[] {
  return sortByDisplayNumber(lines, (line) => line.slotNumber);
}

export default function PhysicalAuditPanel({ shiftId, audit, activeDisplayPackIds, inventoryLines = [] }: { shiftId: string; audit?: AuditState; activeDisplayPackIds: string[]; inventoryLines?: InventoryLine[] }) {
  const router = useRouter();
  const [phase, setPhase] = useState<"beginning" | "ending">(() =>
    activeDisplayPackIds.length > 0 && activeDisplayPackIds.every((packId) => (audit?.lines ?? []).some((line) => line.packId === packId && line.beginningPhysicalTicket !== null))
      ? "ending"
      : "beginning"
  );
  const [barcode, setBarcode] = useState("");
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState<"success" | "error">("success");
  const [scanLoading, setScanLoading] = useState(false);
  const [localLines, setLocalLines] = useState<AuditLine[]>(audit?.lines ?? []);
  const [livePacks, setLivePacks] = useState<LiveAuditPack[]>([]);
  const [liveLoaded, setLiveLoaded] = useState(false);
  const [liveUpdatedAt, setLiveUpdatedAt] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const scanRequestRef = useRef(false);
  const refocusAuditInput = useCallback(() => {
    window.requestAnimationFrame(() => {
      const input = inputRef.current;
      if (input && !input.disabled && document.visibilityState === "visible") input.focus({ preventScroll: true });
    });
  }, []);
  useEffect(() => {
    refocusAuditInput();
    const restoreFocus = () => refocusAuditInput();
    const onVisibilityChange = () => { if (document.visibilityState === "visible") restoreFocus(); };
    window.addEventListener("focus", restoreFocus);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("focus", restoreFocus);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [refocusAuditInput]);
  useEffect(() => {
    if (!scanLoading) refocusAuditInput();
  }, [audit?.id, audit?.status, phase, refocusAuditInput, scanLoading]);
  useEffect(() => setLocalLines(audit?.lines ?? []), [audit]);
  const loadLiveAudit = useCallback(async () => {
    if (!audit?.id || audit.status !== "OPEN") return;
    try {
      const response = await fetch(`/api/inventory-audits/${encodeURIComponent(audit.id)}`, { cache: "no-store" });
      if (!response.ok) return;
      const data = await response.json() as { activePacks?: LiveAuditPack[]; updatedAt?: string };
      setLivePacks(data.activePacks ?? []);
      setLiveLoaded(true);
      setLiveUpdatedAt(data.updatedAt ?? new Date().toISOString());
    } catch {
      // Keep the last confirmed checklist visible during a short network interruption.
    }
  }, [audit]);
  useEffect(() => {
    setLiveLoaded(false);
    setLivePacks([]);
    setLiveUpdatedAt(null);
  }, [audit?.id]);
  useEffect(() => {
    if (!audit || audit.status !== "OPEN") return;
    void loadLiveAudit();
    const timer = window.setInterval(() => { void loadLiveAudit(); }, 5000);
    return () => window.clearInterval(timer);
  }, [audit, loadLiveAudit]);
  const lines = useMemo(() => {
    const packs: LiveAuditPack[] = liveLoaded ? livePacks : activeDisplayPackIds.flatMap((packId) => {
      const line = localLines.find((item) => item.packId === packId);
      if (!line) return [];
      return [{
        packId, slotNumber: line.slotNumber ?? "—", serialNumber: line.pack?.serialNumber ?? packId,
        gameName: line.pack?.game.name ?? "Game", currentTicketNumber: null, firstTicket: null,
        ticketQuantity: null, firstOrLastTicket: null, ticketsPerPack: null, lineId: line.id,
        expectedTicket: line.expectedTicket ?? 0, endingExpectedTicket: line.endingExpectedTicket ?? null,
        beginningPhysicalTicket: line.beginningPhysicalTicket, beginningSource: line.beginningSource ?? "AWAITING_PHYSICAL_SCAN",
        endingPhysicalTicket: line.endingPhysicalTicket, variance: line.variance ?? null,
      }];
    });
    return sortPhysicalAuditLines(packs.map((pack) => {
      const existing = localLines.find((line) => line.packId === pack.packId);
      return existing ? { ...existing, noTicketToScan: pack.noTicketToScan ?? existing.noTicketToScan } : {
        id: pack.lineId ?? `pending-${pack.packId}`,
        packId: pack.packId,
        slotNumber: pack.slotNumber,
        expectedTicket: pack.expectedTicket,
        endingExpectedTicket: pack.endingExpectedTicket,
        variance: pack.variance,
        noTicketToScan: pack.noTicketToScan,
        beginningPhysicalTicket: pack.beginningPhysicalTicket,
        beginningSource: pack.beginningSource,
        endingPhysicalTicket: pack.endingPhysicalTicket,
        pack: { serialNumber: pack.serialNumber, game: { name: pack.gameName } },
      } satisfies AuditLine;
    }));
  }, [activeDisplayPackIds, liveLoaded, livePacks, localLines]);
  const activePackIds = liveLoaded ? livePacks.map((pack) => pack.packId) : activeDisplayPackIds;
  const activeCount = activePackIds.length;
  // An empty display has nothing to reconcile. Treat 0/0 as complete so the
  // shift can move directly to closing without requiring a phantom scan.
  const lineByPack = new Map(lines.map((line) => [line.packId, line]));
  const beginningScanned = activePackIds.filter((packId) => lineByPack.get(packId)?.beginningPhysicalTicket != null).length;
  const closingScanned = activePackIds.filter((packId) => {
    const line = lineByPack.get(packId);
    return line?.noTicketToScan === true || line?.endingPhysicalTicket != null;
  }).length;
  const scanned = phase === "beginning" ? beginningScanned : closingScanned;
  const beginningComplete = activeCount === 0 || beginningScanned >= activeCount;
  const closingComplete = audit?.status === "COMPLETED" || activeCount === 0 || closingScanned >= activeCount;
  const varianceLines = lines.filter((line) => line.endingPhysicalTicket !== null && Number(line.variance ?? 0) !== 0);
  const shortCount = varianceLines.reduce((sum, line) => sum + Math.max(-Number(line.variance ?? 0), 0), 0);
  const overCount = varianceLines.reduce((sum, line) => sum + Math.max(Number(line.variance ?? 0), 0), 0);

  async function beginAudit() {
    const response = await fetch("/api/inventory-audits/begin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ shiftId }) });
    if (!response.ok) { setMessageType("error"); setMessage((await response.json()).error ?? "Unable to begin audit."); return; }
    window.location.reload();
  }

  const scan = useCallback(async (value = barcode) => {
    if (!value.trim() || !audit || scanRequestRef.current) return;
    const normalized = value.trim().replace(/\D/g, "");
    setBarcode("");
    setMessage("");
    if (!/^\d{14}$/.test(normalized)) {
      setMessageType("error");
      setMessage("Scan the complete 14-digit ticket barcode. No audit scan was recorded.");
      refocusAuditInput();
      return;
    }

    scanRequestRef.current = true;
    setScanLoading(true);
    try {
      const response = await fetch("/api/inventory-audits/scan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ auditId: audit.id, serialNumber: normalized, phase }) });
      const data = await response.json().catch(() => ({})) as AuditLine & { error?: string; variance?: number; scannedSoldTicket?: boolean };
      setMessageType(response.ok ? "success" : "error");
      setMessage(response.ok
        ? `Audit scan recorded. Variance: ${Number(data.variance) > 0 ? "+" : ""}${data.variance ?? 0}.${data.scannedSoldTicket ? " Previously tracked ticket excluded from remaining inventory." : ""}`
        : data.error ?? "Unable to record audit scan.");
      if (response.ok) {
        setLocalLines((current) => {
          const index = current.findIndex((line) => line.id === data.id);
          if (index === -1) return [...current, data];
          return current.map((line) => line.id === data.id || line.packId === data.packId ? data : line);
        });
        setLivePacks((current) => current.map((pack) => pack.packId === data.packId ? { ...pack, ...data, lineId: data.id } : pack));
        const physicalTicketField = phase === "beginning" ? "beginningPhysicalTicket" : "endingPhysicalTicket";
        const phaseCompleteAfterScan = activePackIds.every((packId) => packId === data.packId
          || lines.some((line) => line.packId === packId && line[physicalTicketField] != null));
        if (phaseCompleteAfterScan) router.refresh();
      }
    } catch {
      setMessageType("error");
      setMessage("Unable to connect. The audit scan was not recorded; scan again when the connection is restored.");
    } finally {
      setScanLoading(false);
      scanRequestRef.current = false;
      refocusAuditInput();
    }
  }, [activePackIds, audit, barcode, lines, phase, refocusAuditInput, router]);

  useEffect(() => {
    if (!audit || audit.status !== "OPEN" || scanLoading || !/^\d{14}$/.test(barcode)) return;
    const timeout = window.setTimeout(() => { void scan(barcode); }, 120);
    return () => window.clearTimeout(timeout);
  }, [audit, barcode, scan, scanLoading]);

  return (
    <Panel className="p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h3 className="text-base font-semibold">Physical Inventory Audit</h3><p className="text-xs text-text-tertiary">Scan each display pack. Audit scans do not change tracked ticket totals.</p></div>
      {!audit && <Button onClick={beginAudit}>Begin Opening Audit</Button>}
      </div>
      {audit && audit.status === "OPEN" && <>
        <div className="mt-3 flex flex-wrap items-center gap-2"><Button size="sm" className={beginningComplete ? "!border-emerald-700 !bg-emerald-700 !text-white hover:!bg-emerald-800" : "!border-red-700 !bg-red-700 !text-white hover:!bg-red-800"} onClick={() => setPhase("beginning")}>Opening Audit · {beginningComplete ? "Complete" : "Required"}</Button><Button size="sm" className={closingComplete ? "!border-emerald-700 !bg-emerald-700 !text-white hover:!bg-emerald-800" : "!border-red-700 !bg-red-700 !text-white hover:!bg-red-800"} disabled={!beginningComplete} onClick={() => setPhase("ending")}>Closing Audit · {closingComplete ? "Scans complete" : "Required"}</Button><span className={`text-sm font-medium ${scanned === activeCount ? "text-emerald-700" : "text-text-secondary"}`}>{phase === "beginning" ? "Opening" : "Closing"}: {scanned}/{activeCount} Scanned{scanned === activeCount ? " (Complete)" : ""}</span><span className="text-[11px] text-text-tertiary">{liveLoaded ? `Live list · updated ${liveUpdatedAt ? new Date(liveUpdatedAt).toLocaleTimeString() : "now"}` : "Loading active displays…"}</span></div>
        {!beginningComplete && <p className="operator-guidance-hint mt-3 border border-amber-300 bg-amber-50 p-3 text-amber-900">Complete the Opening Audit first. The Closing Audit becomes available afterward.</p>}
        <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto]">
          <input
            ref={inputRef}
            autoFocus
            value={barcode}
            inputMode="numeric"
            onChange={(event) => setBarcode(event.target.value.replace(/\D/g, ""))}
            onPaste={(event) => { event.preventDefault(); setBarcode(event.clipboardData.getData("text").replace(/\D/g, "")); }}
            onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void scan(barcode); } }}
            placeholder={phase === "beginning" ? "Scan the current ticket for the Opening Audit" : "Scan the current ticket for the Closing Audit"}
            aria-label={`${phase === "beginning" ? "Opening" : "Closing"} physical audit barcode`}
            className="min-w-0 rounded-md border-2 border-border px-3 py-3 font-mono text-lg tracking-wider"
          />
          <Button onClick={() => { void scan(barcode); }} disabled={scanLoading || !barcode.trim()}>Record {phase === "beginning" ? "Opening" : "Closing"} Scan</Button>
        </div>
        <p className="operator-guidance mt-3 p-3">{phase === "beginning" ? "Opening Audit: record the ticket currently on each display before ticket tracking begins." : "Closing Audit: record the ticket currently on each display before closing the shift."} Use one complete 14-digit ticket barcode.</p>
        <PhoneBarcodeScanner key={`${audit.id}-${phase}`} disabled={scanLoading} onScan={(value) => { setBarcode(""); void scan(value); }} />
      </>}
      {lines.length > 0 && <div className="mt-4 overflow-x-auto">
        <table className="w-full text-left text-xs" aria-label="Physical audit inventory counts">
          <thead><tr><th className="p-2">Display / Pack</th><th className="p-2">Beginning tickets</th><th className="p-2">Tickets tracked</th><th className="p-2">Expected ending</th><th className="p-2">Remaining tickets</th><th className="p-2">Ticket variance</th><th className="p-2">Scan status</th></tr></thead>
          <tbody>{lines.map((line) => {
            const livePack = livePacks.find((item) => item.packId === line.packId);
            const stock = inventoryLines.find((item) => item.packId === line.packId) ?? (livePack ? {
              packId: livePack.packId,
              beginningTicket: livePack.currentTicketNumber ?? livePack.firstTicket ?? 0,
              pack: {
                currentTicketNumber: livePack.currentTicketNumber,
                firstTicket: livePack.firstTicket,
                ticketQuantity: livePack.ticketQuantity,
                firstOrLastTicket: livePack.firstOrLastTicket,
                game: { ticketsPerPack: livePack.ticketsPerPack ?? livePack.ticketQuantity ?? 0 },
              },
            } : null);
            if (!stock) return null;
            const beginning = stock.beginningTicket;
            const opening = phase === "beginning" && audit?.status !== "COMPLETED";
            const expected = opening ? beginning : stock.pack.currentTicketNumber ?? beginning;
            const observed = opening ? line.beginningPhysicalTicket : line.endingPhysicalTicket;
            const result = observed == null ? null : calculatePhysicalAuditInventory(
              stock.pack.firstTicket ?? 1, stock.pack.ticketQuantity ?? stock.pack.game.ticketsPerPack,
              expected, observed, stock.pack.firstOrLastTicket,
            );
            const scannedInPhase = phase === "beginning" ? line.beginningPhysicalTicket !== null : line.endingPhysicalTicket !== null;
            return <tr key={line.id} className={`border-t border-border ${scannedInPhase ? "" : "bg-amber-50/60"}`}>
              <td className="p-2"><span className="font-semibold">Display {line.slotNumber}</span><span className="ml-2 text-text-tertiary">{line.pack?.serialNumber ?? line.packId}</span></td><td className="p-2">{beginning}</td>
              <td className="p-2">{Math.max(beginning - expected, 0)}</td><td className="p-2">{expected}</td>
              <td className="p-2">{line.noTicketToScan && phase === "ending" ? "0 — no tickets remaining" : result?.remaining ?? "Not scanned"}</td>
              <td className="p-2">{line.noTicketToScan && phase === "ending" ? "0" : result ? `${result.variance > 0 ? "+" : ""}${result.variance}` : "Not scanned"}</td><td className={`p-2 font-semibold ${scannedInPhase ? "text-emerald-700" : "text-amber-700"}`}>{line.noTicketToScan && phase === "ending" ? "No ticket remaining — recorded as 0" : scannedInPhase ? phase === "beginning" && line.beginningSource === "ACTIVATION_SNAPSHOT" ? "Auto-baselined on activation" : "Scanned" : `Needs ${phase === "beginning" ? "opening" : "closing"} scan`}</td>
            </tr>;
          })}</tbody>
        </table>
        <p className="mt-2 text-xs text-text-tertiary">Beginning − tickets tracked = expected ending in either direction. Tracked tickets are excluded from remaining stock; ticket variance = scanned ID − expected ID.</p>
      </div>}
      {audit?.status === "COMPLETED" && <section className="mt-4 border border-border bg-surface-soft p-4" aria-label="Physical audit variance report">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h4 className="text-sm font-bold text-text">Physical audit reconciliation</h4><p className="mt-1 text-xs text-text-secondary">Observed closing ticket compared with the system ticket after tracked tickets.</p></div>
          <span className={`border px-2 py-1 text-xs font-bold ${varianceLines.length ? "border-amber-300 bg-amber-50 text-amber-800" : "border-emerald-300 bg-emerald-50 text-emerald-800"}`}>
            {varianceLines.length ? `${varianceLines.length} pack variance${varianceLines.length === 1 ? "" : "s"}` : "All packs reconciled"}
          </span>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
          <div className="border border-border bg-surface p-2"><span className="text-text-tertiary">Packs checked</span><strong className="ml-2 text-text">{lines.length}</strong></div>
          <div className="border border-border bg-surface p-2"><span className="text-text-tertiary">Negative ticket delta</span><strong className="ml-2 text-red-700">{shortCount}</strong></div>
          <div className="border border-border bg-surface p-2"><span className="text-text-tertiary">Positive ticket delta</span><strong className="ml-2 text-amber-700">{overCount}</strong></div>
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-xs">
            <thead><tr className="border-b border-border text-text-tertiary"><th className="py-2 pr-3">Display / Pack</th><th className="py-2 pr-3">System expected</th><th className="py-2 pr-3">Observed</th><th className="py-2">Difference</th></tr></thead>
            <tbody>{lines.map((line) => {
              const expected = Number(line.endingExpectedTicket ?? line.expectedTicket ?? 0);
              const observed = Number(line.endingPhysicalTicket ?? 0);
              const variance = observed - expected;
              return <tr key={line.id} className="border-b border-border/70">
                <td className="py-2 pr-3"><span className="font-semibold text-text">Display {line.slotNumber ?? "—"}</span><span className="ml-2 text-text-secondary">{line.pack?.game.name ?? "Pack"} #{line.pack?.serialNumber ?? line.packId ?? "—"}</span></td>
                <td className="py-2 pr-3 tabular-nums">{expected}</td><td className="py-2 pr-3 tabular-nums">{observed}</td>
                <td className={`py-2 font-bold tabular-nums ${variance < 0 ? "text-red-700" : variance > 0 ? "text-amber-700" : "text-emerald-700"}`}>{variance > 0 ? `+${variance}` : variance}</td>
              </tr>;
            })}</tbody>
          </table>
        </div>
        {varianceLines.length > 0 && <p className="operator-guidance-hint mt-3 border border-amber-300 bg-amber-50 p-3 text-amber-900">Review each flagged pack before resolving the variance. Variance equals observed physical ticket minus system-expected physical ticket.</p>}
      </section>}
      {message && <p role={messageType === "error" ? "alert" : "status"} aria-live={messageType === "error" ? "assertive" : "polite"} className={`mt-2 text-base font-black ${messageType === "success" ? "text-emerald-700" : "text-red-700"}`}>{message}</p>}
    </Panel>
  );
}
