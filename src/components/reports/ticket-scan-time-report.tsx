"use client";

import { useEffect, useMemo, useState } from "react";
import { RefreshCw, ScanLine } from "lucide-react";
import { Panel } from "@/components/ui/panel";
import { ReportActions } from "@/components/reports/report-actions";
import type { ReportDateRangeValue } from "@/components/reports/report-date-filter";
import {
  createTicketScanTimeReportDocument,
  formatSecurityTimestamp,
  type TicketScanReportRow,
} from "@/lib/security-report-documents";

const selectClassName = "min-h-10 rounded-md border border-border bg-surface px-3 py-1.5 text-sm";

type Snapshot = { from: string; to: string; rows: TicketScanReportRow[] };
const EMPTY_ROWS: TicketScanReportRow[] = [];

export function TicketScanTimeReport({ dateRange }: { dateRange: ReportDateRangeValue }) {
  const { from, to } = dateRange;
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [terminalFilter, setTerminalFilter] = useState("ALL");
  const [shiftFilter, setShiftFilter] = useState("ALL");
  const [employeeFilter, setEmployeeFilter] = useState("ALL");
  const currentSnapshot = snapshot?.from === from && snapshot.to === to ? snapshot : null;
  const rows = currentSnapshot?.rows ?? EMPTY_ROWS;
  const visibleRows = useMemo(() => rows.filter((row) =>
    (terminalFilter === "ALL" || row.terminalId === terminalFilter)
    && (shiftFilter === "ALL" || String(row.shiftNumber ?? "unnumbered") === shiftFilter)
    && (employeeFilter === "ALL" || row.employeeId === employeeFilter),
  ), [employeeFilter, rows, shiftFilter, terminalFilter]);
  const reportDocument = useMemo(
    () => createTicketScanTimeReportDocument(visibleRows, { from, to }),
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
        const response = await fetch(`/api/reports/ticket-scan-times?${new URLSearchParams({ from, to })}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const data = await response.json().catch(() => ({})) as { rows?: TicketScanReportRow[]; error?: string };
        if (!response.ok) throw new Error(data.error ?? "Unable to load ticket scan times.");
        if (active) setSnapshot({ from, to, rows: Array.isArray(data.rows) ? data.rows : [] });
      } catch (reason) {
        if (active && !controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Unable to load ticket scan times.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; controller.abort(); };
  }, [from, to]);

  const terminalOptions = useMemo(() => Array.from(new Set(rows.flatMap((row) => row.terminalId ? [row.terminalId] : []))).sort(), [rows]);
  const employeeOptions = useMemo(() => Array.from(new Map(rows.filter((row) => row.employeeId).map((row) => [row.employeeId, { id: row.employeeId!, name: row.employeeName ?? row.employeeEmail ?? row.employeeId! }])).values()).sort((a, b) => a.name.localeCompare(b.name)), [rows]);
  const trackedByEmployee = useMemo(() => new Set(visibleRows.map((row) => row.employeeId).filter(Boolean)).size, [visibleRows]);

  return (
    <Panel className="overflow-hidden p-0">
      <div className="border-b border-border p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2">
            <ScanLine size={18} className="mt-0.5 text-accent" />
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-text-tertiary">Security and operations</p>
              <h2 className="text-base font-semibold text-text">Ticket Scan Time Report</h2>
              <p className="mt-1 max-w-3xl text-sm text-text-secondary">Review the exact time every successfully tracked ticket was scanned, including the employee, terminal, shift, display, pack, and ticket barcode.</p>
            </div>
          </div>
          <ReportActions document={reportDocument} disabled={loading || !!error} viewLabel="View Scan Report" printLabel="Print Scan Report" />
        </div>
        <div className="mt-4 flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-[10px] font-bold uppercase tracking-wide text-slate-500">
            Terminal
            <select aria-label="Ticket scan terminal filter" value={terminalFilter} onChange={(event) => setTerminalFilter(event.target.value)} className={selectClassName}>
              <option value="ALL">All terminals</option>
              {terminalOptions.map((terminal) => <option key={terminal} value={terminal}>{terminal}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[10px] font-bold uppercase tracking-wide text-slate-500">
            Shift
            <select aria-label="Ticket scan shift filter" value={shiftFilter} onChange={(event) => setShiftFilter(event.target.value)} className={selectClassName}>
              <option value="ALL">All shifts</option>
              <option value="1">Shift 1</option>
              <option value="2">Shift 2</option>
              <option value="unnumbered">Unnumbered</option>
            </select>
          </label>
          <label className="flex min-w-56 flex-col gap-1 text-[10px] font-bold uppercase tracking-wide text-slate-500">
            Employee
            <select aria-label="Ticket scan employee filter" value={employeeFilter} onChange={(event) => setEmployeeFilter(event.target.value)} className={selectClassName}>
              <option value="ALL">All employees</option>
              {employeeOptions.map((employee) => <option key={employee.id} value={employee.id}>{employee.name}</option>)}
            </select>
          </label>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {["Scans", visibleRows.length, "Employees", trackedByEmployee, "Terminals", new Set(visibleRows.map((row) => row.terminalId).filter(Boolean)).size, "Date range", `${from} → ${to}`].reduce<Array<[string, string | number]>>((items, value, index, values) => index % 2 === 0 ? [...items, [String(value), values[index + 1] as string | number]] : items, []).map(([label, value]) => (
            <div key={label} className="rounded-md bg-surface-soft px-3 py-2"><p className="text-[10px] uppercase tracking-wide text-text-tertiary">{label}</p><p className="mt-1 text-lg font-semibold text-text">{value}</p></div>
          ))}
        </div>
      </div>
      <div className="overflow-x-auto p-4">
        {loading && <p className="border border-border bg-surface-soft p-4 text-sm font-semibold text-text-secondary"><RefreshCw size={15} className="mr-2 inline animate-spin" />Loading scan timestamps…</p>}
        {error && <p role="alert" className="border border-red-200 bg-red-50 p-4 text-sm font-bold text-red-800">{error}</p>}
        {!loading && !error && <table className="w-full min-w-[1080px] text-sm">
          <caption className="sr-only">Exact ticket scan times for the selected date range</caption>
          <thead><tr className="border-b border-border text-left text-xs uppercase tracking-wide text-text-tertiary"><th className="py-2 pr-3">Exact scan time</th><th className="py-2 pr-3">Ticket barcode</th><th className="py-2 pr-3">Game</th><th className="py-2 pr-3">Pack</th><th className="py-2 pr-3">Display</th><th className="py-2 pr-3">Employee</th><th className="py-2 pr-3">Terminal</th><th className="py-2 pr-3">Shift</th><th className="py-2">Result</th></tr></thead>
          <tbody>
            {visibleRows.length === 0 && <tr><td colSpan={9} className="py-8 text-center text-text-secondary">No ticket scan events match these filters.</td></tr>}
            {visibleRows.map((row) => <tr key={row.id} className="border-b border-border align-top"><td className="whitespace-nowrap py-3 pr-3 font-semibold">{formatSecurityTimestamp(row.scannedAt)}</td><td className="py-3 pr-3 font-mono text-xs">{row.ticketBarcode}</td><td className="py-3 pr-3">{row.gameName}<span className="block text-xs text-text-tertiary">Game #{row.gameNumber}</span></td><td className="py-3 pr-3">{row.packNumber ?? "Not recorded"}<span className="block text-xs text-text-tertiary">{row.packSerialNumber}</span></td><td className="py-3 pr-3">{row.displayNumber ?? "Not recorded"}</td><td className="py-3 pr-3">{row.employeeName ?? "Not recorded"}<span className="block text-xs text-text-tertiary">{row.employeeEmail ?? ""}</span></td><td className="py-3 pr-3">{row.terminalId ?? "Not recorded"}</td><td className="py-3 pr-3">{row.shiftNumber == null ? "Unnumbered" : `Shift ${row.shiftNumber}`}</td><td className="py-3"><span className="inline-flex rounded-full bg-emerald-100 px-2 py-1 text-[11px] font-semibold text-emerald-700">Tracked</span></td></tr>)}
          </tbody>
        </table>}
      </div>
    </Panel>
  );
}
