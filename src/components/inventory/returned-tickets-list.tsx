"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatTicketReturnDisplayNumber } from "@/lib/ticket-return";

interface ReturnedPack {
  id: string;
  serialNumber: string;
  gameNumber?: string | null;
  packNumber?: string | null;
  status: string;
  activeRemovalReason?: string | null;
  activeRemovalReasonText?: string | null;
  removalReason?: string | null;
  removalReasonText?: string | null;
  removalReasonAt?: string | Date | null;
  activeRemovalReasonAt?: string | Date | null;
  activeRemovalReversedAt?: string | Date | null;
  activeRemovalSourceSlotId?: string | null;
  displayNumber: string | null;
  slot?: { id: string; slotNumber: string } | null;
  game: { name: string };
}

interface ReturnedTicketsListProps {
  packs: ReturnedPack[];
  canRestore: boolean;
  slots: Array<{ id: string; slotNumber: string; occupied: boolean }>;
}

function RestorePackAction({
  pack,
  slots,
}: {
  pack: ReturnedPack;
  slots: Array<{ id: string; slotNumber: string; occupied: boolean }>;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [slotId, setSlotId] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const preferredSlotId = pack.activeRemovalSourceSlotId ?? "";
  const currentSlotId = pack.slot?.id;
  const availableSlots = slots.filter((slot) => !slot.occupied || slot.id === currentSlotId);
  const selectedSlotId = slotId || (availableSlots.some((slot) => slot.id === preferredSlotId) ? preferredSlotId : "");

  async function restore() {
    if (!selectedSlotId) {
      setError("Choose an available display before restoring this pack.");
      return;
    }
    try {
      setLoading(true);
      setError("");
      const response = await fetch("/api/packs/active/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ packId: pack.id, slotId: selectedSlotId }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error ?? "Unable to restore this pack.");
        return;
      }
      setOpen(false);
      router.refresh();
    } catch {
      setError("Unable to restore this pack. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <Button size="sm" variant="secondary" onClick={() => { setError(""); setOpen(true); }}>Restore</Button>
      <Dialog open={open} onOpenChange={(next) => { if (!loading) setOpen(next); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Restore Pack to a Display</DialogTitle></DialogHeader>
          <p className="text-sm text-text-secondary">
            This reverses the recorded <strong>{pack.activeRemovalReason ?? "removal"}</strong> action for pack <strong>{pack.packNumber ?? pack.serialNumber}</strong>. The pack will be active on the selected display.
          </p>
          <label htmlFor={`restore-display-${pack.id}`} className="text-sm font-medium">Destination display</label>
          <select
            id={`restore-display-${pack.id}`}
            value={selectedSlotId}
            onChange={(event) => setSlotId(event.target.value)}
            className="w-full rounded-lg border border-border bg-background px-3 py-2"
          >
            <option value="">Select a display</option>
            {availableSlots.map((slot) => (
              <option key={slot.id} value={slot.id}>
                Display {slot.slotNumber}{slot.occupied ? " (currently assigned to this pack)" : ""}{slot.id === preferredSlotId ? " (original display)" : ""}
              </option>
            ))}
          </select>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          {availableSlots.length === 0 && <p className="text-sm text-amber-700">No display is available. Free a display, then retry.</p>}
          <div className="flex justify-end gap-2 border-t pt-4">
            <Button variant="secondary" disabled={loading} onClick={() => setOpen(false)}>Cancel</Button>
            <Button disabled={loading || !selectedSlotId} onClick={() => void restore()}>{loading ? "Restoring…" : "Confirm Restore"}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function ReturnedTicketsList({ packs, canRestore, slots }: ReturnedTicketsListProps) {
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState(false);

  const filtered = useMemo(() => {
    if (!search.trim()) return packs;
    const term = search.toLowerCase();
    return packs.filter((pack) =>
      (pack.gameNumber ?? "").toLowerCase().includes(term) ||
      (pack.packNumber ?? "").toLowerCase().includes(term) ||
      pack.serialNumber.toLowerCase().includes(term) ||
      (pack.displayNumber ?? "").toLowerCase().includes(term) ||
      pack.game.name.toLowerCase().includes(term)
    );
  }, [packs, search]);

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-surface">
      <button type="button" onClick={() => setExpanded((value) => !value)} className="flex w-full items-center justify-between px-4 py-3 text-left hover:bg-surface-soft">
        <span><span className="font-semibold text-text">Returned Tickets</span><span className="ml-2 text-xs text-text-secondary">{packs.length} records</span></span>
        <ChevronDown size={16} className={`transition-transform ${expanded ? "rotate-180" : ""}`} />
      </button>
      {expanded && <div className="space-y-4 border-t border-border p-4">
      <div className="relative max-w-md">
        <Search className="absolute left-3 top-3 text-gray-400" size={16} />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search game, pack or serial..."
          className="w-full rounded-lg border px-10 py-2.5"
        />
      </div>

      <div className="overflow-x-auto">
        <table className="w-full">
          <thead className="border-b bg-gray-50">
            <tr>
              <th className="p-3 text-left">Status</th>
              <th className="p-3 text-left">Game</th>
              <th className="p-3 text-left">Pack #</th>
              <th className="p-3 text-left">Display Number</th>
              <th className="p-3 text-left">Serial</th>
              <th className="p-3 text-left">Reason</th>
              <th className="p-3 text-left">Marked Inactive</th>
              {canRestore && <th className="p-3 text-right">Action</th>}
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr>
                <td colSpan={canRestore ? 8 : 7} className="p-8 text-center text-gray-500">
                  No returned/inactive tickets found.
                </td>
              </tr>
            )}
            {filtered.map((pack) => {
              const reason = pack.activeRemovalReason ?? pack.removalReason ?? "RETURNED";
              const reasonText =
                pack.activeRemovalReasonText ??
                pack.removalReasonText ??
                "";
              const when =
                pack.activeRemovalReasonAt ??
                pack.removalReasonAt ??
                "";
              return (
                <tr key={pack.id} className="border-b">
                  <td className="p-3">
                    <span className="rounded-full bg-gray-100 px-2 py-1 text-xs font-semibold text-gray-700">
                      {pack.activeRemovalReversedAt
                        ? "RESTORED"
                        : pack.status === "ACTIVE"
                          ? pack.slot ? "ACTIVE · REASSIGNED" : "ACTIVE · UNASSIGNED"
                          : pack.status.replace(/_/g, " ")}
                    </span>
                  </td>
                  <td className="p-3">
                    <p className="font-medium">{pack.game.name}</p>
                    <p className="text-xs text-gray-500">Game #{pack.gameNumber ?? "—"}</p>
                  </td>
                  <td className="p-3 font-mono">{pack.packNumber ?? "—"}</td>
                  <td className="p-3">{formatTicketReturnDisplayNumber(pack.displayNumber)}</td>
                  <td className="p-3 font-mono text-xs">{pack.serialNumber}</td>
                  <td className="p-3">
                    <p className="font-medium">{reason}</p>
                    {reasonText && <p className="text-xs text-gray-500">{reasonText}</p>}
                  </td>
                  <td className="p-3 text-sm text-gray-600">
                    {when ? new Date(when).toLocaleString() : "—"}
                  </td>
                  {canRestore && <td className="p-3 text-right">
                    {pack.activeRemovalReason && !pack.activeRemovalReversedAt
                      ? <RestorePackAction pack={pack} slots={slots} />
                      : <span className="text-xs text-text-tertiary">—</span>}
                  </td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      </div>}
    </div>
  );
}
