import { getSession } from "@/lib/get-session";
import { LotteryPos } from "@/components/pos/lottery-pos";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getEligibleTicketTrackingShift } from "@/lib/ticket-tracking-eligibility";
import Link from "next/link";

export default async function PosPage({ searchParams }: { searchParams?: Promise<{ shiftId?: string; terminal?: string }> }) {
  const session = await getSession();
  if (!session?.storeId) redirect("/login?from=/pos");
  const params = searchParams ? await searchParams : {};
  const shiftBoundRole = session.role === "EMPLOYEE" || session.role === "SHIFT_LEAD";
  if (shiftBoundRole && !prisma) {
    return <main className="mx-auto flex min-h-[60vh] max-w-2xl flex-col justify-center px-6 py-12 text-center">
      <h1 className="text-2xl font-black text-[#17233f]">Track Tickets is temporarily unavailable</h1>
      <p className="mt-3 text-sm text-slate-600">LottoOps cannot verify that your shift and opening audit are still eligible. Reconnect to the database, then return to Shift Management.</p>
    </main>;
  }
  let shiftId = shiftBoundRole ? session.shiftId ?? null : params.shiftId ?? null;
  let terminalId = shiftBoundRole ? session.terminalId ?? null : params.terminal?.trim().toUpperCase() ?? null;
  let shiftNumber: number | null = shiftBoundRole ? session.shiftNumber ?? null : null;
  let openingAuditComplete = false;

  if (prisma) {
    const openShifts: Array<{ id: string; shiftNumber: number | null; terminalId: string | null }> = await prisma.shift.findMany({
      where: {
        storeId: session.storeId,
        status: "OPEN",
        ...(shiftBoundRole ? { id: shiftId ?? "__staff_has_no_selected_shift__" } : {}),
        ...(terminalId ? { terminalId } : {}),
      },
      select: { id: true, shiftNumber: true, terminalId: true },
      orderBy: [{ terminalId: "asc" }, { shiftNumber: "asc" }],
    });
    if (!shiftId && openShifts.length === 1) shiftId = openShifts[0].id;
    const selected = openShifts.find((shift) => shift.id === shiftId);
    if (!selected || !selected.terminalId || (terminalId && selected.terminalId !== terminalId)) {
      redirect(`/shifts${terminalId ? `?terminal=${encodeURIComponent(terminalId)}` : ""}`);
    }
    terminalId = selected.terminalId;
    shiftNumber = selected.shiftNumber;
    openingAuditComplete = Boolean(await getEligibleTicketTrackingShift(session.storeId, selected.id));
    if (shiftBoundRole && !openingAuditComplete) {
      redirect(`/shifts${terminalId ? `?terminal=${encodeURIComponent(terminalId)}&shiftId=${encodeURIComponent(selected.id)}` : ""}#physical-audit`);
    }
  }

  if (!shiftId || !terminalId) redirect("/shifts");
  return <>
    <div className="mx-auto flex max-w-[1240px] justify-end px-4 pt-3 sm:px-8">
      <Link
        href={`/shifts?terminal=${encodeURIComponent(terminalId)}&shiftId=${encodeURIComponent(shiftId)}&step=ending`}
        className="inline-flex min-h-12 items-center justify-center rounded-lg bg-[#b42318] px-5 text-base font-black text-white shadow-md transition-colors hover:bg-[#8f1d15]"
      >
        Close Shift
      </Link>
    </div>
    <LotteryPos
      storeId={session.storeId}
      operatorId={session.userId}
      loginSessionId={session.loginSessionId ?? "legacy-session"}
      employeeName={session.name}
      storeName={session.storeName ?? "LottoOps Store"}
      terminalId={terminalId}
      shiftId={shiftId}
      shiftNumber={shiftNumber}
      openingAuditComplete={openingAuditComplete}
    />
  </>;
}
