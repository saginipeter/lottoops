"use client";

import { useEffect, useMemo, useState } from "react";
import { BarChart3, Bookmark, ChevronDown, FileBarChart2, History, LogIn, Package, RefreshCw, ScanLine, Search, ShieldAlert, Store, TicketCheck, Upload, Users } from "lucide-react";
import { FinancialReports } from "@/components/reports/financial-reports";
import { ActivityReport } from "@/components/reports/activity-report";
import { InventoryStatusReport } from "@/components/reports/inventory-status-report";
import { BackStockSummaryReport } from "@/components/reports/back-stock-summary-report";
import { InventoryAgingReport } from "@/components/reports/inventory-aging-report";
import { DiscrepancyReport } from "@/components/reports/discrepancy-report";
import { CorrectionReport } from "@/components/reports/correction-report";
import { LifecycleAnalyticsReport } from "@/components/reports/lifecycle-analytics-report";
import { ExceptionTrendsReport } from "@/components/reports/exception-trends-report";
import { AiDiscrepancyAnalysis } from "@/components/reports/ai-discrepancy-analysis";
import { WhatsAppSummaryCard } from "@/components/reports/whatsapp-summary-card";
import { TicketReportsPanel } from "@/components/reports/ticket-reports-panel";
import { TicketReturnRequestsPanel } from "@/components/reports/ticket-return-requests-panel";
import { ShipmentOverrideNotifications } from "@/components/reports/shipment-override-notifications";
import { ReceivingShipmentsReport } from "@/components/reports/receiving-shipments-report";
import { StateReportsUploader } from "@/components/owner/state-reports-uploader";
import { ReportDateFilter, type ReportDateRangeValue } from "@/components/reports/report-date-filter";
import { TicketStatusLookupReport } from "@/components/reports/ticket-status-lookup-report";
import { PhysicalInventoryAuditReport } from "@/components/reports/physical-inventory-audit-report";
import { TicketScanTimeReport } from "@/components/reports/ticket-scan-time-report";
import { LoginReport } from "@/components/reports/login-report";

type Role = "OWNER" | "MANAGER" | "EMPLOYEE" | "SHIFT_LEAD" | "PLATFORM_ADMIN" | "AUDITOR";
type ReportKey = "shift-sales" | "ticket-scan-times" | "login-report" | "activity" | "inventory" | "back-stock-summary" | "physical-inventory" | "inventory-aging" | "discrepancies" | "corrections" | "lifecycle" | "exceptions" | "ai-review" | "whatsapp" | "ticket-reports" | "ticket-status" | "returns" | "shipment-overrides" | "receiving-shipments" | "state-uploads";

interface ReportOption {
  key: ReportKey;
  label: string;
  description: string;
  group: string;
  icon: typeof BarChart3;
  minimumRole?: "MANAGER" | "OWNER";
}

const roleRank: Record<Role, number> = { EMPLOYEE: 1, AUDITOR: 2, SHIFT_LEAD: 2, MANAGER: 3, OWNER: 4, PLATFORM_ADMIN: 5 };

