"use client";

import Link from "next/link";
import { useState } from "react";
import { CheckCircle2, Clock3, LogIn, LogOut, ScanLine, Users } from "lucide-react";
import PhysicalAuditPanel from "@/components/inventory/physical-audit-panel";
import { formatCurrency } from "@/lib/utils";
import { ReportActions } from "@/components/reports/report-actions";
import { loadShiftReportDocument } from "@/lib/shift-report";
import { InlineGuidance } from "@/components/ui/inline-guidance";
import { LogoutButton } from "@/components/auth/logout-button";
import { BackButton } from "@/components/layout/back-button";

type ShiftEvent = { id: string; action: string; detail: string; timestamp: string; performedBy: string };
type Participant = { userId: string; name: string; email: string; firstSeenAt: string; lastSeenAt: string };
type OpenShiftOption = { id: string; shiftNumber: number | null; openedAt: string };
type ShiftPosProps = {
  shift: any | null;
  recentClosedShift?: any | null;
  terminalId: string;
  terminalOptions?: string[];
  openShifts?: OpenShiftOption[];
  selectedShiftId?: string | null;
  canManageShifts?: boolean;
  canOpenShifts?: boolean;
  isEmployee?: boolean;
  activeDisplayPackCount: number;
  activeDisplayPackIds: string[];
  shiftEvents: ShiftEvent[];
  participants: Participant[];
  employeeName: string;
  storeName: string;
};

