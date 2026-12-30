"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, ArrowUpRight, ChevronDown, Clock3, Loader2, RefreshCw, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import { alertCategories, filterAndSortAlerts, getAlertResolutionGuidance, type AlertCategory, type AlertSort } from "./alert-categories";
import { formatReportTimestamp } from "@/lib/report-timestamp";
import { getOperationalAlertDisplayLabel } from "@/lib/alert-display-number";

interface OperationalAlert { id: string; alertKey: string; type: string; severity: string; title: string; detail: string; createdAt: string; entityId: string; packNumber?: string | null; gameNumber?: string | null; displayNumber?: string | null; shiftNumber?: number | null; }

const severityStyle: Record<string, string> = { URGENT: "border-red-300 bg-red-50 text-red-800", HIGH: "border-orange-300 bg-orange-50 text-orange-800", MEDIUM: "border-amber-300 bg-amber-50 text-amber-800" };

export function OperationalAlertsPanel({ category: selectedCategory, onCategoryChange }: { category?: AlertCategory; onCategoryChange?: (category: AlertCategory) => void } = {}) {
  const [alerts, setAlerts] = useState<OperationalAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState(true);
  const [clearingId, setClearingId] = useState<string | null>(null);
  const [localCategory, setCategory] = useState<AlertCategory>("ALL");
  const [sort, setSort] = useState<AlertSort>("SEVERITY");
  const category = selectedCategory ?? localCategory;

  const load = useCallback(async (background = false) => {
    if (!background) setLoading(true);
    if (!background) setError("");
    try {
      const response = await fetch("/api/alerts/operational", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to load operational alerts.");
      setAlerts(data.alerts ?? []);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to load operational alerts."); }
    finally { if (!background) setLoading(false); }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => { void load(true); }, 15_000);
    return () => window.clearInterval(timer);
  }, [load]);

  async function clearAlert(alert: OperationalAlert) {
    setClearingId(alert.id); setError("");
    try {
      const response = await fetch("/api/alerts/operational/clear", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ alertKey: alert.alertKey, type: alert.type }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || "Unable to clear this alert.");
      setAlerts((current) => current.filter((item) => item.alertKey !== alert.alertKey));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to clear this alert.");
    } finally {
      setClearingId(null);
    }
  }

  const filteredAlerts = filterAndSortAlerts(alerts, category, sort);

  return <Panel className="overflow-hidden p-0">
    <div className="flex flex-wrap items-start justify-between gap-3 p-4 sm:p-5">
      <button type="button" onClick={() => setExpanded((value) => !value)} className="flex min-w-0 items-start gap-2 text-left">
        <AlertTriangle size={18} className="mt-0.5 shrink-0 text-orange-600" />
        <span><span className="block text-base font-semibold text-text">Operational Alerts</span><span className="mt-1 block text-sm text-text-secondary">Automatic checks for low tickets, audits, receiving, and terminal health.</span></span>
        <ChevronDown size={16} className={`mt-1 shrink-0 transition-transform ${expanded ? "rotate-180" : ""}`} />
      </button>
      <div className="flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor="operational-alert-category">Filter alert category</label>
        <select id="operational-alert-category" value={category} onChange={(event) => { const value = event.target.value as AlertCategory; setCategory(value); onCategoryChange?.(value); }} className="min-h-9 border border-border bg-surface px-2 text-xs font-semibold text-text">
          {alertCategories.filter((option) => option.id !== "RETURN").map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
        </select>
        <label className="sr-only" htmlFor="operational-alert-sort">Sort operational alerts</label>
        <select id="operational-alert-sort" value={sort} onChange={(event) => setSort(event.target.value as AlertSort)} className="min-h-9 border border-border bg-surface px-2 text-xs font-semibold text-text">
          <option value="SEVERITY">Severity first</option>
          <option value="NEWEST">Newest first</option>
          <option value="OLDEST">Oldest first</option>
        </select>
        <Button size="sm" variant="outline" onClick={() => { void load(); }} disabled={loading}><RefreshCw size={13} className={loading ? "animate-spin" : ""} />Refresh</Button>
      </div>
    </div>
    {expanded && <div className="border-t border-border px-4 pb-4 sm:px-5">
      {error && <p className="mt-3 text-sm text-red-700">{error}</p>}
      {loading ? <div className="mt-4 flex items-center gap-2 text-sm text-text-secondary"><Loader2 size={15} className="animate-spin" />Checking store conditions...</div>
        : category === "SECURITY" && filteredAlerts.length === 0 ? <p className="mt-4 text-sm text-text-secondary">No security warnings have been reported.</p>
          : alerts.length === 0 ? <p className="mt-4 text-sm text-emerald-700">No operational alerts detected.</p>
          : filteredAlerts.length === 0 ? <p className="mt-4 text-sm text-text-secondary">No alerts in this category.</p>
            : <div className="mt-4 space-y-2">{filteredAlerts.map((alert) => {
              const guidance = getAlertResolutionGuidance(alert.type);
              const displayLabel = getOperationalAlertDisplayLabel(alert);
              const identityLabels = [
                alert.packNumber ? `Pack #${alert.packNumber}` : displayLabel ? "Pack # not recorded" : null,
                alert.gameNumber ? `Game #${alert.gameNumber}` : null,
                displayLabel,
              ].filter((label): label is string => Boolean(label));
              return <div key={alert.id} className={`rounded-md border px-3 py-3 ${severityStyle[alert.severity] ?? "border-border bg-surface-soft text-text"}`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-1 items-start gap-2"><Clock3 size={15} className="mt-0.5 shrink-0" /><div className="min-w-0">
                    <p className="text-sm font-semibold">{alert.title} <span className="ml-1 text-[10px] uppercase">{alert.severity}</span></p>
                    <p className="mt-1 text-[11px] font-medium opacity-80">Reported {formatReportTimestamp(alert.createdAt)}{alert.type === "TICKET_RETURN_REVIEW" && alert.shiftNumber != null ? ` · Shift ${alert.shiftNumber}` : ""}</p>
                    {identityLabels.length > 0 && <p className="mt-1 text-xs font-bold">{identityLabels.join(" · ")}</p>}
                    <p className="mt-1 break-words text-xs">{alert.detail}</p>
                  </div></div>
                  <Button size="sm" variant="outline" onClick={() => { void clearAlert(alert); }} disabled={clearingId === alert.id} className="shrink-0 bg-white"><Check size={13} />{clearingId === alert.id ? "Clearing…" : "Review & Clear Alert"}</Button>
                </div>
                <details className="mt-3 border-t border-current/15 pt-2">
                  <summary className="min-h-9 cursor-pointer select-none text-xs font-bold underline decoration-dotted underline-offset-4">What to do next</summary>
                  <div className="operator-guidance mt-2 rounded p-3 text-sm">
                    <ol className="operator-guidance-list list-decimal space-y-1 pl-4">{guidance.steps.map((step) => <li key={step}>{step}</li>)}</ol>
                    {guidance.href && guidance.linkLabel && <a href={guidance.href} className="mt-3 inline-flex min-h-9 items-center gap-1 font-bold underline underline-offset-2">{guidance.linkLabel}<ArrowUpRight size={13} /></a>}
                    <p className="operator-guidance-hint mt-2">After checking the source record, use <strong>Review &amp; Clear Alert</strong> to remove this alert from the active list. Clearing it does not change inventory or audit records.</p>
                  </div>
                </details>
              </div>;
            })}</div>}
    </div>}
  </Panel>;
}
