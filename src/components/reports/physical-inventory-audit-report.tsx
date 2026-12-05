"use client";

import { useEffect, useState } from "react";
import { ClipboardCheck, RefreshCw } from "lucide-react";
import { ReportActions } from "@/components/reports/report-actions";
import { loadMidShiftAuditSnapshotDocument } from "@/lib/mid-shift-audit-report";

interface OpenAuditOption {
  auditId: string;
  auditStatus: string;
  shiftNumber: number | null;
  terminalId: string | null;
  openedAt: string;
  openedBy: string;
}

export function PhysicalInventoryAuditReport() {
  const [audits, setAudits] = useState<OpenAuditOption[]>([]);
  const [selectedAuditId, setSelectedAuditId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    async function loadOpenAudits() {
      setLoading(true);
      setError("");
      try {
        const response = await fetch("/api/reports/physical-inventory-audits", {
          cache: "no-store",
          signal: controller.signal,
        });
        const data = await response.json().catch(() => ({})) as { audits?: OpenAuditOption[]; error?: string };
        if (!response.ok) throw new Error(data.error ?? "Unable to load open physical audits.");
        const nextAudits = Array.isArray(data.audits) ? data.audits : [];
        setAudits(nextAudits);
        setSelectedAuditId((current) => nextAudits.some((audit) => audit.auditId === current)
          ? current
          : nextAudits[0]?.auditId ?? "");
      } catch (reason) {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : "Unable to load open physical audits.");
        setAudits([]);
        setSelectedAuditId("");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void loadOpenAudits();
    return () => controller.abort();
  }, []);

  const selectedAudit = audits.find((audit) => audit.auditId === selectedAuditId);
  const dateFormatter = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" });

  return (
    <section className="space-y-4" aria-label="Physical Inventory Audit report">
      <div className="border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h3 className="flex items-center gap-2 text-lg font-black text-[#17233f]"><ClipboardCheck size={20} className="text-[#087da8]" />Physical Inventory Audit</h3>
            <p className="mt-1 max-w-2xl text-sm text-slate-600">Choose an open shift to preview or print its current physical inventory count. Scans, expected ticket positions, and any closing variance are refreshed when you generate the report.</p>
          </div>
          {audits.length > 0 && <label className="block min-w-0 sm:w-80">
            <span className="mb-1 block text-xs font-bold text-slate-700">Open shift</span>
            <select value={selectedAuditId} onChange={(event) => setSelectedAuditId(event.target.value)} disabled={loading} className="min-h-12 w-full border-2 border-[#17233f] bg-white px-3 text-sm font-bold text-[#17233f] outline-none focus:border-[#087da8] focus:ring-4 focus:ring-[#087da8]/15">
              {audits.map((audit) => <option key={audit.auditId} value={audit.auditId}>{audit.shiftNumber == null ? "Unnumbered shift" : `Shift ${audit.shiftNumber}`} · {audit.terminalId ?? "No terminal"} · {audit.auditStatus === "COMPLETED" ? "Closing audit complete" : "Audit open"}</option>)}
            </select>
          </label>}
        </div>
        {selectedAudit && <p className="mt-3 text-xs text-slate-500">Opened {dateFormatter.format(new Date(selectedAudit.openedAt))} by {selectedAudit.openedBy} · This report is a live snapshot, not the finalized shift report.</p>}
      </div>

      {loading && <p className="border border-slate-200 bg-white p-4 text-sm font-semibold text-slate-600"><RefreshCw size={15} className="mr-2 inline animate-spin" />Loading open shifts…</p>}
      {error && <p role="alert" className="border border-red-200 bg-red-50 p-4 text-sm font-bold text-red-800">{error}</p>}
      {!loading && !error && audits.length === 0 && <p className="border border-slate-200 bg-white p-4 text-sm text-slate-600">There are no open shifts with a physical inventory audit in this store. A finalized physical audit is available in the Shift Ticket Tracking Report after the shift closes.</p>}
      {!loading && selectedAudit && <div className="border border-slate-200 bg-white p-4">
        <ReportActions
          key={selectedAudit.auditId}
          loadDocument={() => loadMidShiftAuditSnapshotDocument(selectedAudit.auditId)}
          refreshOnNewAction
          viewLabel="Preview Physical Inventory Report"
          printLabel="Print Physical Inventory Report"
        />
      </div>}
    </section>
  );
}
