"use client";

import { useState } from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import type { Pack } from "@prisma/client";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Panel } from "@/components/ui/panel";

type PackForRemoval = Pack & {
  game?: { name?: string };
  slot?: { slotNumber?: string } | null;
};

interface RemoveActivePackModalProps {
  pack: PackForRemoval | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  slots: Array<{ id: string; slotNumber: string; occupied: boolean }>;
}

export function RemoveActivePackModal({
  pack,
  isOpen,
  onClose,
  onSuccess,
  slots,
}: RemoveActivePackModalProps) {
  const [activeRemovalReason, setActiveRemovalReason] = useState<"STOLEN" | "RETURNED" | "REASSIGNED" | "OTHER" | "ACTIVATED_BY_MISTAKE">("RETURNED");
  const [activeRemovalReasonText, setActiveRemovalReasonText] = useState("");
  const [reassignToSlotId, setReassignToSlotId] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);

  const availableSlots = slots.filter((s) => !s.occupied);
  const reasonLabels = {
    STOLEN: "Stolen",
    RETURNED: "Returned to State",
    REASSIGNED: "Reassigned to another display",
    OTHER: "Other",
    ACTIVATED_BY_MISTAKE: "Returned to Back Stock (activated by mistake)",
  };

  function reviewRemoval() {
    setError("");
    if (!pack) {
      setError("No pack selected.");
      return;
    }
    if (activeRemovalReason === "REASSIGNED" && !reassignToSlotId) {
      setError("Please select a target display for reassignment.");
      return;
    }
    if (activeRemovalReason === "OTHER" && !activeRemovalReasonText.trim()) {
      setError("Please provide a reason for OTHER.");
      return;
    }
    setConfirming(true);
  }

  async function submitRemoval() {
    if (!pack) return;
    try {
      setError("");
      setLoading(true);
      const res = await fetch("/api/packs/active/remove", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          packId: pack.id,
          activeRemovalReason,
          activeRemovalReasonText: activeRemovalReasonText.trim() || undefined,
          reassignToSlotId: activeRemovalReason === "REASSIGNED" ? reassignToSlotId : undefined,
          destination: activeRemovalReason === "ACTIVATED_BY_MISTAKE" ? "BACK_STOCK" : undefined,
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(data.error || "Unable to remove pack.");
        setConfirming(false);
        return;
      }

      setConfirming(false);
      setActiveRemovalReason("RETURNED");
      setActiveRemovalReasonText("");
      setReassignToSlotId("");
      onClose();
      onSuccess();
    } catch (err) {
      console.error(err);
      setError("An error occurred while removing the pack.");
      setConfirming(false);
    } finally {
      setLoading(false);
    }
  }

  function closeModal() {
    if (loading) return;
    setConfirming(false);
    setError("");
    onClose();
  }

  const targetSlot = slots.find((slot) => slot.id === reassignToSlotId);

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) closeModal(); }}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{confirming ? "Confirm Pack Removal" : "Remove Active Pack"}</DialogTitle>
        </DialogHeader>

        {error && (
          <div className="flex gap-3 rounded-lg bg-red-50 p-4 text-sm text-red-700">
            <AlertCircle size={20} className="flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {pack && (
          <Panel className="bg-gray-50 p-4">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <div>
                <p className="text-xs text-gray-500">Pack #</p>
                <p className="font-mono font-semibold">{pack.packNumber ?? pack.serialNumber}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Serial #</p>
                <p className="font-mono font-semibold">{pack.serialNumber}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Game</p>
                <p className="font-semibold">{pack.game?.name ?? pack.gameNumber ?? "—"}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Current Display</p>
                <p className="font-semibold">{pack.slot?.slotNumber ? `Display ${pack.slot.slotNumber}` : "—"}</p>
              </div>
            </div>
          </Panel>
        )}

        {!confirming ? <div className="space-y-6">
          {/* Removal Reason */}
          <div>
            <label className="block text-sm font-medium mb-2">
              Reason for Removal *
            </label>
            <select
              value={activeRemovalReason}
              onChange={(event) => setActiveRemovalReason(event.target.value as typeof activeRemovalReason)}
              className="w-full rounded-lg border px-4 py-2"
            >
              <option value="RETURNED">Returned to State</option>
              <option value="STOLEN">Stolen</option>
              <option value="REASSIGNED">Reassign to Display</option>
              <option value="ACTIVATED_BY_MISTAKE">Return to Back Stock (activated by mistake)</option>
              <option value="OTHER">Other</option>
            </select>
          </div>

          {/* Reassignment Display Selection */}
          {activeRemovalReason === "REASSIGNED" && (
            <div>
              <label className="block text-sm font-medium mb-2">
                Reassign to Display # *
              </label>
              {availableSlots.length > 0 ? (
                <select
                  value={reassignToSlotId}
                  onChange={(e) => setReassignToSlotId(e.target.value)}
                  className="w-full rounded-lg border px-4 py-2"
                >
                  <option value="">Select a display...</option>
                  {availableSlots.map((slot) => (
                    <option key={slot.id} value={slot.id}>
                      Display {slot.slotNumber}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                  No available displays for reassignment.
                </div>
              )}
            </div>
          )}

          {/* Other Reason Text */}
          {activeRemovalReason === "OTHER" && (
            <div>
              <label className="block text-sm font-medium mb-2">
                Describe the reason *
              </label>
              <textarea
                value={activeRemovalReasonText}
                onChange={(e) => setActiveRemovalReasonText(e.target.value)}
                placeholder="Explain why this pack is being removed from display..."
                className="w-full rounded-lg border px-4 py-2"
                rows={3}
              />
            </div>
          )}
          <div className="flex justify-end gap-3 border-t pt-4">
            <Button variant="secondary" onClick={closeModal}>Cancel</Button>
            <Button onClick={reviewRemoval} variant="destructive">Review Removal</Button>
          </div>
        </div> : <div className="space-y-5">
          <p className="text-sm text-text-secondary">
            Please confirm you want to {activeRemovalReason === "ACTIVATED_BY_MISTAKE" ? "return" : activeRemovalReason === "REASSIGNED" ? "move" : "remove"} this pack.
            {activeRemovalReason === "REASSIGNED" ? (
              <> It will move from <strong>Display {pack?.slot?.slotNumber ?? "—"}</strong> to <strong>Display {targetSlot?.slotNumber ?? "—"}</strong>.</>
            ) : activeRemovalReason === "ACTIVATED_BY_MISTAKE" ? (
              <> It will be removed from <strong>Display {pack?.slot?.slotNumber ?? "—"}</strong> and restored to <strong>Back Stock</strong>. This will not be recorded as a vendor return or loss.</>
            ) : (
              <> Its reason will be recorded as <strong>{reasonLabels[activeRemovalReason]}</strong>{activeRemovalReason === "OTHER" ? `: ${activeRemovalReasonText.trim()}` : ""}.</>
            )}
          </p>
          <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            This changes active inventory. The change is submitted only when you confirm below.
          </p>
          <div className="flex justify-end gap-3 border-t pt-4">
            <Button variant="secondary" disabled={loading} onClick={() => setConfirming(false)}>Back</Button>
            <Button onClick={() => void submitRemoval()} disabled={loading} variant={activeRemovalReason === "ACTIVATED_BY_MISTAKE" ? "default" : "destructive"}>
              {loading && <Loader2 size={16} className="mr-2 animate-spin" />}
              {activeRemovalReason === "ACTIVATED_BY_MISTAKE" ? "Return to Back Stock" : "Confirm Removal"}
            </Button>
          </div>
        </div>}
      </DialogContent>
    </Dialog>
  );
}