export function ShiftPos({
  shift, recentClosedShift, terminalId, terminalOptions = ["T1", "T2"], openShifts = [], selectedShiftId,
  canManageShifts = false, canOpenShifts = false, isEmployee = false, activeDisplayPackCount,
  activeDisplayPackIds, shiftEvents, participants, employeeName, storeName,
}: ShiftPosProps) {
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [newShiftNumber, setNewShiftNumber] = useState("");
  const [registerScratchOffSales, setRegisterScratchOffSales] = useState("");
  const [closedShiftId, setClosedShiftId] = useState<string | null>(null);
  const ticketsTracked = shift?.lines?.reduce((sum: number, line: any) => sum + Number(line.ticketsSold ?? 0), 0) ?? 0;
  const systemTrackedSales = shift?.lines?.reduce((sum: number, line: any) => sum + Number(line.salesAmount ?? 0), 0) ?? 0;
  const reportedAmount = registerScratchOffSales === "" ? null : Number(registerScratchOffSales);
  const salesVariance = reportedAmount === null ? null : reportedAmount - systemTrackedSales;
  const availableShiftNumbers = [1, 2].filter((number) => !openShifts.some((item) => item.shiftNumber === number));
  const terminalAuthorized = terminalOptions.includes(terminalId);
  const openingLines = shift?.inventoryAudit?.lines ?? [];
  const openingLineByPack = new Map(openingLines.map((line: any) => [line.packId, line]));
  const openingComplete = activeDisplayPackIds.length === 0 || activeDisplayPackIds.every((packId) => {
    const line = openingLineByPack.get(packId) as { beginningPhysicalTicket: number | null } | undefined;
    return line?.beginningPhysicalTicket != null;
  });
  const closingComplete = shift?.inventoryAudit?.status === "COMPLETED" || activeDisplayPackIds.length === 0 || activeDisplayPackIds.every((packId) => {
    const line = openingLineByPack.get(packId) as { endingPhysicalTicket: number | null } | undefined;
    return line?.endingPhysicalTicket != null;
  });
  const shiftStatusLabel = shift
    ? `Shift ${shift.shiftNumber ?? "—"} Open`
    : recentClosedShift
      ? `Shift ${recentClosedShift.shiftNumber ?? "—"} Closed`
      : "No open shift";

  async function requestShift(payload: { shiftNumber?: string; shiftId?: string }) {
    setLoading(true);
    setMessage("");
    try {
      const response = await fetch("/api/shifts/open", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ terminalId, ...payload, ...(payload.shiftNumber ? { shiftNumber: Number(payload.shiftNumber) } : {}) }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setMessage(data.error ?? "Unable to select or open this shift.");
        return;
      }
      window.location.assign(`/shifts?terminal=${encodeURIComponent(data.terminalId ?? terminalId)}&shiftId=${encodeURIComponent(data.shiftId)}&step=beginning`);
    } catch {
      setMessage("Unable to connect. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  async function clockOut() {
    if (!shift || reportedAmount === null || !Number.isFinite(reportedAmount) || reportedAmount < 0) {
      setMessage("Enter the cash register sales total before closing this shift.");
      return;
    }
    if (!closingComplete) {
      setMessage("Scan the ending ticket on every active display before closing this shift.");
      return;
    }
    if (!window.confirm("Add sales from the cash register and close this shift? The ending audit will be reconciled as part of the same step.")) return;
    setLoading(true);
    setMessage("");
    try {
      const response = await fetch("/api/shifts/close", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ shiftId: shift.id, registerScratchOffSales: reportedAmount }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) setMessage(data.error ?? "Unable to close shift.");
      else setClosedShiftId(shift.id);
    } catch {
      setMessage("Unable to connect. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  if (closedShiftId) {
    return <main className="mx-auto max-w-3xl space-y-4 p-6">
      <section className="border-4 border-emerald-600 bg-emerald-50 p-6 shadow-lg sm:p-8" role="status" aria-live="polite">
        <p className="text-2xl font-black text-emerald-950 sm:text-3xl">Shift Closed Successfully</p>
        <p className="mt-3 text-base font-bold leading-7 text-emerald-950 sm:text-lg">Please sign out of the system immediately so the next operator can log in cleanly.</p>
        <LogoutButton label="Sign out now" className="mt-5 min-h-14 w-full justify-center px-6 text-base font-black sm:w-auto" />
      </section>
      <h1 className="text-2xl font-black">Shift closed · {terminalId}</h1>
      <p className="text-sm text-slate-500">View or print the finalized ticket tracking and audit report.</p>
      <ReportActions key={closedShiftId} loadDocument={() => loadShiftReportDocument(closedShiftId)} />
    </main>;
  }

  return <div className="min-h-full bg-[#f4f7fb] text-[#17233f]">
    <header className="border-b border-slate-200 bg-white px-5 py-3 sm:px-8"><div className="mx-auto flex max-w-[1180px] items-center justify-between gap-4"><div><p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#087da8]">{storeName} · Shift management · {terminalId || "Choose terminal"}</p><h1 className="mt-1 text-2xl font-black tracking-tight">SHIFT</h1></div><div className="text-right"><p className="text-xs text-slate-500">Signed in as</p><p className="text-sm font-bold">{employeeName}</p><p className={`mt-1 inline-block rounded px-2 py-1 text-base font-black ${shift ? "bg-emerald-50 text-emerald-700" : recentClosedShift ? "bg-slate-100 text-slate-700" : "bg-amber-100 text-amber-950"}`}>{shiftStatusLabel}</p></div></div></header>
    <main className="mx-auto max-w-[1180px] px-5 py-5 sm:px-8 sm:py-7">
      {canOpenShifts && !shift && <InlineGuidance title="Choose Shift + Terminal">Select a terminal to continue. Choose a terminal, then select Shift 1 or Shift 2. Open shifts are not joined automatically.</InlineGuidance>}
      {shift && <InlineGuidance title={openingComplete ? "Close Shift" : "Opening Audit Required"}>{openingComplete ? "Close Shift: complete the ending audit scan, then add sales from the cash register." : "Complete Opening Audit: scan the first ticket on each active slot before tracking tickets."}</InlineGuidance>}
      {canOpenShifts && <section data-tour="shift-selection" className="mb-4 border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><p className="text-xs font-black uppercase tracking-wide text-[#087da8]">Choose Shift + Terminal</p><h2 className="mt-1 text-lg font-black">{terminalId ? `${terminalId} · Open shifts ${openShifts.length}/2` : "Select a terminal to continue"}</h2></div>
          {(canManageShifts || (isEmployee && !shift)) && <div className="flex flex-wrap gap-2">{terminalOptions.map((terminal) => <Link key={terminal} href={`/shifts?terminal=${encodeURIComponent(terminal)}`} aria-current={terminalId === terminal ? "page" : undefined} className={`min-h-11 border px-4 py-2 text-sm font-black ${terminalId === terminal ? "border-[#087da8] bg-[#087da8] text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}>{terminal}</Link>)}</div>}
          {openShifts.length > 0 && !isEmployee && <div className="flex flex-wrap gap-2">{openShifts.map((item) => <Link key={item.id} href={`/shifts?terminal=${encodeURIComponent(terminalId)}&shiftId=${encodeURIComponent(item.id)}`} aria-current={selectedShiftId === item.id ? "page" : undefined} className={`min-h-11 border px-4 py-2 text-sm font-black ${selectedShiftId === item.id ? "border-[#087da8] bg-[#087da8] text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}>Shift {item.shiftNumber ?? "—"}</Link>)}</div>}
        </div>
        {!terminalId && <p className="operator-guidance-hint mt-3">Choose a terminal, then select Shift 1 or Shift 2. Open shifts are not joined automatically.</p>}
        {terminalId && !terminalAuthorized && <p className="mt-3 border border-amber-300 bg-amber-50 p-3 text-sm font-bold text-amber-900">No active authorized terminal is available for this store. Ask a manager to activate a terminal before selecting a shift.</p>}
        {terminalAuthorized && openShifts.length === 0 && <p className="operator-guidance-hint mt-2">No shift is open on {terminalId}. Open Shift 1 or Shift 2 for staff to join.</p>}
        {terminalAuthorized && isEmployee && !shift && openShifts.length > 0 && <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-4"><p className="mr-2 text-sm font-bold text-slate-700">Join an open shift:</p>{openShifts.map((item) => <button key={item.id} type="button" disabled={loading} onClick={() => requestShift({ shiftId: item.id })} className="min-h-11 border-2 border-[#087da8] bg-white px-4 py-2 text-sm font-black text-[#087da8] disabled:opacity-50">{loading ? "Joining…" : `Shift ${item.shiftNumber}`}</button>)}</div>}
        {canManageShifts && openShifts.length > 0 && <p className="mt-2 text-xs text-slate-500">Managers and owners may switch between shifts on this terminal.</p>}
        {terminalAuthorized && (canManageShifts || (isEmployee && !shift)) && availableShiftNumbers.length > 0 && <div className="mt-4 grid gap-3 border-t border-slate-200 pt-4 sm:grid-cols-[1fr_auto] sm:items-end"><label className="text-xs font-black uppercase tracking-wide text-slate-500">Open a new shift<select value={newShiftNumber} onChange={(event) => setNewShiftNumber(event.target.value)} className="mt-2 min-h-11 w-full border border-slate-300 bg-white px-3 text-sm font-bold text-slate-800"><option value="">Select Shift 1 or 2</option>{availableShiftNumbers.map((number) => <option key={number} value={number}>Shift {number}</option>)}</select></label><button type="button" onClick={() => requestShift({ shiftNumber: newShiftNumber })} disabled={loading || !newShiftNumber} className="min-h-11 bg-[#087da8] px-4 text-sm font-black text-white disabled:bg-slate-300">{loading ? "Opening…" : `Open Shift ${newShiftNumber || "—"}`}</button></div>}
        {terminalAuthorized && availableShiftNumbers.length === 0 && <p className="mt-3 text-sm text-slate-500">Shift 1 and Shift 2 are already open on this terminal.</p>}
        {message && <p className="mt-3 border border-red-200 bg-red-50 p-3 text-sm font-bold text-red-800" role="alert">{message}</p>}
      </section>}
      {!shift ? <ClockedOut employeeName={employeeName} terminalId={terminalId} recentClosedShift={recentClosedShift} isEmployee={isEmployee} message={canOpenShifts ? "" : message} /> : <>
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"><div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center"><div className="flex items-center gap-4"><span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700"><Clock3 size={28} /></span><div><p className="text-xs font-black uppercase tracking-[0.16em] text-emerald-700">Shift {shift.shiftNumber ?? "—"} in progress</p><h2 className="mt-1 text-2xl font-black">Shift {shift.shiftNumber ?? "—"} · {terminalId}</h2><p className="mt-1 text-sm text-slate-500">Opened by {shift.openedBy?.name ?? employeeName} · {formatDate(shift.openedAt)}</p></div></div><Link href={`/pos${shift.id ? `?shiftId=${encodeURIComponent(shift.id)}` : ""}`} className="inline-flex min-h-14 items-center justify-center gap-2 rounded-xl border-2 border-[#087da8] bg-[#087da8] px-6 text-base font-black text-white shadow-md transition-colors hover:bg-[#066989]"><ScanLine size={19} /> Track Tickets</Link></div>{message && <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm font-bold text-red-700" role="alert">{message}</p>}</section>
        <section className="mt-4"><div className="mb-3 flex items-end justify-between"><div><p className="text-sm font-semibold text-slate-500">Handover summary</p><h2 className="text-xl font-black">Current shift at a glance</h2></div><span className="text-xs font-bold text-slate-500">{shiftEvents.length} activity events</span></div><div className="grid grid-cols-2 gap-3 sm:grid-cols-4"><Stat label="Active displays" value={String(activeDisplayPackCount)} /><Stat label="Tickets tracked" value={String(ticketsTracked)} /><Stat label="Tracked value" value={formatCurrency(systemTrackedSales)} /><Stat label="Team members" value={String(Math.max(participants.length, 1))} /></div></section>
        <section className="mt-4 grid gap-4 lg:grid-cols-[1.1fr_0.9fr]"><div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex items-center justify-between gap-3"><div><h3 className="font-black">Handover details</h3><p className="mt-1 text-xs text-slate-500">Use this summary when another employee takes over.</p></div><Users className="text-[#1688ff]" size={21} /></div><div className="mt-4 grid grid-cols-2 gap-3"><Detail label="Terminal" value={terminalId} /><Detail label="Shift" value={`Shift ${shift.shiftNumber ?? "—"}`} /><Detail label="Opened" value={formatDate(shift.openedAt)} /><Detail label="Opened by" value={shift.openedBy?.name ?? "Unknown"} /></div><div className="mt-4"><p className="text-xs font-black uppercase tracking-wide text-slate-500">Team on shift</p><div className="mt-2 flex flex-wrap gap-2">{participants.length === 0 ? <span className="text-sm text-slate-500">Only the opening employee is recorded.</span> : participants.map((person) => <span key={person.userId} className="rounded-full bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-800">{person.name}</span>)}</div></div></div><div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex items-center justify-between"><div><h3 className="font-black">Shift checklist</h3><p className="mt-1 text-xs text-slate-500">Finish both audit scans before closing.</p></div><CheckCircle2 className={closingComplete ? "text-emerald-600" : "text-slate-300"} size={22} /></div><div className="mt-4 space-y-2"><Checklist label="Opening Audit" complete={openingComplete} /><Checklist label="Ending ticket scans" complete={closingComplete} /></div></div></section>
        <section className="mt-4" id="physical-audit"><PhysicalAuditPanel shiftId={shift.id} audit={shift.inventoryAudit} activeDisplayPackIds={activeDisplayPackIds} inventoryLines={shift.lines} /></section>
        <section data-tour="shift-audit-print" className="mt-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><h3 className="font-black">Print Shift Audit</h3><p className="mt-1 text-sm text-slate-500">Print the current shift audit before closing or when a mid-shift issue needs a record.</p><div className="mt-3"><ReportActions key={`mid-shift-${shift.id}`} loadDocument={() => loadShiftReportDocument(shift.id)} /></div></section>
        <section className="mt-4"><RegisterSalesReconciliation systemTrackedSales={systemTrackedSales} registerScratchOffSales={registerScratchOffSales} setRegisterScratchOffSales={setRegisterScratchOffSales} variance={salesVariance} onClose={clockOut} loading={loading} closeReady={closingComplete} /></section>
        <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><h3 className="font-black">Latest activity</h3>{shiftEvents.length === 0 ? <p className="mt-3 text-sm text-slate-500">No activity recorded yet.</p> : <div className="mt-3 grid gap-2 sm:grid-cols-2">{shiftEvents.slice(0, 6).map((event) => <div key={event.id} className="rounded-lg bg-slate-50 p-3"><p className="text-xs font-black uppercase text-slate-500">{event.action.replaceAll("_", " ")}</p><p className="mt-1 text-sm">{event.detail}</p></div>)}</div>}</section>
      </>}
      {!shift && recentClosedShift && <div className="mt-3"><ReportActions key={recentClosedShift.id} loadDocument={() => loadShiftReportDocument(recentClosedShift.id)} /></div>}
    </main><div className="mx-auto flex max-w-[1180px] justify-between px-5 pb-5 text-xs font-semibold text-slate-500 sm:px-8"><BackButton fallback="/" dashboardHref={isEmployee ? "/employee" : "/"} className="min-h-11 border-0 bg-transparent px-0 text-xs font-semibold text-slate-500 hover:bg-transparent hover:text-[#1688ff] focus-visible:outline-[#1688ff]" /><span>Shift management · {terminalId}</span></div>
  </div>;
}

function ClockedOut({ employeeName, terminalId, recentClosedShift, isEmployee, message }: { employeeName: string; terminalId: string; recentClosedShift?: any; isEmployee: boolean; message: string }) {
  return <><section className="rounded-2xl border-2 border-amber-300 bg-white p-6 shadow-sm sm:p-10" aria-label="No shift selected"><div className="mx-auto max-w-xl text-center"><span className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[#1688ff]/10 text-[#1688ff]"><LogIn size={30} /></span><p className="mt-5 text-xs font-black uppercase tracking-[0.18em] text-[#087da8]">{isEmployee ? "Choose or open a store shift" : "Shift management"}</p><h2 className="mt-2 text-3xl font-black sm:text-4xl">{isEmployee ? `Welcome, ${employeeName}` : "No shift selected"}</h2><p className="operator-guidance mx-auto mt-4 max-w-2xl p-4">{isEmployee ? "Choose an open shift, or open Shift 1 or Shift 2 on any authorized terminal in your store. An Opening Audit is required before tracking tickets." : "Select an open shift or open a new numbered shift from the terminal controls above."}</p>{message && <p className="mt-4 rounded-lg bg-red-50 p-3 text-left text-sm font-bold text-red-700" role="alert">{message}</p>}</div></section>{recentClosedShift && <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-xs font-black uppercase tracking-wide text-slate-500">Last handover · {terminalId}</p><p className="mt-2 text-sm font-bold">Opened by {recentClosedShift.openedBy?.name ?? "Unknown"} · closed by {recentClosedShift.closedBy?.name ?? "Unknown"}</p><p className="mt-1 text-xs text-slate-500">{formatDate(recentClosedShift.closedAt)}</p></section>}</>;
}

function RegisterSalesReconciliation({ systemTrackedSales, registerScratchOffSales, setRegisterScratchOffSales, variance, onClose, loading, closeReady }: { systemTrackedSales: number; registerScratchOffSales: string; setRegisterScratchOffSales: (value: string) => void; variance: number | null; onClose: () => void; loading: boolean; closeReady: boolean }) {
  return (
    <div className="rounded-2xl border border-[#1688ff]/25 bg-white p-5 shadow-sm">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.16em] text-[#087da8]">Shift close check</p>
          <h3 className="mt-1 text-xl font-black">Add sales from cash register</h3>
          <p className="operator-guidance-hint mt-2">Enter the scratch-off sales total shown by the lottery register.</p>
          <p className="mt-1 text-sm text-slate-500">After the ending scans are complete, this one submission records the total, reconciles the audit, and closes the shift.</p>
        </div>
        <div className="grid gap-2 text-right text-xs"><Detail label="Expected system sales" value={formatCurrency(systemTrackedSales)} /></div>
      </div>
      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end">
        <label className="block flex-1 text-xs font-black uppercase tracking-wide text-slate-500">Add sales from cash register
          <input value={registerScratchOffSales} onChange={(event) => setRegisterScratchOffSales(event.target.value)} inputMode="decimal" type="number" min="0" step="0.01" placeholder="0.00" className="mt-2 min-h-14 w-full rounded-xl border-2 border-slate-200 px-4 text-2xl font-black outline-none focus:border-[#1688ff]" />
        </label>
        <div className={`min-h-14 rounded-xl px-4 py-3 text-center ${variance === null ? "bg-slate-100 text-slate-500" : Math.abs(variance) < 0.005 ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"}`}><p className="text-[10px] font-black uppercase">Difference</p><p className="text-lg font-black">{variance === null ? "—" : formatCurrency(variance)}</p></div>
        <button type="button" onClick={onClose} disabled={loading || !closeReady || registerScratchOffSales === "" || !Number.isFinite(Number(registerScratchOffSales)) || Number(registerScratchOffSales) < 0} className="inline-flex min-h-14 items-center justify-center gap-2 rounded-xl bg-[#17233f] px-5 text-sm font-black text-white disabled:bg-slate-300"><LogOut size={17} />{loading ? "Closing…" : "Add Sales & Close Shift"}</button>
      </div>
    </div>
  );
}

function formatDate(value: string | Date | null | undefined) { return value ? new Date(value).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "—"; }
function Stat({ label, value }: { label: string; value: string }) { return <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{label}</p><p className="mt-2 text-2xl font-black">{value}</p></div>; }
function Detail({ label, value }: { label: string; value: string }) { return <div className="rounded-lg bg-slate-50 p-3"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{label}</p><p className="mt-1 break-words font-bold">{value}</p></div>; }
function Checklist({ label, complete }: { label: string; complete: boolean }) { return <div className={`flex items-center justify-between rounded-lg p-3 ${complete ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}><span className="font-bold">{label}</span><span className="inline-flex items-center gap-1 text-xs font-black">{complete && <CheckCircle2 size={16} />}{complete ? "Complete" : "Required"}</span></div>; }
