"use client";

import { AlertTriangle, ArrowRight, Boxes, ClipboardCheck, FileText, Layers, Package, PackagePlus, ShoppingCart } from "lucide-react";
import { TvDisplayLauncher, type TvStore } from "./tv-display-launcher";
import { InlineGuidance } from "@/components/ui/inline-guidance";

type Action = { title: string; description: string; href: string; icon: typeof ShoppingCart; className: string };
type Props = { storeName: string; storeId?: string; tvStores?: TvStore[]; role: string; grantedPermissions: string[] };

export function PosHomeDashboard({ storeName, storeId, tvStores = [], role, grantedPermissions }: Props) {
  const isPlatformAdmin = role === "PLATFORM_ADMIN";
  const isOwner = role === "OWNER";
  const isAdmin = role === "OWNER" || role === "MANAGER";
  const canReceive = isAdmin || grantedPermissions.includes("RECEIVE_SHIPMENTS");
  const canManageBackstock = isAdmin || (role === "SHIFT_LEAD" && grantedPermissions.includes("MANAGE_BACKSTOCK"));
  const canViewInventoryMap = isAdmin || role === "SHIFT_LEAD";

  const posActions: Action[] = isPlatformAdmin ? [] : [
    { title: "Track Tickets", description: "Open the cashier terminal", href: "/pos", icon: ShoppingCart, className: "bg-[#087da8]" },
    { title: "Shift", description: "Clock in, audit, and reconcile", href: "/shifts", icon: ClipboardCheck, className: "bg-[#e87512]" },
    ...(canReceive ? [{ title: "Receive Stock", description: "Receive shipment inventory", href: "/inventory/receive", icon: PackagePlus, className: "bg-[#159447]" }] : []),
  ];
  const alertActions: Action[] = isAdmin ? [
    { title: "Alerts", description: "Review operational issues and stock warnings", href: "/alerts", icon: AlertTriangle, className: "bg-[#bd522d]" },
  ] : [];
  const inventoryActions: Action[] = isPlatformAdmin || role === "AUDITOR" ? [] : [
    { title: "Active Stock", description: "Review active packs and current tickets", href: "/inventory/active", icon: Layers, className: "bg-[#4567a8]" },
    ...(canManageBackstock ? [{ title: "Back Stock", description: "Review packs awaiting activation", href: "/inventory/back-stock", icon: Package, className: "bg-[#7653a6]" }] : []),
    ...(canViewInventoryMap ? [{ title: "Live Inventory Map", description: "View stock and display positions together", href: "/admin/inventory", icon: Boxes, className: "bg-[#344563]" }] : []),
  ];

  return <div className="min-h-full bg-[#f4f7fb] text-[#17233f]">
    <main data-tour="dashboard-overview" className="mx-auto w-full max-w-[1366px] px-5 py-5 sm:px-8 sm:py-7">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-4"><div><p className="text-sm font-semibold text-slate-500">{storeName}</p><h2 className="mt-1 text-2xl font-black tracking-tight sm:text-3xl">{isPlatformAdmin ? "Platform workspace" : "What would you like to do?"}</h2></div><div className="ml-auto flex items-center gap-3"><p className="hidden text-sm font-semibold text-emerald-700 sm:block">{isPlatformAdmin || isAdmin ? "Oversight access enabled" : "POS ready"}</p>{(isAdmin || isPlatformAdmin) && <a href={isPlatformAdmin ? "/platform-admin" : "/admin"} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-[#17233f] px-4 text-sm font-black text-white shadow-sm transition-colors hover:bg-[#24385f] focus-visible:outline focus-visible:outline-4 focus-visible:outline-[#087da8]">Management Workspace <ArrowRight size={16} /></a>}</div></div>
      <InlineGuidance title={isPlatformAdmin ? "Workspace guide" : "Getting started"}>
        {isPlatformAdmin
          ? "Choose a workspace tool below to manage LottoOps platform services. Store operations are available to authorized store staff."
          : role === "EMPLOYEE"
            ? "Choose your terminal and shift, complete the Opening Audit before tracking tickets, and sign out when your work is finished."
            : "Choose an operation below. Complete the Opening Audit before tracking tickets; use Receive Stock to record shipment details, scan packs, review them, and confirm the destination."}
      </InlineGuidance>
      {(posActions.length > 0 || isAdmin) && <ActionSection
        title="POS operations"
        actions={posActions}
        extraCard={isAdmin ? <TvDisplayLauncher
          stores={isOwner ? tvStores : storeId ? [{ id: storeId, name: storeName }] : []}
          currentStoreId={storeId}
          className="flex h-full min-h-[175px] flex-col justify-between border-2 border-accent/40 bg-surface p-5 lg:col-start-4"
        /> : undefined}
      />}
      {inventoryActions.length > 0 && <div className="mt-6"><ActionSection title="Inventory" actions={inventoryActions} /></div>}
      {alertActions.length > 0 && <div className="mt-6"><ActionSection title="Operations Alerts" actions={alertActions} /></div>}
      {role === "AUDITOR" && <div className="mt-5 flex items-center gap-2 border border-amber-200 bg-amber-50 p-4 text-sm font-semibold text-amber-900"><FileText size={18} /> Read-only audit access. Operational POS actions are hidden.</div>}
    </main>
  </div>;
}

function ActionSection({ title, actions, extraCard }: { title: string; actions: Action[]; extraCard?: React.ReactNode }) { return <section aria-label={title}><div className="mb-3 flex items-center gap-3"><h3 className="text-sm font-black uppercase tracking-[0.16em] text-slate-500">{title}</h3><span className="h-px flex-1 bg-slate-200" /></div><div className={`grid grid-cols-2 gap-4 ${extraCard ? "lg:grid-cols-4" : "lg:grid-cols-3"} lg:gap-5`}>{actions.map(({ title: actionTitle, description, href, icon: Icon, className }) => <a key={href} href={href} className={`group flex min-h-[150px] flex-col justify-between rounded-xl border-2 border-white p-5 text-white shadow-[0_5px_0_rgba(23,35,63,0.12)] transition-transform hover:-translate-y-1 focus-visible:outline focus-visible:outline-4 focus-visible:outline-[#17233f] active:scale-[0.98] sm:min-h-[175px] sm:p-6 ${className}`}><div className="flex items-start justify-between"><span className="flex h-14 w-14 items-center justify-center rounded-xl bg-white/20 sm:h-16 sm:w-16"><Icon size={34} strokeWidth={2.2} /></span><ArrowRight className="text-white/70 transition-transform group-hover:translate-x-1" size={25} /></div><div><h4 className="text-xl font-black tracking-tight sm:text-2xl">{actionTitle}</h4><p className="mt-1 text-sm font-medium text-white/85">{description}</p></div></a>)}{extraCard}</div></section>; }