const reportOptions: ReportOption[] = [
  { key: "shift-sales", label: "Shift Ticket Tracking Report", description: "Tickets tracked, ticket value, register scratch-off sales, and printable shift audit records.", group: "Ticket Tracking & Operations", icon: TicketCheck },
  { key: "ticket-scan-times", label: "Ticket Scan Time Report", description: "Review the exact stored time for each successfully tracked ticket, with employee, terminal, shift, display, pack, and barcode context.", group: "Ticket Tracking & Operations", icon: ScanLine, minimumRole: "MANAGER" },
  { key: "ticket-status", label: "Ticket Status Lookup", description: "Search a complete ticket barcode and view its current store-scoped status.", group: "Ticket Tracking & Operations", icon: Search },
  { key: "activity", label: "Activity Report", description: "Understand who changed what, when, and from which store.", group: "Ticket Tracking & Operations", icon: History },
  { key: "inventory", label: "Inventory Status", description: "Current stock, active displays, and pack-level inventory posture.", group: "Inventory", icon: Package },
  { key: "back-stock-summary", label: "Back Stock Summary", description: "Total back-stock pack count, 100% retail value, and 95% cost payout.", group: "Inventory", icon: Package },
  { key: "physical-inventory", label: "Physical Inventory Audit", description: "Preview or print live opening and closing physical ticket counts for an open shift.", group: "Inventory", icon: Package, minimumRole: "MANAGER" },
  { key: "inventory-aging", label: "Inventory Aging", description: "Identify stock that has remained in inventory too long.", group: "Inventory", icon: Store },
  { key: "discrepancies", label: "Discrepancies", description: "Review unresolved stock and sequence discrepancies.", group: "Controls", icon: ShieldAlert },
  { key: "corrections", label: "Manager Corrections", description: "Review protected overrides and manager-authorized corrections.", group: "Controls", icon: RefreshCw, minimumRole: "MANAGER" },
  { key: "lifecycle", label: "Pack Lifecycle", description: "Track pack receiving, activation, ticket activity, and completion.", group: "Analytics", icon: BarChart3 },
  { key: "exceptions", label: "Exception Trends", description: "See recurring operational exceptions over time.", group: "Analytics", icon: BarChart3 },
  { key: "ai-review", label: "AI Discrepancy Review", description: "Generate a manager review of unusual discrepancies.", group: "Management", icon: ShieldAlert, minimumRole: "MANAGER" },
  { key: "whatsapp", label: "Daily Summary", description: "Send the current operational summary to the configured channel.", group: "Management", icon: Users, minimumRole: "MANAGER" },
  { key: "ticket-reports", label: "Employee Ticket Reports", description: "Review tickets reported by employees for manager action.", group: "Management", icon: FileBarChart2, minimumRole: "MANAGER" },
  { key: "returns", label: "Ticket Return Requests", description: "Review returned tickets and resolve return requests.", group: "Management", icon: RefreshCw, minimumRole: "MANAGER" },
  { key: "shipment-overrides", label: "Shipment Overrides", description: "Review receiving overrides and exception notifications.", group: "Management", icon: Package, minimumRole: "MANAGER" },
  { key: "receiving-shipments", label: "Receiving Shipments", description: "Search historical shipment records, receiver names, and pack counts.", group: "Inventory", icon: Package, minimumRole: "MANAGER" },
  { key: "state-uploads", label: "State Report Uploads", description: "Upload required state reports and supporting evidence.", group: "Management", icon: Upload, minimumRole: "MANAGER" },
  { key: "login-report", label: "Login Report", description: "Security audit of who signed in and out, when, and on which terminal or shift, independently of Shift Report.", group: "Security & Audit", icon: LogIn, minimumRole: "MANAGER" },
];

function canSee(option: ReportOption, role: Role) {
  return !option.minimumRole || roleRank[role] >= roleRank[option.minimumRole];
}

