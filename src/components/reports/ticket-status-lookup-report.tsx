"use client";

import { useState } from "react";
import { Loader2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import { ReportActions } from "@/components/reports/report-actions";
import { buildTicketStatusLookupDocument, type TicketStatusLookupResult } from "@/lib/ticket-status-report";
import { formatReportTimestamp } from "@/lib/report-timestamp";

export function TicketStatusLookupReport() {
  const [ticket, setTicket] = useState("");
  const [result, setResult] = useState<TicketStatusLookupResult | null>(null);
  const [searchedTicket, setSearchedTicket] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notFound, setNotFound] = useState(false);

  async function search(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = ticket.trim();
    if (!query) {
      setError("Enter a complete 14-digit ticket barcode.");
      setResult(null);
      setNotFound(false);
      return;
    }
    setLoading(true);
    setError("");
    setResult(null);
    setNotFound(false);
    setSearchedTicket(query);
    try {
      const response = await fetch(`/api/reports/ticket-status?ticket=${encodeURIComponent(query)}`, { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Unable to look up ticket status.");
      if (!payload.found) {
        setNotFound(true);
        return;
      }
      setResult({
        ticketBarcode: String(payload.ticketBarcode),
        status: payload.status,
        gameName: payload.pack.gameName,
        gameNumber: payload.pack.gameNumber,
        packNumber: payload.pack.packNumber,
        serialNumber: payload.pack.serialNumber,
        displayNumber: payload.pack.displayNumber,
        trackedAt: payload.trackedAt,
      });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to look up ticket status.");
    } finally {
      setLoading(false);
    }
  }

  const document = result ? buildTicketStatusLookupDocument(result) : undefined;

  return <Panel className="p-4 sm:p-5">
    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-text-tertiary">Ticket tracking</p>
      <h2 className="mt-1 text-base font-semibold text-text">Ticket Status Lookup</h2>
      <p className="operator-guidance-hint mt-2">Enter or scan the complete ticket barcode to check its current status at this store.</p>
    </div>
    <form onSubmit={(event) => { void search(event); }} className="mt-4 flex flex-col gap-2 sm:flex-row">
      <label className="sr-only" htmlFor="ticket-status-barcode">Ticket barcode</label>
      <input
        id="ticket-status-barcode"
        value={ticket}
        onChange={(event) => setTicket(event.target.value)}
        placeholder="14-digit ticket barcode"
        inputMode="numeric"
        autoComplete="off"
        className="min-h-11 min-w-0 flex-1 rounded-md border border-border bg-surface px-3 py-2 text-sm"
      />
      <Button type="submit" disabled={loading} className="min-h-11">
        {loading ? <Loader2 size={15} className="animate-spin" /> : <Search size={15} />}
        {loading ? "Searching…" : "Search ticket"}
      </Button>
    </form>
    {error && <p className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p>}
    {notFound && <p className="mt-3 rounded-md border border-border bg-surface-soft px-3 py-2 text-sm text-text-secondary">No matching ticket pack was found in this store for {searchedTicket}.</p>}
    {result && <div className="mt-4 rounded-md border border-border bg-surface-soft p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-text-tertiary">Current status</p>
          <p className="mt-1 text-xl font-black text-text">{result.status}</p>
          <p className="mt-1 text-sm text-text-secondary">Ticket {result.ticketBarcode}</p>
        </div>
        <ReportActions document={document} disabled={loading || !!error || !document} />
      </div>
      <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
        <div><dt className="text-xs text-text-tertiary">Game</dt><dd className="font-semibold text-text">{result.gameName} #{result.gameNumber}</dd></div>
        <div><dt className="text-xs text-text-tertiary">Pack</dt><dd className="font-semibold text-text">{result.packNumber ?? "Not recorded"} · {result.serialNumber}</dd></div>
        <div><dt className="text-xs text-text-tertiary">Display</dt><dd className="font-semibold text-text">{result.displayNumber ? `Display ${result.displayNumber}` : "Not assigned"}</dd></div>
        <div><dt className="text-xs text-text-tertiary">Ticket tracked</dt><dd className="font-semibold text-text">{result.trackedAt ? formatReportTimestamp(result.trackedAt) : "Not recorded"}</dd></div>
      </dl>
    </div>}
  </Panel>;
}
