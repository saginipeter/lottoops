"use client";

import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type ReturnedPackActionRow = {
  id: string;
  status: string;
  serialNumber: string;
  packNumber?: string | null;
  activeRemovalReason?: string | null;
  activeRemovalSourceSlotId?: string | null;
  activeRemovalReversedAt?: string | Date | null;
  removalReason?: string | null;
  removalReasonText?: string | null;
  slot?: { id?: string; slotNumber: string } | null;
};

type DisplayOption = { id: string; slotNumber: string; occupied: boolean };

export function ReverseReturnedPackAction({
  pack,
  canRestoreActivePacks,
  canRestoreBackstockPacks,
  onSuccess,
}: {
  pack: ReturnedPackActionRow;
  canRestoreActivePacks: boolean;
  canRestoreBackstockPacks: boolean;
  onSuccess: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [slots, setSlots] = useState<DisplayOption[]>([]);
  const [slotsLoaded, setSlotsLoaded] = useState(false);
  const [slotId, setSlotId] = useState("");
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const restoresActivePack = Boolean(pack.activeRemovalReason);
  const allowed = pack.status === "RETURNED" && !pack.activeRemovalReversedAt && (
    restoresActivePack
      ? canRestoreActivePacks
      : Boolean(pack.removalReason) && canRestoreBackstockPacks
  );
  const availableSlots = slots.filter((slot) => !slot.occupied || slot.id === pack.slot?.id);
  const preferredSlotId = pack.activeRemovalSourceSlotId ?? "";
  const selectedSlotId = slotId || (availableSlots.some((slot) => slot.id === preferredSlotId) ? preferredSlotId : "");

  async function openDialog() {
    setError("");
    setOpen(true);
    if (!restoresActivePack || slotsLoaded || loadingSlots) return;
    try {
      setLoadingSlots(true);
      const response = await fetch("/api/display-slots", { cache: "no-store" });
      const data = await response.json().catch(() => null);
      if (!response.ok || !Array.isArray(data)) {
        throw new Error(data?.error ?? "Unable to load displays.");
      }
      setSlots(data.map((slot: { id: string; slotNumber: string; packId?: string | null }) => ({
        id: slot.id,
        slotNumber: slot.slotNumber,
        occupied: Boolean(slot.packId),
      })));
      setSlotsLoaded(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to load displays.");
    } finally {
      setLoadingSlots(false);
    }
  }

  async function reverseReturned() {
    if (restoresActivePack && !selectedSlotId) {
      setError("Choose an available display before restoring this pack.");
      return;
    }
    try {
      setLoading(true);
      setError("");
      const response = await fetch(
        restoresActivePack ? "/api/packs/active/restore" : "/api/packs/back-stock/restore",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(restoresActivePack ? { packId: pack.id, slotId: selectedSlotId } : { packId: pack.id }),
        },
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error ?? "Unable to reverse this returned pack.");
        return;
      }
      setOpen(false);
      onSuccess();
    } catch {
      setError("Unable to reverse this returned pack. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  if (!allowed) return <span className="text-text-tertiary">—</span>;

  return (
    <>
      <Button
        size="sm"
        variant="outline"
        className="min-h-9 border-[#087da8] text-[#087da8] hover:bg-[#e0f6fc]"
        onClick={() => void openDialog()}
      >
        <RotateCcw size={14} />
        Reverse Returned
      </Button>
      <Dialog open={open} onOpenChange={(next) => { if (!loading) setOpen(next); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reverse Returned Pack?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-text-secondary">
            This reverses the recorded <strong>{pack.activeRemovalReason ?? pack.removalReason}</strong> action for pack <strong>{pack.packNumber ?? pack.serialNumber}</strong>. Continue only if this pack is physically available.
            {restoresActivePack
              ? " It will be restored to active inventory on the selected display."
              : " It will be restored to back stock."}
          </p>
          {restoresActivePack && (
            <div className="space-y-2">
              <label htmlFor={`reverse-display-${pack.id}`} className="text-sm font-medium">Destination display</label>
              <select
                id={`reverse-display-${pack.id}`}
                value={selectedSlotId}
                onChange={(event) => setSlotId(event.target.value)}
                disabled={loadingSlots || loading}
                className="w-full rounded-lg border border-border bg-background px-3 py-2"
              >
                <option value="">Select a display</option>
                {availableSlots.map((slot) => (
                  <option key={slot.id} value={slot.id}>
                    Display {slot.slotNumber}{slot.id === preferredSlotId ? " (original display)" : ""}
                  </option>
                ))}
              </select>
              {loadingSlots && <p className="text-xs text-text-tertiary">Loading displays…</p>}
              {slotsLoaded && availableSlots.length === 0 && <p className="text-sm text-amber-700">No display is available. Free a display, then retry.</p>}
              {!slotsLoaded && !loadingSlots && error && (
                <Button variant="outline" size="sm" onClick={() => void openDialog()}>Retry loading displays</Button>
              )}
            </div>
          )}
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <div className="flex justify-end gap-2 border-t pt-4">
            <Button variant="secondary" disabled={loading} onClick={() => setOpen(false)}>Cancel</Button>
            <Button
              disabled={loading || loadingSlots || (restoresActivePack && (!slotsLoaded || !selectedSlotId))}
              onClick={() => void reverseReturned()}
            >
              {loading ? "Reversing…" : "Confirm Reversal"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
