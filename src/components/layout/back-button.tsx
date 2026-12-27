"use client";

import Link from "next/link";
import { ArrowLeft, LayoutDashboard } from "lucide-react";
import { useNavigationHistory } from "@/components/layout/navigation-history-provider";
import { cn } from "@/lib/utils";

interface BackButtonProps {
  fallback?: string;
  dashboardHref?: string;
  dashboardLabel?: string;
  className?: string;
}

export function BackButton({ fallback = "/", dashboardHref = "/", dashboardLabel = "Dashboard", className }: BackButtonProps) {
  const { getBackTarget, goBack } = useNavigationHistory();
  const canGoBack = getBackTarget(fallback).type !== "none";
  const buttonClassName = cn("inline-flex min-h-11 items-center gap-2 border-2 border-white/30 bg-white/10 px-4 text-sm font-black text-white transition hover:bg-white/20 focus-visible:outline focus-visible:outline-4 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-50", className);

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={() => goBack(fallback)}
        disabled={!canGoBack}
        className={buttonClassName}
        aria-label="Go back to the previous page"
      >
        <ArrowLeft size={17} />
        Back
      </button>
      <Link href={dashboardHref} className={buttonClassName} aria-label={`Go directly to ${dashboardLabel}`}>
        <LayoutDashboard size={17} />
        {dashboardLabel}
      </Link>
    </div>
  );
}
