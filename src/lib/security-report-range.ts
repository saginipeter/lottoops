import { endOfReportDate, startOfReportDate } from "@/lib/report-timestamp";

export interface SecurityReportDateRange {
  from: string;
  to: string;
  fromDate: Date;
  toDate: Date;
}

/**
 * Security reports use the same calendar timezone as the store-facing reports.
 * LottoOps stores timestamps as instants in PostgreSQL and only applies this
 * timezone when a user chooses a calendar date or views an audit timestamp.
 */
export function parseSecurityReportDateRange(
  searchParams: URLSearchParams,
  timeZone = "America/Chicago",
): SecurityReportDateRange | { error: string } {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date());
  const defaultFrom = (() => {
    const date = new Date(`${today}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() - 30);
    return date.toISOString().slice(0, 10);
  })();
  const from = searchParams.get("from")?.trim() || defaultFrom;
  const to = searchParams.get("to")?.trim() || today;
  const datePattern = /^\d{4}-\d{2}-\d{2}$/;
  if (!datePattern.test(from) || !datePattern.test(to)) {
    return { error: "from and to must use YYYY-MM-DD format." };
  }

  const fromDate = startOfReportDate(from, timeZone);
  const toDate = endOfReportDate(to, timeZone);
  if (!fromDate || !toDate) {
    return { error: "from and to must be valid calendar dates." };
  }
  if (fromDate > toDate) {
    return { error: "The start date cannot be after the end date." };
  }
  return { from, to, fromDate, toDate };
}
