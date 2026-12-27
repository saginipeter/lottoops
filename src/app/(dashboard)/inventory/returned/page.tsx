import { redirect } from "next/navigation";
import { getSession } from "@/lib/get-session";
import { prisma } from "@/lib/prisma";
import { Header } from "@/components/layout/header";
import { ReturnedTicketsList } from "@/components/inventory/returned-tickets-list";
import { PageToolbar } from "@/components/ui/page-toolbar";
import { StatusBar } from "@/components/ui/status-bar";
import { resolveTicketReturnDisplayNumber } from "@/lib/ticket-return";
import { BackButton } from "@/components/layout/back-button";
import { canManageDisplay } from "@/lib/permissions";
import { getDisplaySlots } from "@/lib/services/display-slots";

type ReturnedPackRecord = {
  id: string;
  serialNumber: string;
  gameNumber: string | null;
  packNumber: string | null;
  status: string;
  activeRemovalReason: string | null;
  activeRemovalReasonText: string | null;
  activeRemovalReasonAt: Date | null;
  activeRemovalReversedAt: Date | null;
  activeRemovalSourceSlotId: string | null;
  removalReason: string | null;
  removalReasonText: string | null;
  removalReasonAt: Date | null;
  game: { name: string };
  slot: { id: string; slotNumber: string } | null;
  shiftLines: Array<{ slotNumber: string }>;
};

export default async function ReturnedTicketsPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  const [packs, displaySlots] = await Promise.all([prisma.pack.findMany({
    where: {
      storeId: session.storeId,
      OR: [
        { status: "RETURNED" },
        { activeRemovalReason: { not: null } },
      ],
    },
    orderBy: [{ activeRemovalReasonAt: "desc" }, { removalReasonAt: "desc" }],
    include: {
      game: { select: { name: true } },
      slot: { select: { id: true, slotNumber: true } },
      shiftLines: {
        where: { shift: { storeId: session.storeId } },
        orderBy: { shift: { openedAt: "desc" } },
        take: 1,
        select: { slotNumber: true },
      },
    },
  }), getDisplaySlots(session.storeId)]);
  const returnedPacks = (packs as ReturnedPackRecord[]).map((pack) => ({
    ...pack,
    displayNumber: resolveTicketReturnDisplayNumber(pack.slot?.slotNumber, pack.shiftLines[0]?.slotNumber),
  }));
  const slots = displaySlots.map((slot: { id: string; slotNumber: string; packId: string | null }) => ({
    id: slot.id,
    slotNumber: slot.slotNumber,
    occupied: Boolean(slot.packId),
  }));

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <Header
        title="Returned Tickets"
        subtitle="Active-display removal history, including restored packs"
        actions={
          <BackButton
            fallback="/inventory/back-stock"
            dashboardHref={session.role === "EMPLOYEE" ? "/employee" : session.role === "OWNER" ? "/owner" : session.role === "PLATFORM_ADMIN" ? "/platform-admin" : "/"}
            className="min-h-9 border-border bg-surface px-3 text-xs text-text hover:bg-surface-soft focus-visible:outline-accent"
          />
        }
      />

      <PageToolbar
        left={<span className="text-xs text-text-secondary">Compliance and exception tracking</span>}
        center={<span>Ctrl+F Search | Ctrl+P Print</span>}
        right={<span className="text-xs text-text-tertiary">Removal Records: {returnedPacks.length}</span>}
      />

      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
        <ReturnedTicketsList packs={returnedPacks} canRestore={canManageDisplay(session)} slots={slots} />
      </div>

      <StatusBar
        left={<span>Removal Records: {returnedPacks.length}</span>}
        center={<span>Track removal reasons, reversals, and audit history</span>}
        right={<span>Store scoped records</span>}
      />
    </div>
  );
}
