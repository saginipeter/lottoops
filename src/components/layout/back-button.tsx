"use client";

import { ArrowLeft } from "lucide-react";
import { useNavigationHistory } from "@/components/layout/navigation-history-provider";
import { cn } from "@/lib/utils";

export function BackButton({ fallback = "/", className }: { fallback?: string; className?: string }) {
  const { getBackTarget, goBack } = useNavigationHistory();
  const canGoBack = getBackTarget(fallback).type !== "none";

  return (
    <button
      type="button"
      onClick={() => goBack(fallback)}
      disabled={!canGoBack}
      className={cn("inline-flex min-h-11 items-center gap-2 border-2 border-white/30 bg-white/10 px-4 text-sm font-black text-white transition hover:bg-white/20 focus-visible:outline focus-visible:outline-4 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-50", className)}
      aria-label="Go back to the previous page"
    >
      <ArrowLeft size={17} />
      Back
    </button>
  );
}
