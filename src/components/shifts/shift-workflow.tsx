"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, LoaderCircle, ScanLine } from "lucide-react";
import { PhoneBarcodeScanner } from "@/components/inventory/phone-barcode-scanner";
import { LogoutButton } from "@/components/auth/logout-button";
import { ReportActions } from "@/components/reports/report-actions";
import { loadShiftReportDocument } from "@/lib/shift-report";
import {
  isShiftAuditPhaseComplete,
  type ShiftAuditPhase,
  type ShiftWorkflowStep,
} from "./workflow-state";

type ActiveAuditPack = {
  packId: string;
  slotNumber: string;
  serialNumber: string;
  gameName: string;
  beginningPhysicalTicket: number | null;
  endingPhysicalTicket: number | null;
  noTicketToScan?: boolean;
};

type AuditSnapshot = {
  audit: { id: string; status: string; shiftId: string };
  activePacks: ActiveAuditPack[];
};

type ShiftInfo = {
  id: string;
  shiftNumber: number | null;
  terminalId: string | null;
  openedAt: string | Date;
  openedBy?: { name?: string | null } | null;
  inventoryAudit?: { id: string; status: string } | null;
};

export function ShiftWorkflow({
  shift,
  step,
  activeDisplayPackIds,
  expectedSales = 0,
  isClosed = false,
}: {
  shift: ShiftInfo;
  step: ShiftWorkflowStep;
  activeDisplayPackIds: string[];
  expectedSales?: number;
  isClosed?: boolean;
}) {
  const terminalId = shift.terminalId ?? "";
  const shiftUrl = `/shifts?terminal=${encodeURIComponent(terminalId)}&shiftId=${encodeURIComponent(shift.id)}`;
  const trackUrl = `/pos?terminal=${encodeURIComponent(terminalId)}&shiftId=${encodeURIComponent(shift.id)}`;
  const [snapshot, setSnapshot] = useState<AuditSnapshot | null>(null);
  const [barcode, setBarcode] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [registerScratchOffSales, setRegisterScratchOffSales] = useState("");
  const [closed, setClosed] = useState(false);
  const endingRequestRef = useRef(false);
  const auditRequestRef = useRef(false);
  const auditInputRef = useRef<HTMLInputElement>(null);
  const refocusAuditInput = useCallback(() => {
    window.requestAnimationFrame(() => {
      const input = auditInputRef.current;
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
    if ((step === "beginning" || step === "ending") && !loading) refocusAuditInput();
  }, [loading, refocusAuditInput, snapshot, step]);

  const refreshAudit = useCallback(async (): Promise<AuditSnapshot | null> => {
    const auditId = shift.inventoryAudit?.id;
    if (!auditId) {
      setError("The required shift audit is unavailable. Refresh this page or ask a manager for help.");
      return null;
    }
    try {
      const response = await fetch(`/api/inventory-audits/${encodeURIComponent(auditId)}`, { cache: "no-store" });
      const data = await response.json().catch(() => ({})) as Partial<AuditSnapshot> & { error?: string };
      if (!response.ok || !data.audit || !Array.isArray(data.activePacks)) {
        setError(data.error ?? "Unable to load the current audit. No shift step was skipped.");
        return null;
      }
      const next = { audit: data.audit, activePacks: data.activePacks } as AuditSnapshot;
      setSnapshot(next);
      setError("");
      return next;
    } catch {
      setError("Unable to connect to the audit service. No shift step was skipped.");
      return null;
    }
  }, [shift.inventoryAudit?.id]);

  useEffect(() => {
    if (step === "beginning" || step === "ending") void refreshAudit();
  }, [refreshAudit, step]);

  useEffect(() => {
    if (step !== "beginning" || !snapshot) return;
    if (isShiftAuditPhaseComplete("beginning", snapshot.activePacks.map((pack) => pack.packId), snapshot.activePacks)) {
      window.location.assign(`${shiftUrl}&step=track`);
    }
  }, [shiftUrl, snapshot, step]);

  const auditPhase: ShiftAuditPhase = step === "ending" ? "ending" : "beginning";
  const activePackIds = snapshot?.activePacks.map((pack) => pack.packId) ?? activeDisplayPackIds;
  const auditLines = snapshot?.activePacks ?? [];
  const phaseComplete = isShiftAuditPhaseComplete(auditPhase, activePackIds, auditLines);

  const finishEndingAudit = useCallback(async () => {
    const auditId = shift.inventoryAudit?.id;
    if (!auditId || endingRequestRef.current) return;
    endingRequestRef.current = true;
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/inventory-audits/end", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ auditId }),
      });
      const data = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) {
        setError(data.error ?? "Unable to complete the ending audit. Review the required scans and try again.");
        endingRequestRef.current = false;
        return;
      }
      window.location.assign(`${shiftUrl}&step=close`);
    } catch {
      setError("Unable to connect to the audit service. The shift has not been closed.");
      endingRequestRef.current = false;
    } finally {
      setLoading(false);
    }
  }, [shift.inventoryAudit?.id, shiftUrl]);

  useEffect(() => {
    if (step !== "ending" || !snapshot) return;
    if (snapshot.audit.status === "COMPLETED") {
      window.location.assign(`${shiftUrl}&step=close`);
      return;
    }
    if (isShiftAuditPhaseComplete("ending", snapshot.activePacks.map((pack) => pack.packId), snapshot.activePacks)) {
      void finishEndingAudit();
    }
  }, [finishEndingAudit, shiftUrl, snapshot, step]);

  const submitAuditScan = useCallback(async (value: string) => {
    if (auditRequestRef.current) return;
    const normalized = value.trim().replace(/\D/g, "");
    setBarcode("");
    setMessage("");
    setError("");
    if (normalized.length !== 14) {
      setError("Scan the complete 14-digit ticket barcode. No audit scan was recorded.");
      refocusAuditInput();
      return;
    }
    const auditId = shift.inventoryAudit?.id;
    if (!auditId) {
      setError("The required shift audit is unavailable. No audit scan was recorded.");
      return;
    }

    auditRequestRef.current = true;
    setLoading(true);
    try {
      const response = await fetch("/api/inventory-audits/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ auditId, serialNumber: normalized, phase: auditPhase }),
      });
      const data = await response.json().catch(() => ({})) as { error?: string; variance?: number; scannedSoldTicket?: boolean };
      if (!response.ok) {
        setError(data.error ?? "The barcode was not recorded. Scan the correct active display pack.");
        refocusAuditInput();
        return;
      }
      setMessage("Audit scan recorded successfully.");
      await refreshAudit();
    } catch {
      setError("Unable to connect. The barcode was not recorded; scan again when the connection is restored.");
    } finally {
      setLoading(false);
      auditRequestRef.current = false;
      refocusAuditInput();
    }
  }, [auditPhase, refocusAuditInput, refreshAudit, shift.inventoryAudit?.id]);

  useEffect(() => {
    if ((step !== "beginning" && step !== "ending") || !snapshot || loading || !/^\d{14}$/.test(barcode)) return;
    const timeout = window.setTimeout(() => { void submitAuditScan(barcode); }, 120);
    return () => window.clearTimeout(timeout);
  }, [barcode, loading, snapshot, step, submitAuditScan]);

  async function closeShift() {
    if (registerScratchOffSales === "" || !Number.isFinite(Number(registerScratchOffSales)) || Number(registerScratchOffSales) < 0) {
      setError("Enter the cash register sales total before closing this shift.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/shifts/close", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ shiftId: shift.id, registerScratchOffSales: Number(registerScratchOffSales) }),
      });
      const data = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) {
        setError(data.error ?? "Unable to close shift.");
        return;
      }
      setClosed(true);
    } catch {
      setError("Unable to connect. The shift has not been closed.");
    } finally {
      setLoading(false);
    }
  }

  const heading = step === "beginning" ? "Beginning Audit Scan" : step === "ending" ? "Ending Audit Scan" : step === "track" ? "Beginning Audit Complete" : "Close Shift";
  const scannedCount = snapshot?.activePacks.filter((pack) => auditPhase === "beginning" ? pack.beginningPhysicalTicket != null : pack.endingPhysicalTicket != null).length ?? 0;
  const totalCount = snapshot?.activePacks.length ?? activeDisplayPackIds.length;

  return <div className="min-h-full bg-[#f4f7fb] text-[#17233f]">
    <header className="border-b border-slate-200 bg-white px-5 py-3 sm:px-8">
      <div className="mx-auto flex max-w-4xl items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#087da8]">Shift {shift.shiftNumber ?? "—"} · {terminalId}</p>
          <h1 className="mt-1 text-2xl font-black">{heading}</h1>
        </div>
        <span className="text-right text-sm font-bold text-slate-600">{shift.openedBy?.name ?? "Assigned operator"}</span>
      </div>
    </header>

    <main className="mx-auto max-w-4xl px-5 py-6 sm:px-8 sm:py-8">
      {(step === "beginning" || step === "ending") && <>
        <section className="border-2 border-[#087da8] bg-white p-5 shadow-md sm:p-8" aria-labelledby="audit-title">
          <div className="flex items-start gap-4">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center bg-[#087da8]/10 text-[#087da8]"><ScanLine size={26} /></span>
            <div className="min-w-0 flex-1">
              <h2 id="audit-title" className="text-xl font-black">{heading}</h2>
              <p className="mt-2 text-base font-bold leading-6 text-[#087da8]">{step === "beginning" ? "Scan the current ticket on each active display before tracking begins." : "Scan the current ticket on each active display before closing the shift."}</p>
            </div>
          </div>
          <div className="mt-6">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-bold text-slate-700">{step === "beginning" ? "Beginning audit progress" : "Ending audit progress"}</p>
              <p className="text-sm font-black text-[#087da8]">{scannedCount}/{totalCount} scanned</p>
            </div>
            {totalCount > 0 && <div className="mt-2 h-2 overflow-hidden bg-slate-100" aria-hidden="true"><div className="h-full bg-[#087da8] transition-all" style={{ width: `${Math.min((scannedCount / totalCount) * 100, 100)}%` }} /></div>}
          </div>
          {snapshot && snapshot.activePacks.length > 0 && <ul className="mt-5 divide-y divide-slate-100 border border-slate-200" aria-label="Active displays for physical audit">
            {snapshot.activePacks.map((pack) => {
              const scanned = step === "beginning" ? pack.beginningPhysicalTicket != null : pack.endingPhysicalTicket != null;
              return <li key={pack.packId} className="flex items-center justify-between gap-3 px-3 py-3 text-sm">
                <span className="min-w-0"><span className="font-black">Display {String(pack.slotNumber).padStart(2, "0")}</span><span className="ml-2 text-slate-600">{pack.gameName} · Pack {pack.serialNumber}</span></span>
                <span className={scanned ? "shrink-0 text-right font-bold text-emerald-700" : "shrink-0 text-right font-bold text-amber-700"}>{pack.noTicketToScan && step === "ending" ? <>No ticket remaining<br /><span className="text-xs font-semibold">Closing recorded as 0</span></> : scanned ? "Scanned" : "Scan required"}</span>
              </li>;
            })}
          </ul>}
          {snapshot && snapshot.activePacks.length === 0 && <p className="mt-5 border border-emerald-200 bg-emerald-50 p-4 text-sm font-bold text-emerald-800">There are no active display packs requiring an audit scan.</p>}
          {!phaseComplete && <div className="mt-6 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
            <input
              ref={auditInputRef}
              value={barcode}
              onChange={(event) => setBarcode(event.target.value.replace(/\D/g, ""))}
              onPaste={(event) => { event.preventDefault(); setBarcode(event.clipboardData.getData("text").replace(/\D/g, "")); }}
              onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void submitAuditScan(barcode); } }}
              inputMode="numeric"
              autoComplete="off"
              autoFocus
              disabled={!snapshot}
              placeholder="Scan or enter the complete 14-digit ticket barcode"
              aria-label={`${heading} barcode`}
              className="min-h-14 min-w-0 border-2 border-slate-300 px-4 font-mono text-lg tracking-wider outline-none focus:border-[#087da8] disabled:bg-slate-100"
            />
            <button type="button" onClick={() => { void submitAuditScan(barcode); }} disabled={loading || !snapshot || !barcode.trim()} className="inline-flex min-h-14 items-center justify-center gap-2 bg-[#087da8] px-6 text-base font-black text-white hover:bg-[#066989] disabled:cursor-not-allowed disabled:bg-slate-300">
              {loading ? <LoaderCircle size={19} className="animate-spin" /> : <ScanLine size={19} />}
              {loading ? "Checking scan…" : `Record ${step === "beginning" ? "Beginning" : "Ending"} Scan`}
            </button>
          </div>}
          {!phaseComplete && <PhoneBarcodeScanner disabled={loading || !snapshot} onScan={(value) => { setBarcode(""); void submitAuditScan(value); }} />}
          {phaseComplete && step === "ending" && <div className="mt-5 inline-flex items-center gap-2 font-bold text-emerald-700" role="status"><LoaderCircle size={18} className="animate-spin" />Ending audit complete. Validating the audit before shift close…</div>}
          {message && <p className="mt-4 text-sm font-bold text-emerald-700" role="status" aria-live="polite">{message}</p>}
          {error && <p className="mt-4 border border-red-200 bg-red-50 p-3 text-sm font-bold text-red-800" role="alert" aria-live="assertive">{error}</p>}
        </section>
      </>}

      {step === "track" && <section className="border-2 border-emerald-600 bg-emerald-50 p-6 shadow-md sm:p-9" role="status" aria-live="polite">
        <div className="flex items-start gap-4"><CheckCircle2 className="mt-1 shrink-0 text-emerald-700" size={34} /><div>
          <h2 className="text-2xl font-black text-emerald-950">Beginning audit scan successful, proceed to track ticket</h2>
          <Link href={trackUrl} className="mt-6 inline-flex min-h-14 items-center justify-center gap-2 bg-[#087da8] px-8 text-lg font-black text-white shadow hover:bg-[#066989]"><ScanLine size={20} />Track Ticket</Link>
        </div></div>
      </section>}

      {step === "close" && <section className="border-2 border-emerald-600 bg-white p-6 shadow-md sm:p-9">
        {(closed || isClosed) ? <div role="status" aria-live="polite">
          <div className="flex items-center gap-3"><CheckCircle2 className="text-emerald-700" size={32} /><h2 className="text-2xl font-black">Shift closed successfully</h2></div>
          <p className="mt-3 text-base font-semibold text-slate-700">The ending audit and cash register sales were recorded. Review or print the shift report, then sign out before the next employee uses this terminal.</p>
          <div className="mt-6 space-y-5">
            <section className="border border-slate-200 bg-slate-50 p-4 sm:p-5" aria-label="Finalized shift report">
              <h3 className="mb-3 text-lg font-black">Finalized Shift Report</h3>
              <ReportActions
                key={shift.id}
                loadDocument={() => loadShiftReportDocument(shift.id)}
                viewLabel="View Shift Report"
                printLabel="Print Shift Report"
              />
            </section>
            <LogoutButton label="Sign out now" className="min-h-14 w-full justify-center px-6 text-base font-black sm:w-auto" />
          </div>
        </div> : <>
          <div className="flex items-start gap-4"><CheckCircle2 className="mt-1 shrink-0 text-emerald-700" size={34} /><div>
            <h2 className="operator-guidance mt-3 p-4 text-left text-emerald-950">Ending audit successful, please enter scratch-off sales and close the shift</h2>
            <p className="mt-3 text-sm text-slate-600">The ending physical audit is complete. Enter sales from the cash register and submit to close this shift.</p>
          </div></div>
          <div className="mt-7 grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
            <div className="space-y-3">
              <div className="border border-[#b7dce8] bg-[#eaf8fc] px-4 py-3">
                <p className="text-xs font-bold uppercase tracking-wide text-[#087da8]">Expected system sales</p>
                <p className="mt-1 text-xl font-black text-[#17233f]">${expectedSales.toFixed(2)}</p>
              </div>
              <label className="block text-sm font-bold text-slate-700">Add sales from cash register
                <input type="number" inputMode="decimal" min="0" step="0.01" value={registerScratchOffSales} onChange={(event) => setRegisterScratchOffSales(event.target.value)} placeholder="0.00" className="mt-2 min-h-14 w-full border-2 border-slate-300 px-4 text-2xl font-black outline-none focus:border-[#087da8]" />
              </label>
              {registerScratchOffSales !== "" && Number.isFinite(Number(registerScratchOffSales)) && <p className={`text-sm font-bold ${Math.abs(Number(registerScratchOffSales) - expectedSales) < 0.005 ? "text-emerald-700" : "text-amber-800"}`}>Difference from expected: ${(Number(registerScratchOffSales) - expectedSales).toFixed(2)}</p>}
            </div>
            <button type="button" onClick={() => { void closeShift(); }} disabled={loading || registerScratchOffSales === "" || !Number.isFinite(Number(registerScratchOffSales)) || Number(registerScratchOffSales) < 0} className="inline-flex min-h-14 items-center justify-center gap-2 bg-[#17233f] px-6 text-base font-black text-white hover:bg-[#24365e] disabled:cursor-not-allowed disabled:bg-slate-300">
              {loading ? <LoaderCircle size={19} className="animate-spin" /> : null}{loading ? "Closing Shift…" : "Add Sales & Close Shift"}
            </button>
          </div>
          {error && <p className="mt-4 border border-red-200 bg-red-50 p-3 text-sm font-bold text-red-800" role="alert">{error}</p>}
        </>}
      </section>}

      {!isClosed && !closed && <div className="mt-5"><Link href={shiftUrl} className="inline-flex min-h-11 items-center gap-2 px-2 text-sm font-bold text-slate-600 hover:text-[#087da8]">Shift Management</Link></div>}
    </main>
  </div>;
}
