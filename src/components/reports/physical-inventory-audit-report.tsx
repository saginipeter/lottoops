"use client";

import { useEffect, useMemo, useState } from "react";
import { ClipboardCheck, RefreshCw } from "lucide-react";
import { ReportDateFilter, type ReportDateRangeValue } from "@/components/reports/report-date-filter";
import { ReportActions } from "@/components/reports/report-actions";
import { loadMidShiftAuditSnapshotDocument } from "@/lib/mid-shift-audit-report";

interface AuditOption {
  auditId: string;
  shiftId: string;
  auditStatus: string;
  shiftStatus: string;
  shiftNumber: number | null;
  terminalId: string | null;
  openedAt: string;
  closedAt: string | null;
  openedBy: string;
}

function localDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function initialDateRange(): ReportDateRangeValue {
  const to = new Date();
  const from = new Date(to);
  from.setDate(from.getDate() - 29);
  return { from: localDateKey(from), to: localDateKey(to) };
}

const selectClassName = "min-h-10 border border-slate-300 bg-white px-3 text-sm font-bold text-[#17233f] outline-none focus:border-[#087da8] focus:ring-2 focus:ring-[#087da8]/20";

export function PhysicalInventoryAuditReport() {
  const [audits, setAudits] = useState<AuditOption[]>([]);
  const [selectedAuditId, setSelectedAuditId] = useState("");
  const [dateRange, setDateRange] = useState<ReportDateRangeValue>(initialDateRange);
  const [terminalFilter, setTerminalFilter] = useState("ALL");
  const [shiftFilter, setShiftFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    async function loadAudits() {
      setLoading(true);
      setError("");
      try {
        const params = new URLSearchParams({ from: dateRange.from, to: dateRange.to });
        if (terminalFilter !== "ALL") params.set("terminalId", terminalFilter);
        if (shiftFilter !== "ALL") params.set("shiftNumber", shiftFilter);
        const response = await fetch(`/api/reports/physical-inventory-audits?${params}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const data = await response.json().catch(() => ({})) as { audits?: AuditOption[]; error?: string };
        if (!response.ok) throw new Error(data.error ?? "Unable to load physical inventory audits.");
        const nextAudits = Array.isArray(data.audits) ? data.audits : [];
        setAudits(nextAudits);
        setSelectedAuditId((current) => nextAudits.some((audit) => audit.auditId === current)
          ? current
          : nextAudits.find((audit) => terminalFilter === "ALL" || audit.terminalId === terminalFilter)?.auditId ?? "");
      } catch (reason) {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : "Unable to load physical inventory audits.");
        setAudits([]);
        setSelectedAuditId("");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void loadAudits();
    return () => controller.abort();
  }, [dateRange.from, dateRange.to, shiftFilter, terminalFilter]);

  const terminalOptions = useMemo(() => Array.from(new Set(["T1", "T2", ...audits.flatMap((audit) => audit.terminalId ? [audit.terminalId] : [])])).sort(), [audits]);
  const filteredAudits = useMemo(() => audits.filter((audit) =>
    (terminalFilter === "ALL" || audit.terminalId === terminalFilter)
    && (shiftFilter === "ALL" || String(audit.shiftNumber ?? "unnumbered") === shiftFilter),
  ), [audits, shiftFilter, terminalFilter]);
  const selectedAudit = filteredAudits.find((audit) => audit.auditId === selectedAuditId);
  const dateFormatter = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" });

  useEffect(() => {
    if (selectedAudit || loading) return;
    setSelectedAuditId(filteredAudits[0]?.auditId ?? "");
  }, [filteredAudits, loading, selectedAudit]);

  return (
    <section className="space-y-4" aria-label="Physical Inventory Audit report">
      <div className="border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div>
          <h3 className="flex items-center gap-2 text-lg font-black text-[#17233f]"><ClipboardCheck size={20} className="text-[#087da8]" />Physical Inventory Audit</h3>
          <p className="mt-1 max-w-3xl text-sm text-slate-600">Choose a date range, terminal, and shift to preview or print a physical audit. Open shifts show a live snapshot; closed shifts show their saved audit readings.</p>
        </div>
        <div className="mt-4 grid gap-3 xl:grid-cols-[minmax(0,1fr)_12rem_12rem] xl:items-end">
          <ReportDateFilter value={dateRange} onChange={setDateRange} />
          <label className="flex flex-col gap-1 text-[10px] font-bold uppercase tracking-wide text-slate-500">
            Terminal
            <select aria-label="Audit terminal filter" value={terminalFilter} onChange={(event) => setTerminalFilter(event.target.value)} disabled={loading} className={selectClassName}>
              <option value="ALL">All terminals</option>
              {terminalOptions.map((terminalId) => <option key={terminalId} value={terminalId}>{terminalId}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[10px] font-bold uppercase tracking-wide text-slate-500">
            Shift
            <select aria-label="Audit shift filter" value={shiftFilter} onChange={(event) => setShiftFilter(event.target.value)} disabled={loading} className={selectClassName}>
              <option value="ALL">All shifts</option>
              <option value="1">Shift 1</option>
              <option value="2">Shift 2</option>
              <option value="unnumbered">Unnumbered</option>
            </select>
          </label>
        </div>
        {selectedAudit && <p className="mt-3 text-xs text-slate-500">
          {selectedAudit.terminalId ?? "No terminal"} · {selectedAudit.shiftNumber == null ? "Unnumbered shift" : `Shift ${selectedAudit.shiftNumber}`} · Opened {dateFormatter.format(new Date(selectedAudit.openedAt))} by {selectedAudit.openedBy}
          {selectedAudit.closedAt ? ` · Closed ${dateFormatter.format(new Date(selectedAudit.closedAt))}` : " · Shift open"}
          {selectedAudit.shiftStatus === "CLOSED" ? " · Historical audit" : " · Live snapshot"}
        </p>}
      </div>

      {loading && <p className="border border-slate-200 bg-white p-4 text-sm font-semibold text-slate-600"><RefreshCw size={15} className="mr-2 inline animate-spin" />Loading physical audits…</p>}
      {error && <p role="alert" className="border border-red-200 bg-red-50 p-4 text-sm font-bold text-red-800">{error}</p>}
      {!loading && !error && filteredAudits.length === 0 && <p className="border border-slate-200 bg-white p-4 text-sm text-slate-600">No physical audit records match these dates, terminal, and shift filters.</p>}
      {!loading && filteredAudits.length > 0 && <div className="border border-slate-200 bg-white p-4">
        <label className="mb-3 block max-w-2xl text-xs font-bold text-slate-700">
          Audit report
          <select aria-label="Select physical audit report" value={selectedAudit?.auditId ?? ""} onChange={(event) => setSelectedAuditId(event.target.value)} className={`${selectClassName} mt-1 w-full`}>
            {filteredAudits.map((audit) => <option key={audit.auditId} value={audit.auditId}>
              {audit.terminalId ?? "No terminal"} · {audit.shiftNumber == null ? "Unnumbered shift" : `Shift ${audit.shiftNumber}`} · {dateFormatter.format(new Date(audit.openedAt))} · {audit.shiftStatus === "CLOSED" ? "Historical" : "Open"}
            </option>)}
          </select>
        </label>
        {selectedAudit && <ReportActions
          key={selectedAudit.auditId}
          loadDocument={() => loadMidShiftAuditSnapshotDocument(selectedAudit.auditId)}
          refreshOnNewAction
          viewLabel="Preview Physical Inventory Report"
          printLabel="Print Physical Inventory Report"
        />}
      </div>}
    </section>
  );
}
