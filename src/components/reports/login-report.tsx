"use client";

import { useEffect, useMemo, useState } from "react";
import { LogIn, RefreshCw } from "lucide-react";
import { Panel } from "@/components/ui/panel";
import { ReportActions } from "@/components/reports/report-actions";
import type { ReportDateRangeValue } from "@/components/reports/report-date-filter";
import {
  createLoginReportDocument,
  formatSecurityTimestamp,
  loginSessionStatus,
  type LoginReportRow,
} from "@/lib/security-report-documents";

const selectClassName = "min-h-10 rounded-md border border-border bg-surface px-3 py-1.5 text-sm";
type Snapshot = { from: string; to: string; rows: LoginReportRow[] };
const EMPTY_ROWS: LoginReportRow[] = [];

export function LoginReport({ dateRange }: { dateRange: ReportDateRangeValue }) {
  const { from, to } = dateRange;
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [terminalFilter, setTerminalFilter] = useState("ALL");
  const [employeeFilter, setEmployeeFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const currentSnapshot = snapshot?.from === from && snapshot.to === to ? snapshot : null;
  const rows = currentSnapshot?.rows ?? EMPTY_ROWS;
  const visibleRows = useMemo(() => rows.filter((row) =>
    (terminalFilter === "ALL" || row.terminalId === terminalFilter)
    && (employeeFilter === "ALL" || row.userId === employeeFilter)
    && (statusFilter === "ALL" || (statusFilter === "ACTIVE" ? !row.endedAt : !!row.endedAt)),
  ), [employeeFilter, rows, statusFilter, terminalFilter]);
  const reportDocument = useMemo(
    () => createLoginReportDocument(visibleRows, { from, to }),
    [from, to, visibleRows],
  );

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    async function load() {
      setLoading(true);
      setError("");
      setSnapshot(null);
      try {
        const response = await fetch(`/api/reports/login?${new URLSearchParams({ from, to })}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const data = await response.json().catch(() => ({})) as { rows?: LoginReportRow[]; error?: string };
        if (!response.ok) throw new Error(data.error ?? "Unable to load login activity.");
        if (active) setSnapshot({ from, to, rows: Array.isArray(data.rows) ? data.rows : [] });
      } catch (reason) {
        if (active && !controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Unable to load login activity.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; controller.abort(); };
  }, [from, to]);

  const terminalOptions = useMemo(() => Array.from(new Set(rows.flatMap((row) => row.terminalId ? [row.terminalId] : []))).sort(), [rows]);
  const employeeOptions = useMemo(() => Array.from(new Map(rows.map((row) => [row.userId, row.userName])).entries()).map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name)), [rows]);
  const activeCount = visibleRows.filter((row) => !row.endedAt).length;

  return (
    <Panel className="overflow-hidden p-0">
      <div className="border-b border-border p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2">
            <LogIn size={18} className="mt-0.5 text-accent" />
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-text-tertiary">Security audit</p>
              <h2 className="text-base font-semibold text-text">Login Report</h2>
              <p className="mt-1 max-w-3xl text-sm text-text-secondary">See who signed in and out, when it happened, and which terminal or shift was attached. This report remains separate from Shift Report for after-hours and unauthorized-activity investigations.</p>
            </div>
          </div>
          <ReportActions document={reportDocument} disabled={loading || !!error} viewLabel="View Login Report" printLabel="Print Login Report" />
        </div>
        <div className="mt-4 flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-[10px] font-bold uppercase tracking-wide text-slate-500">
            Terminal
            <select aria-label="Login terminal filter" value={terminalFilter} onChange={(event) => setTerminalFilter(event.target.value)} className={selectClassName}>
              <option value="ALL">All terminals</option>
              {terminalOptions.map((terminal) => <option key={terminal} value={terminal}>{terminal}</option>)}
            </select>
          </label>
          <label className="flex min-w-56 flex-col gap-1 text-[10px] font-bold uppercase tracking-wide text-slate-500">
            User
            <select aria-label="Login user filter" value={employeeFilter} onChange={(event) => setEmployeeFilter(event.target.value)} className={selectClassName}>
              <option value="ALL">All users</option>
              {employeeOptions.map((employee) => <option key={employee.id} value={employee.id}>{employee.name}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[10px] font-bold uppercase tracking-wide text-slate-500">
            Status
            <select aria-label="Login status filter" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className={selectClassName}>
              <option value="ALL">All sessions</option>
              <option value="ACTIVE">Still signed in</option>
              <option value="ENDED">Signed out</option>
            </select>
          </label>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[{ label: "Sessions", value: visibleRows.length }, { label: "Still signed in", value: activeCount }, { label: "Users", value: new Set(visibleRows.map((row) => row.userId)).size }, { label: "Date range", value: `${from} → ${to}` }].map((metric) => <div key={metric.label} className="rounded-md bg-surface-soft px-3 py-2"><p className="text-[10px] uppercase tracking-wide text-text-tertiary">{metric.label}</p><p className="mt-1 text-lg font-semibold text-text">{metric.value}</p></div>)}
        </div>
      </div>
      <div className="overflow-x-auto p-4">
        {loading && <p className="border border-border bg-surface-soft p-4 text-sm font-semibold text-text-secondary"><RefreshCw size={15} className="mr-2 inline animate-spin" />Loading login activity…</p>}
        {error && <p role="alert" className="border border-red-200 bg-red-50 p-4 text-sm font-bold text-red-800">{error}</p>}
        {!loading && !error && <table className="w-full min-w-[900px] text-sm">
          <caption className="sr-only">Login and logout activity for the selected date range</caption>
          <thead><tr className="border-b border-border text-left text-xs uppercase tracking-wide text-text-tertiary"><th className="py-2 pr-3">User</th><th className="py-2 pr-3">Role</th><th className="py-2 pr-3">Signed in</th><th className="py-2 pr-3">Signed out</th><th className="py-2 pr-3">Terminal</th><th className="py-2 pr-3">Shift</th><th className="py-2">Status</th></tr></thead>
          <tbody>
            {visibleRows.length === 0 && <tr><td colSpan={7} className="py-8 text-center text-text-secondary">No login sessions match these filters.</td></tr>}
            {visibleRows.map((row) => { const status = loginSessionStatus(row); const active = !row.endedAt; return <tr key={row.id} className="border-b border-border align-top"><td className="py-3 pr-3 font-semibold">{row.userName}<span className="block text-xs font-normal text-text-tertiary">{row.userEmail}</span></td><td className="py-3 pr-3">{row.role}</td><td className="whitespace-nowrap py-3 pr-3">{formatSecurityTimestamp(row.signedInAt)}</td><td className="whitespace-nowrap py-3 pr-3">{row.endedAt ? formatSecurityTimestamp(row.endedAt) : "Not signed out"}</td><td className="py-3 pr-3">{row.terminalId ?? "Not selected"}</td><td className="py-3 pr-3">{row.shiftNumber == null ? "Unnumbered" : `Shift ${row.shiftNumber}`}</td><td className="py-3">{active ? <span className="inline-flex rounded-full bg-amber-100 px-2 py-1 text-[11px] font-semibold text-amber-800">{status}</span> : <span className="inline-flex rounded-full bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-700">{status}</span>}</td></tr>; })}
          </tbody>
        </table>}
      </div>
    </Panel>
  );
}
