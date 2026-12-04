export interface LifecycleSalesRow {
  gameNumber: string;
  game: string;
  tickets: number;
}

function compareText(left: string, right: string) {
  return left < right ? -1 : left > right ? 1 : 0;
}

/** Highest stored tracked-ticket volume first, then stable game-number/name ties. */
export function orderLifecycleGamesBySales<T extends LifecycleSalesRow>(rows: readonly T[]): T[] {
  return [...rows].sort((left, right) =>
    right.tickets - left.tickets ||
    compareText(left.gameNumber, right.gameNumber) ||
    compareText(left.game, right.game),
  );
}
