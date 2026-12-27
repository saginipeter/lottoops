import { BackButton } from "@/components/layout/back-button";

interface OwnerShellHeaderProps {
  title: string;
  subtitle: string;
  context: string;
  backHref?: string;
  backLabel?: string;
}

export function OwnerShellHeader({ title, subtitle, context, backHref = "/", backLabel = "Console" }: OwnerShellHeaderProps) {
  return (
    <header className="flex min-h-[48px] shrink-0 flex-wrap items-center gap-3 border-b border-border bg-surface px-3 py-2 text-text sm:px-5">
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-sm font-black uppercase tracking-[0.08em]">{title}</h1>
        <p className="truncate text-xs text-text-secondary">{subtitle} · {context}</p>
      </div>
      <BackButton
        fallback={backHref}
        dashboardHref="/owner"
        dashboardLabel="Dashboard"
        className="border-chrome bg-chrome px-3 text-xs text-white hover:bg-sidebar-active"
      />
    </header>
  );
}
