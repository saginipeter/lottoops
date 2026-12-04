"use client";

import { createContext, Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  createNavigationHistory,
  pushNavigationHistoryEntry,
  replaceNavigationHistoryEntry,
  resolveBackNavigationTarget,
  traverseNavigationHistory,
  type BackNavigationTarget,
  type NavigationHistoryEntry,
  type NavigationHistoryState,
} from "@/lib/navigation-history";

const NAVIGATION_HISTORY_STORAGE_KEY = "lottoops.navigation-history.v1";
const NAVIGATION_ENTRY_ID_KEY = "lottoopsNavigationEntryId";
const NavigationHistoryContext = createContext<{
  getBackTarget: (fallback: string) => BackNavigationTarget;
  goBack: (fallback: string) => void;
  historyRevision: number;
} | null>(null);

type StoredNavigationHistory = { history: NavigationHistoryState };
type ChangeKind = "push" | "replace" | "traverse";

export function NavigationHistoryProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const historyRef = useRef<NavigationHistoryState | null>(null);
  const currentHrefRef = useRef("");
  const lastBrowserHistoryLengthRef = useRef(0);
  const traversedHistoryRef = useRef(false);
  const [revision, setRevision] = useState(0);

  const saveHistory = useCallback((history: NavigationHistoryState) => {
    try {
      window.sessionStorage.setItem(NAVIGATION_HISTORY_STORAGE_KEY, JSON.stringify({ history } satisfies StoredNavigationHistory));
    } catch {
      // Private browsing and storage policies may disable sessionStorage. Current-tab navigation still works.
    }
  }, []);

  const assignCurrentEntryId = useCallback((id: string) => {
    if (window.history.state?.[NAVIGATION_ENTRY_ID_KEY] === id) return;
    window.history.replaceState(
      { ...(window.history.state ?? {}), [NAVIGATION_ENTRY_ID_KEY]: id },
      "",
      window.location.href,
    );
  }, []);

  const recordNavigation = useCallback((href: string, kind: ChangeKind, browserEntryId?: string) => {
    const url = new URL(href, window.location.origin);
    if (url.origin !== window.location.origin) return;
    const safeHref = `${url.pathname}${url.search}${url.hash}`;
    const currentEntry: NavigationHistoryEntry = { id: browserEntryId ?? createEntryId(), href: safeHref };
    const previous = historyRef.current;
    let next: NavigationHistoryState;

    if (!previous) next = createNavigationHistory(currentEntry);
    else if (kind === "push") next = pushNavigationHistoryEntry(previous, currentEntry);
    else if (kind === "traverse") next = traverseNavigationHistory(previous, currentEntry);
    else next = replaceNavigationHistoryEntry(previous, currentEntry);

    historyRef.current = next;
    currentHrefRef.current = safeHref;
    lastBrowserHistoryLengthRef.current = window.history.length;
    if (kind === "traverse") traversedHistoryRef.current = true;
    assignCurrentEntryId(currentEntry.id);
    saveHistory(next);
    setRevision((value) => value + 1);
  }, [assignCurrentEntryId, saveHistory]);

  const initializeHistory = useCallback((href: string) => {
    const browserEntryId = window.history.state?.[NAVIGATION_ENTRY_ID_KEY];
    const savedHistory = readStoredHistory(window.location.origin);
    const restoredIndex = typeof browserEntryId === "string"
      ? savedHistory?.entries.findIndex((entry) => entry.id === browserEntryId) ?? -1
      : -1;

    let history: NavigationHistoryState;
    let id: string;
    if (savedHistory && restoredIndex >= 0) {
      id = browserEntryId;
      history = traverseNavigationHistory(savedHistory, { id, href });
    } else if (savedHistory && window.history.length > 1 && hasRecordedInAppReferrer(savedHistory, window.location.origin, document.referrer)) {
      id = createEntryId();
      history = pushNavigationHistoryEntry(savedHistory, { id, href });
    } else {
      id = createEntryId();
      history = createNavigationHistory({ id, href });
    }

    historyRef.current = history;
    currentHrefRef.current = href;
    lastBrowserHistoryLengthRef.current = window.history.length;
    assignCurrentEntryId(id);
    saveHistory(history);
    setRevision((value) => value + 1);
  }, [assignCurrentEntryId, saveHistory]);

  const getBackTarget = useCallback((fallback: string): BackNavigationTarget => {
    if (!historyRef.current || typeof window === "undefined") return { type: "none" };
    const currentHref = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    return resolveBackNavigationTarget(historyRef.current, currentHref, fallback, window.location.origin);
  }, []);

  const goBack = useCallback((fallback: string) => {
    const target = getBackTarget(fallback);
    if (target.type === "history") {
      if (target.stepsBack === 1) router.back();
      else window.history.go(-target.stepsBack);
    } else if (target.type === "fallback") {
      // Replace the direct-entry page so a second Back click cannot loop to it.
      router.replace(target.href);
    }
  }, [getBackTarget, router]);

  const contextValue = useMemo(() => ({ getBackTarget, goBack, historyRevision: revision }), [getBackTarget, goBack, revision]);

  return (
    <NavigationHistoryContext.Provider value={contextValue}>
      <Suspense fallback={null}>
        <NavigationHistoryTracker
          currentHrefRef={currentHrefRef}
          lastBrowserHistoryLengthRef={lastBrowserHistoryLengthRef}
          traversedHistoryRef={traversedHistoryRef}
          initializeHistory={initializeHistory}
          recordNavigation={recordNavigation}
        />
      </Suspense>
      {children}
    </NavigationHistoryContext.Provider>
  );
}

