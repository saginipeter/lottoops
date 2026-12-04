import type { ReactNode } from "react";
import { Info } from "lucide-react";
import { cn } from "@/lib/utils";

interface InlineGuidanceProps {
  title: string;
  children: ReactNode;
  className?: string;
}

export function InlineGuidance({ title, children, className }: InlineGuidanceProps) {
  return (
    <div
      role="note"
      aria-label={`${title} instructions`}
      className={cn(
        "inline-guidance mb-4 flex items-start gap-3 border p-4 shadow-sm sm:p-5",
        className,
      )}
    >
      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center bg-[#087da8]/10 text-[#087da8]">
        <Info size={17} aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="inline-guidance__title">{title}</p>
        <p className="inline-guidance__body">{children}</p>
      </div>
    </div>
  );
}
