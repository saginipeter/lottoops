import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Circle,
  ClipboardCheck,
  ListChecks,
  ShoppingCart,
  ShieldCheck,
} from "lucide-react";
import { redirect } from "next/navigation";
import { StatusBar } from "@/components/ui/status-bar";
import { getSession } from "@/lib/get-session";
import { LogoutButton } from "@/components/auth/logout-button";
import { prisma } from "@/lib/prisma";
import { EmployeeDeviceSetup } from "@/components/pwa/employee-device-setup";
import { getEligibleTicketTrackingShift } from "@/lib/ticket-tracking-eligibility";

type TaskState = "complete" | "ready" | "locked";

interface EmployeeTask {
  label: string;
  description: string;
  href: string;
  state: TaskState;
  action: string;
}

interface EmployeePageProps {
  searchParams?: Promise<{ terminal?: string }>;
}

export default async function EmployeePage({ searchParams }: EmployeePageProps) {
  const session = await getSession();
  if (!session) redirect("/login?from=/employee");
  if (session.role !== "EMPLOYEE") redirect("/");

  const resolvedSearchParams = (await searchParams) ?? {};
  const terminalId =
    typeof resolvedSearchParams.terminal === "string" && /^T[1-4]$/i.test(resolvedSearchParams.terminal)
      ? resolvedSearchParams.terminal.toUpperCase()
      : "T1";
  let openShift: { id: string; shiftNumber: number | null } | null = null;
  let audit: {
    status: string;
    lines: Array<{ beginningPhysicalTicket: number | null; endingPhysicalTicket: number | null }>;
  } | null = null;
  let activeDisplayPackCount: number | null = null;

  if (prisma) {
    try {
      openShift = session.shiftId
        ? await prisma.shift.findFirst({
            where: { id: session.shiftId, storeId: session.storeId, status: "OPEN", shiftNumber: session.shiftNumber },
            select: { id: true, shiftNumber: true },
          })
        : null;
    } catch {
      openShift = null;
    }

    if (openShift) {
      try {
        const [loadedAudit, activeCount] = await Promise.all([
          prisma.inventoryAudit.findUnique({
            where: { shiftId: openShift.id },
            select: {
              status: true,
              lines: {
                where: { pack: { status: "ACTIVE", slot: { isNot: null } } },
                select: { beginningPhysicalTicket: true, endingPhysicalTicket: true },
              },
            },
          }),
          prisma.pack.count({ where: { storeId: session.storeId, status: "ACTIVE", slot: { isNot: null } } }),
        ]);
        audit = loadedAudit;
        activeDisplayPackCount = activeCount;
      } catch {
        audit = null;
        activeDisplayPackCount = null;
      }
    }
  }

  const shiftOpen = Boolean(openShift);
  const eligibleTrackingShift = openShift
    ? await getEligibleTicketTrackingShift(session.storeId, openShift.id)
    : null;
  const beginningAuditComplete = Boolean(eligibleTrackingShift);
  const hasAuditLines = Boolean(audit?.lines.length);
  const endingAuditComplete = activeDisplayPackCount === 0 || Boolean(activeDisplayPackCount !== null && activeDisplayPackCount > 0 &&
    hasAuditLines && audit?.lines.length === activeDisplayPackCount && audit.lines.every((line) => line.endingPhysicalTicket !== null),
  );
  const auditComplete = audit?.status === "COMPLETED";

  const tasks: EmployeeTask[] = [
    {
      label: "Open shift",
      description: "Start the terminal shift and snapshot active display packs.",
      href: `/shifts?terminal=${terminalId}&shiftId=${openShift?.id ?? ""}`,
      state: shiftOpen ? "complete" : "ready",
      action: shiftOpen ? "Open" : "Start",
    },
    {
      label: "Opening physical audit",
      description: "Scan each display pack and record its starting ticket before ticket tracking begins.",
      href: `/shifts?terminal=${terminalId}&shiftId=${openShift?.id ?? ""}#physical-audit`,
      state: beginningAuditComplete ? "complete" : shiftOpen ? "ready" : "locked",
      action: beginningAuditComplete ? "Done" : "Audit",
    },
    {
      label: "Track tickets",
      description: beginningAuditComplete
        ? "Scan and record ticket tracking on your assigned terminal."
        : shiftOpen
          ? "Complete the opening physical audit before tracking tickets."
          : "Choose an authorized terminal and open or join Shift 1 or 2 to start tracking.",
      href: beginningAuditComplete
        ? `/pos?shiftId=${encodeURIComponent(openShift!.id)}`
        : openShift
          ? `/shifts?terminal=${terminalId}&shiftId=${encodeURIComponent(openShift.id)}#physical-audit`
          : "/shifts",
      state: beginningAuditComplete ? "ready" : "locked",
      action: beginningAuditComplete ? "Scan" : shiftOpen ? "Audit first" : "Choose shift",
    },
    {
      label: "Closing physical audit",
      description: "Verify remaining tickets before closing the shift.",
      href: `/shifts?terminal=${terminalId}&shiftId=${openShift?.id ?? ""}#physical-audit`,
      state: auditComplete || endingAuditComplete ? "complete" : beginningAuditComplete ? "ready" : "locked",
      action: auditComplete || endingAuditComplete ? "Done" : "Audit",
    },
    {
      label: "Close shift",
      description: "Add sales from the cash register after the ending scans. The audit and shift close together in one step.",
      href: `/shifts?terminal=${terminalId}&shiftId=${openShift?.id ?? ""}`,
      state: endingAuditComplete ? "ready" : "locked",
      action: "Close",
    },
  ];

  const completedTasks = tasks.filter((task) => task.state === "complete").length;
  const nextTask = tasks.find((task) => task.state === "ready");

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[#eef2f7]">
      <main className="min-h-0 flex-1 overflow-y-auto px-3 py-3 sm:px-6 sm:py-5">
        <div className="mx-auto w-full max-w-4xl pb-3">
          <div className="overflow-hidden border border-border bg-surface text-text shadow-[0_8px_20px_rgba(23,35,63,0.08)]">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-accent">Employee terminal</p>
                <h1 className="mt-2 text-2xl font-bold tracking-tight">Welcome, {session.name.split(" ")[0]}</h1>
                <p className="mt-1 text-sm text-text-secondary">{session.storeName ?? "Your store"} <span className="px-1 text-text-tertiary">·</span> Terminal {terminalId}{session.shiftNumber != null ? ` · Shift ${openShift?.shiftNumber ?? session.shiftNumber} ${openShift ? "Open" : "Closed"}` : ""}</p>
              </div>
              <div className="flex h-12 w-12 shrink-0 items-center justify-center border border-accent/30 bg-accent-soft text-accent"><ShieldCheck size={21} /></div>
            </div>
              <div className="mt-5 grid grid-cols-[1fr_auto] items-center gap-4 border-t border-border pt-4">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-text-tertiary">Shift progress</p>
                <p className="mt-1 text-sm font-semibold text-text">{completedTasks} of {tasks.length} workflow tasks completed</p>
              </div>
              <span className={`px-3 py-1.5 text-xs font-semibold ${shiftOpen ? "bg-success-soft text-success-soft-text" : "bg-warning-soft text-warning-soft-text"}`}>
                {openShift ? `Shift ${openShift.shiftNumber ?? session.shiftNumber ?? "—"} Open` : session.shiftNumber != null ? `Shift ${session.shiftNumber} Closed` : "No open shift"}
              </span>
            </div>
          </div>

          <nav className="mt-3 grid grid-cols-4 gap-2" aria-label="Select terminal">
            {(["T1", "T2", "T3", "T4"] as const).map((terminal) => (
              <Link key={terminal} href={`/employee?terminal=${terminal}`} className={`flex min-h-12 items-center justify-center border text-sm font-bold tracking-wide transition-colors ${terminalId === terminal ? "border-[#17233f] bg-[#17233f] text-white shadow-[0_3px_0_#0d1528]" : "border-[#cbd5e1] bg-white text-[#475569] hover:border-[#17233f]"}`}>{terminal}</Link>
            ))}
          </nav>

          <EmployeeDeviceSetup terminalId={terminalId} />

          {nextTask && (
            <Link href={nextTask.href} className="group mt-3 flex min-h-28 items-center gap-4 bg-[#314a8a] p-4 text-white shadow-[0_8px_0_#17233f] active:translate-y-0.5 active:shadow-[0_4px_0_#17233f]">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center border border-white/25 bg-white/10"><ListChecks size={21} /></div>
              <div className="min-w-0 flex-1"><p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/70">Next task</p><p className="mt-1 text-lg font-semibold">{nextTask.label}</p><p className="operator-guidance-hint operator-guidance-inverse mt-1">{nextTask.description}</p></div>
              <ArrowRight size={20} className="transition-transform group-hover:translate-x-1" />
            </Link>
          )}

          <section className="mt-5 border border-[#cbd5e1] bg-white shadow-[0_8px_20px_rgba(23,35,63,0.05)]" aria-labelledby="shift-checklist-title">
            <div className="flex items-center justify-between border-b border-[#e2e8f0] px-4 py-3">
              <div><p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#64748b]">Today</p><h2 id="shift-checklist-title" className="text-base font-bold text-[#17233f]">Shift checklist</h2></div>
              <ClipboardCheck size={19} className="text-[#314a8a]" />
            </div>
            <div className="divide-y divide-border">
              {tasks.map((task) => <TaskRow key={task.label} task={task} />)}
            </div>
          </section>

          <section className="mt-4" aria-label="Employee tools">
            <Link href={beginningAuditComplete ? `/pos?shiftId=${encodeURIComponent(openShift!.id)}` : "/shifts"} className="group flex min-h-28 items-center gap-4 bg-[#17233f] p-4 text-white shadow-[0_6px_0_#0d1528] active:translate-y-0.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center border border-white/25 bg-white/10"><ShoppingCart size={21} /></div>
              <div className="min-w-0 flex-1"><h2 className="text-base font-semibold">Track tickets</h2><p className="operator-guidance-hint operator-guidance-inverse mt-1">{beginningAuditComplete ? "Track tickets and return a recently tracked ticket with a reason." : shiftOpen ? "Complete the opening audit before you track tickets." : "Select an authorized terminal and choose Shift 1 or 2 before scanning."}</p></div>
              <ArrowRight size={18} className="transition-transform group-hover:translate-x-1" />
            </Link>
          </section>

          <LogoutButton label="Sign out" className="mt-4 min-h-11 w-auto px-4 text-sm font-bold" />
        </div>
      </main>
      <StatusBar left={<span>Employee mode</span>} center={<span>{nextTask ? `Next: ${nextTask.label}` : "Workflow complete"}</span>} right={<span className="text-success-soft-text">Protected session</span>} />
    </div>
  );
}

function TaskRow({ task }: { task: EmployeeTask }) {
  const Icon = task.state === "complete" ? CheckCircle2 : Circle;
  const disabled = task.state === "locked";
  const content = (
    <>
      <Icon size={20} className={task.state === "complete" ? "text-success" : task.state === "ready" ? "text-accent" : "text-text-tertiary"} />
      <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-text">{task.label}</span><span className="operator-guidance-hint mt-1 block">{task.description}</span></span>
      <span className={`px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide ${task.state === "complete" ? "bg-success-soft text-success-soft-text" : task.state === "ready" ? "bg-accent-soft text-accent" : "bg-surface-soft text-text-tertiary"}`}>{task.state === "locked" ? "Waiting" : task.action}</span>
      {!disabled && <ArrowRight size={16} className="text-text-tertiary" />}
    </>
  );

  return disabled
    ? <div className="flex min-h-20 items-center gap-3 px-4 py-3 opacity-65" aria-disabled="true">{content}</div>
    : <Link href={task.href} className="flex min-h-20 items-center gap-3 px-4 py-3 hover:bg-surface-soft focus-visible:outline-2 focus-visible:outline-accent">{content}</Link>;
}
