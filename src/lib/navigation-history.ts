export interface NavigationHistoryEntry {
  id: string;
  href: string;
}

export interface NavigationHistoryState {
  entries: NavigationHistoryEntry[];
  index: number;
}

export type BackNavigationTarget =
  | { type: "history"; href: string; stepsBack: number }
  | { type: "fallback"; href: string }
  | { type: "none" };

export function createNavigationHistory(entry: NavigationHistoryEntry): NavigationHistoryState {
  return { entries: [entry], index: 0 };
}

export function pushNavigationHistoryEntry(
  history: NavigationHistoryState,
  entry: NavigationHistoryEntry,
): NavigationHistoryState {
  if (history.index < 0 || history.entries.length === 0) return createNavigationHistory(entry);

  return {
    entries: [...history.entries.slice(0, history.index + 1), entry],
    index: history.index + 1,
  };
}

export function replaceNavigationHistoryEntry(
  history: NavigationHistoryState,
  entry: NavigationHistoryEntry,
): NavigationHistoryState {
  if (history.index < 0 || history.entries.length === 0) return createNavigationHistory(entry);

  const entries = [...history.entries];
  entries[history.index] = entry;
  return { entries, index: history.index };
}

export function traverseNavigationHistory(
  history: NavigationHistoryState,
  entry: NavigationHistoryEntry,
): NavigationHistoryState {
  const index = history.entries.findIndex((candidate) => candidate.id === entry.id);
  const resolvedIndex = index >= 0 ? index : findAdjacentMatchingHref(history, entry.href);
  if (resolvedIndex < 0) return createNavigationHistory(entry);

  const entries = [...history.entries];
  entries[resolvedIndex] = { ...entries[resolvedIndex], ...entry };
  return { entries, index: resolvedIndex };
}

function findAdjacentMatchingHref(history: NavigationHistoryState, href: string): number {
  const previousIndex = history.index - 1;
  const nextIndex = history.index + 1;
  if (history.entries[previousIndex]?.href === href) return previousIndex;
  if (history.entries[nextIndex]?.href === href) return nextIndex;

  return history.entries.reduce((closestIndex, candidate, index) => {
    if (candidate.href !== href) return closestIndex;
    if (closestIndex < 0) return index;
    return Math.abs(index - history.index) < Math.abs(closestIndex - history.index) ? index : closestIndex;
  }, -1);
}

export function toSafeInternalHref(target: string, origin: string): string | null {
  if (!target.startsWith("/") || target.startsWith("//")) return null;

  try {
    const base = new URL(origin);
    const url = new URL(target, base);
    if (url.origin !== base.origin) return null;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return null;
  }
}

export function resolveBackNavigationTarget(
  history: NavigationHistoryState,
  currentHref: string,
  fallback: string,
  origin: string,
): BackNavigationTarget {
  const current = toSafeInternalHref(currentHref, origin);
  if (!current) return { type: "none" };

  const currentEntry = history.entries[history.index];
  if (currentEntry?.href === current) {
    for (let index = history.index - 1; index >= 0; index -= 1) {
      const previousEntry = history.entries[index];
      if (!previousEntry || previousEntry.href === current) continue;
      return { type: "history", href: previousEntry.href, stepsBack: history.index - index };
    }
  }

  const safeFallback = toSafeInternalHref(fallback, origin);
  if (!safeFallback || safeFallback === current) return { type: "none" };
  return { type: "fallback", href: safeFallback };
}
