"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export function LivePageRefresh({ intervalMs = 4000 }: { intervalMs?: number }) {
  const router = useRouter();

  useEffect(() => {
    const interval = window.setInterval(() => {
      const activeElement = document.activeElement;
      const scannerOrFormInputIsActive = activeElement instanceof HTMLElement
        && activeElement.matches("input, textarea, select, [contenteditable='true']");
      if (document.visibilityState === "visible" && !scannerOrFormInputIsActive) {
        router.refresh();
      }
    }, intervalMs);

    return () => window.clearInterval(interval);
  }, [intervalMs, router]);

  return null;
}