export function ReportsWorkspace({
  role,
  canRestoreActivePacks,
  canRestoreBackstockPacks,
}: {
  role: Role;
  canRestoreActivePacks: boolean;
  canRestoreBackstockPacks: boolean;
}) {
  const available = useMemo(() => reportOptions.filter((option) => canSee(option, role)), [role]);
  const [selected, setSelected] = useState<ReportKey>("shift-sales");
  const [favorites, setFavorites] = useState<ReportKey[]>([]);
  const [dateRange, setDateRange] = useState<ReportDateRangeValue>(() => {
    const to = new Date();
    const from = new Date(to);
    from.setDate(from.getDate() - 30);
    return { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) };
  });
  const [inventoryDateRange, setInventoryDateRange] = useState<ReportDateRangeValue>({ from: "", to: "" });

  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem("lottoops-report-favorites") ?? "[]") as ReportKey[];
      setFavorites(saved.filter((key) => available.some((option) => option.key === key)));
    } catch {
      setFavorites([]);
    }
  }, [available]);

  useEffect(() => {
    if (!available.some((option) => option.key === selected)) setSelected(available[0]?.key ?? "shift-sales");
  }, [available, selected]);

  const current = available.find((option) => option.key === selected) ?? available[0];
  if (!current) return null;
  const Icon = current.icon;

  function toggleFavorite() {
    const next = favorites.includes(current.key) ? favorites.filter((key) => key !== current.key) : [...favorites, current.key];
    setFavorites(next);
    window.localStorage.setItem("lottoops-report-favorites", JSON.stringify(next));
  }

  function renderReport() {
    switch (current.key) {
      case "shift-sales": return <FinancialReports dateRange={dateRange} />;
      case "ticket-scan-times": return <TicketScanTimeReport dateRange={dateRange} />;
      case "login-report": return <LoginReport dateRange={dateRange} />;
      case "ticket-status": return <TicketStatusLookupReport />;
      case "activity": return <ActivityReport dateRange={dateRange} />;
      case "inventory": return <InventoryStatusReport dateRange={inventoryDateRange} canRestoreActivePacks={canRestoreActivePacks} canRestoreBackstockPacks={canRestoreBackstockPacks} />;
      case "back-stock-summary": return <BackStockSummaryReport />;
      case "physical-inventory": return <PhysicalInventoryAuditReport />;
      case "inventory-aging": return <InventoryAgingReport dateRange={dateRange} />;
      case "discrepancies": return <DiscrepancyReport dateRange={dateRange} />;
      case "corrections": return <CorrectionReport dateRange={dateRange} />;
      case "lifecycle": return <LifecycleAnalyticsReport dateRange={dateRange} />;
      case "exceptions": return <ExceptionTrendsReport dateRange={dateRange} />;
      case "ai-review": return <AiDiscrepancyAnalysis dateRange={dateRange} />;
      case "whatsapp": return <WhatsAppSummaryCard dateRange={dateRange} />;
      case "ticket-reports": return <TicketReportsPanel title="Employee Ticket Reports" dateRange={dateRange} />;
      case "returns": return <TicketReturnRequestsPanel title="Ticket Return Requests" dateRange={dateRange} />;
      case "shipment-overrides": return <ShipmentOverrideNotifications dateRange={dateRange} />;
      case "receiving-shipments": return <ReceivingShipmentsReport dateRange={dateRange} />;
      case "state-uploads": return <StateReportsUploader />;
    }
  }

  const groups = Array.from(new Set(available.map((option) => option.group)));
  return (
    <div className="space-y-4">
      <section data-tour="reports-display-order" className="border border-[#cbd5e1] bg-white p-4 shadow-[0_5px_0_rgba(23,35,63,0.06)] sm:p-5" aria-label="Report selector">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end">
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-[#087da8]">Report workspace</p>
            <h2 className="mt-1 text-xl font-black text-[#17233f]">Select a report to generate</h2>
            <p className="operator-guidance-hint mt-2">Use the focused report&apos;s filters and exports.</p>
            <p className="mt-1 text-sm text-slate-500">Where available, View Report and Print Report generate data-only documents.</p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <label className="sr-only" htmlFor="report-selector">Choose report</label>
            <div className="relative min-w-0 sm:min-w-[280px]">
              <select id="report-selector" value={current.key} onChange={(event) => setSelected(event.target.value as ReportKey)} className="min-h-12 w-full appearance-none border-2 border-[#17233f] bg-white px-3 pr-10 text-sm font-bold text-[#17233f] outline-none focus:border-[#087da8] focus:ring-4 focus:ring-[#087da8]/15">
                {groups.map((group) => <optgroup key={group} label={group}>{available.filter((option) => option.group === group).map((option) => <option key={option.key} value={option.key}>{option.label}</option>)}</optgroup>)}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[#17233f]" size={17} />
            </div>
            <button type="button" onClick={toggleFavorite} className={`inline-flex min-h-12 items-center justify-center gap-2 border-2 px-4 text-xs font-black ${favorites.includes(current.key) ? "border-[#087da8] bg-[#e0f6fc] text-[#087da8]" : "border-slate-200 bg-white text-slate-600 hover:border-[#087da8]"}`} aria-label={favorites.includes(current.key) ? "Remove report from favorites" : "Add report to favorites"}>
              <Bookmark size={16} fill={favorites.includes(current.key) ? "currentColor" : "none"} /> {favorites.includes(current.key) ? "Pinned" : "Pin report"}
            </button>
          </div>
        </div>
        {favorites.length > 0 && <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3"><span className="text-[10px] font-black uppercase tracking-[0.16em] text-slate-400">Quick access</span>{favorites.map((key) => { const option = available.find((item) => item.key === key); return option ? <button key={key} type="button" onClick={() => setSelected(key)} className={`border px-3 py-2 text-xs font-bold ${selected === key ? "border-[#087da8] bg-[#e0f6fc] text-[#087da8]" : "border-slate-200 text-slate-600 hover:border-[#087da8]"}`}>{option.label}</button> : null; })}</div>}
      </section>
      {current.key === "inventory"
        ? <ReportDateFilter value={inventoryDateRange} onChange={setInventoryDateRange} />
        : current.key !== "back-stock-summary" && current.key !== "physical-inventory" && <ReportDateFilter value={dateRange} onChange={setDateRange} />}
      <section aria-labelledby="selected-report-title">
        <div className="mb-3 flex flex-wrap items-start justify-between gap-3 border-l-4 border-[#087da8] bg-[#17233f] px-4 py-3 text-white sm:items-center">
          <div className="flex min-w-0 items-center gap-3"><span className="flex h-9 w-9 shrink-0 items-center justify-center bg-[#087da8] text-white"><Icon size={18} /></span><div><p className="text-[10px] font-black uppercase tracking-[0.16em] text-[#8be2ff]">{current.group}</p><h2 id="selected-report-title" className="truncate text-lg font-black">{current.label}</h2></div></div>
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <p className="hidden max-w-md text-right text-xs text-white/65 lg:block">{current.description}</p>
          </div>
        </div>
        <div>{renderReport()}</div>
      </section>
    </div>
  );
}