export function useNavigationHistory() {
  const value = useContext(NavigationHistoryContext);
  if (!value) throw new Error("useNavigationHistory must be used within NavigationHistoryProvider");
  return value;
}

function NavigationHistoryTracker({
  currentHrefRef,
  lastBrowserHistoryLengthRef,
  traversedHistoryRef,
  initializeHistory,
  recordNavigation,
}: {
  currentHrefRef: React.MutableRefObject<string>;
  lastBrowserHistoryLengthRef: React.MutableRefObject<number>;
  traversedHistoryRef: React.MutableRefObject<boolean>;
  initializeHistory: (href: string) => void;
  recordNavigation: (href: string, kind: ChangeKind, entryId?: string) => void;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams.toString();

  useEffect(() => {
    const href = readBrowserHref();
    if (!currentHrefRef.current) {
      initializeHistory(href);
    } else if (href !== currentHrefRef.current) {
      const kind: ChangeKind = window.history.length > lastBrowserHistoryLengthRef.current || traversedHistoryRef.current
        ? "push"
        : "replace";
      traversedHistoryRef.current = false;
      recordNavigation(href, kind);
    }

    function handlePopState(event: PopStateEvent) {
      recordNavigation(readBrowserHref(), "traverse", event.state?.[NAVIGATION_ENTRY_ID_KEY]);
    }

    function handleHashChange() {
      const hrefAfterHashChange = readBrowserHref();
      if (hrefAfterHashChange === currentHrefRef.current) return;
      const kind: ChangeKind = window.history.length > lastBrowserHistoryLengthRef.current || traversedHistoryRef.current
        ? "push"
        : "replace";
      traversedHistoryRef.current = false;
      recordNavigation(hrefAfterHashChange, kind);
    }

    window.addEventListener("popstate", handlePopState);
    window.addEventListener("hashchange", handleHashChange);
    return () => {
      window.removeEventListener("popstate", handlePopState);
      window.removeEventListener("hashchange", handleHashChange);
    };
  }, [currentHrefRef, initializeHistory, lastBrowserHistoryLengthRef, pathname, recordNavigation, search, traversedHistoryRef]);

  return null;
}

function readBrowserHref() {
  return `${window.location.pathname}${window.location.search}${window.location.hash}`;
}

function readStoredHistory(origin: string): NavigationHistoryState | null {
  try {
    const raw = window.sessionStorage.getItem(NAVIGATION_HISTORY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredNavigationHistory;
    const history = parsed?.history;
    if (!history || !Array.isArray(history.entries) || !Number.isInteger(history.index)) return null;
    if (history.entries.length === 0 || history.index < 0 || history.index >= history.entries.length) return null;
    if (!history.entries.every((entry) =>
      entry && typeof entry.id === "string" && typeof entry.href === "string" &&
      safeInternalHref(entry.href, origin) === entry.href,
    )) return null;
    return history;
  } catch {
    return null;
  }
}

function hasRecordedInAppReferrer(history: NavigationHistoryState, origin: string, referrer: string) {
  if (!referrer) return false;
  try {
    const url = new URL(referrer);
    if (url.origin !== origin || url.pathname === "/login" || url.pathname === "/setup" || url.pathname === "/tv-display") return false;
    const latest = history.entries[history.index];
    return latest?.href.split("#", 1)[0] === `${url.pathname}${url.search}`;
  } catch {
    return false;
  }
}

function safeInternalHref(href: string, origin: string) {
  if (!href.startsWith("/") || href.startsWith("//")) return null;
  try {
    const url = new URL(href, origin);
    return url.origin === origin ? `${url.pathname}${url.search}${url.hash}` : null;
  } catch {
    return null;
  }
}

function createEntryId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
