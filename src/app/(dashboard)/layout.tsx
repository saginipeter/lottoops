import { getSession } from "@/lib/get-session";
import { ImpersonationBanner } from "@/components/platform/impersonation-banner";
import { prisma } from "@/lib/prisma";
import { ConsoleTopBar } from "@/components/layout/console-top-bar";
import { InactivityGuard } from "@/components/auth/inactivity-guard";
import { AccessProvider } from "@/components/auth/access-context";
import { SupportChatWidget } from "@/components/support/support-chat-widget";
import { NavigationHistoryProvider } from "@/components/layout/navigation-history-provider";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Read session server-side to populate the POS console header.
  const session = await getSession();
  const store = session && session.role !== "OWNER" && prisma
    ? await prisma.store.findUnique({
        where: { id: session.storeId },
        select: { storeNumber: true, address: true, phone: true, timezone: true },
      })
    : null;
  const sessionShift = session?.shiftId && prisma
    ? await prisma.shift.findFirst({
        where: { id: session.shiftId, storeId: session.storeId },
        select: { status: true },
      })
    : null;
  const shiftStatusLabel = session?.shiftNumber != null
    ? `Shift ${session.shiftNumber} ${sessionShift?.status === "OPEN" ? "Open" : "Closed"}`
    : null;

  const user = session
    ? {
        name: session.name,
        role: session.role,
        storeName: session.role === "OWNER" ? "All Stores" : session.storeName ?? "My Store",
        shiftStatusLabel,
        grantedPermissions: session.grantedPermissions ?? [],
        storeNumber: store?.storeNumber ?? null,
        storeAddress: store?.address ?? null,
        storePhone: store?.phone ?? null,
        storeTimezone: store?.timezone ?? null,
        initials: session.name
          .split(" ")
          .map((n) => n[0])
          .join("")
          .toUpperCase()
          .slice(0, 2),
      }
    : {
        name: "Staff",
        role: "EMPLOYEE" as const,
        storeName: "Store",
        shiftStatusLabel: null,
        storeNumber: null,
        storeAddress: null,
        storePhone: null,
        storeTimezone: null,
        initials: "?",
        grantedPermissions: [],
      };

  return (
    <NavigationHistoryProvider>
      <div className="dashboard-shell flex h-screen min-w-0 flex-col overflow-hidden bg-bg">
        <ConsoleTopBar user={user} />
        {session && <InactivityGuard role={session.role} rememberMe={session.rememberMe === true} />}
        <AccessProvider user={user}>
          <main className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto">
            {session?.impersonatedBy && <ImpersonationBanner adminName={session.impersonatedBy.name} />}
            {children}
          </main>
        </AccessProvider>
        {session && <SupportChatWidget
          role={session.role}
          currentStoreId={session.storeId}
          stores={session.role === "OWNER" || session.role === "MANAGER" || session.role === "EMPLOYEE" || session.role === "SHIFT_LEAD"
            ? [{ id: session.storeId, name: session.storeName }]
            : []}
        />}
      </div>
    </NavigationHistoryProvider>
  );
}
