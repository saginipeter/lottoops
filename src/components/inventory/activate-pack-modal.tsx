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
  DialogClose,
} from "@/components/ui/dialog";
import { Panel } from "@/components/ui/panel";
import { InvoiceUpload } from "@/components/receive/invoice-upload";
import { isValidActivationNumber } from "@/lib/scanner-validation";

interface ActivatePackModalProps {
  pack: Pack | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  slots: Array<{ id: string; slotNumber: string; occupied: boolean }>;
}

export function ActivatePackModal({
  pack,
  isOpen,
  onClose,
  onSuccess,
  slots,
}: ActivatePackModalProps) {
  const [activationNumber, setActivationNumber] = useState("");
  const [activationReceiptPhoto, setActivationReceiptPhoto] = useState("");
  const [firstOrLastTicket, setFirstOrLastTicket] = useState<"FIRST" | "LAST">("FIRST");
  const [selectedSlotId, setSelectedSlotId] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const availableSlots = slots.filter((s) => !s.occupied);

  async function handleActivate() {
    try {
      setError("");

      if (!pack) {
        setError("No pack selected.");
        return;
      }

      if (!selectedSlotId) {
        setError("Please select a display.");
        return;
      }

      if (activationNumber && !isValidActivationNumber(activationNumber)) {
        setActivationNumber("");
        setError("Activation number must contain exactly 19 digits.");
        return;
      }

      setLoading(true);

      const res = await fetch("/api/packs/back-stock/activate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          packId: pack.id,
          slotId: selectedSlotId,
          activationNumber: activationNumber || undefined,
          activationReceiptPhoto: activationReceiptPhoto || undefined,
          firstOrLastTicket: firstOrLastTicket || undefined,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "Unable to activate pack.");
        return;
      }

      onSuccess();
      onClose();
      
      // Reset form
      setActivationNumber("");
      setActivationReceiptPhoto("");
      setFirstOrLastTicket("FIRST");
      setSelectedSlotId("");
    } catch (err) {
      console.error(err);
      setError("An error occurred while activating the pack.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="flex max-h-[calc(100dvh-1rem)] w-[calc(100vw-1rem)] max-w-3xl flex-col gap-3 overflow-hidden p-3 sm:max-h-[calc(100dvh-2rem)] sm:w-full sm:gap-4 sm:p-5">
        <DialogHeader className="shrink-0">
          <DialogTitle>Activate Pack</DialogTitle>
        </DialogHeader>

        {error && (
          <div className="flex gap-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">
            <AlertCircle size={18} className="flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid min-h-0 grid-cols-2 content-start gap-x-3 gap-y-3 sm:gap-x-4 sm:gap-y-4">
          {/* Pack Info */}
          {pack && (
            <Panel className="col-span-2 bg-gray-50 p-3">
              <div className="grid grid-cols-3 gap-2 sm:gap-4">
                <div>
                  <p className="text-xs text-gray-500">Serial #</p>
                  <p className="font-mono font-semibold">{pack.serialNumber}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500">Game #</p>
                  <p className="font-semibold">{pack.gameNumber || "—"}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500">Status</p>
                  <p className="font-semibold text-yellow-700">Back Stock</p>
                </div>
              </div>
            </Panel>
          )}

          {/* Activation Number */}
          <div className="col-span-2 sm:col-span-1">
            <label className="mb-1 block text-xs font-semibold sm:text-sm">
              Activation Number
            </label>
            <input
              type="text"
              value={activationNumber}
              onChange={(e) => setActivationNumber(e.target.value.replace(/\D/g, ""))}
              inputMode="numeric"
              pattern="[0-9]*"
              autoComplete="off"
              placeholder="Enter the 19-digit activation number."
              className="min-h-10 w-full rounded-md border px-3 py-2"
            />
            <p className="operator-guidance-hint mt-1 text-xs">Enter the 19-digit activation number.</p>
          </div>

          {/* Activation Receipt Photo */}
          <div className="col-span-2">
            <label className="mb-1 block text-xs font-semibold sm:text-sm">
              Activation Receipt Photo
            </label>
            <InvoiceUpload
              value={activationReceiptPhoto}
              title="Upload Activation Receipt Photo"
              previewAlt="Activation receipt photo"
              errorMessage="Failed to upload activation receipt photo."
              compact
              onChange={setActivationReceiptPhoto}
            />
          </div>

          {/* First or Last Ticket */}
          <div className="col-span-2 sm:col-span-1">
            <label className="mb-1 block text-xs font-semibold sm:text-sm">
              Ticket Tracking Order
            </label>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              <label className="flex items-center gap-2 text-xs sm:text-sm">
                <input
                  type="radio"
                  name="firstOrLast"
                  value="FIRST"
                  checked={firstOrLastTicket === "FIRST"}
                  onChange={() => setFirstOrLastTicket("FIRST")}
                  className="h-4 w-4"
                />
                <span className="text-sm">Track from First Ticket</span>
              </label>
              <label className="flex items-center gap-2 text-xs sm:text-sm">
                <input
                  type="radio"
                  name="firstOrLast"
                  value="LAST"
                  checked={firstOrLastTicket === "LAST"}
                  onChange={() => setFirstOrLastTicket("LAST")}
                  className="h-4 w-4"
                />
                <span className="text-sm">Track from Last Ticket</span>
              </label>
            </div>
          </div>

          {/* Display Selection */}
          <div className="col-span-2 sm:col-span-1">
            <label className="mb-1 block text-xs font-semibold sm:text-sm">
              Display # *
            </label>
            {availableSlots.length > 0 ? (
              <select
                value={selectedSlotId}
                onChange={(e) => setSelectedSlotId(e.target.value)}
                className="min-h-10 w-full rounded-md border px-3 py-2"
              >
                <option value="">Select a display...</option>
                {availableSlots.map((slot) => (
                  <option key={slot.id} value={slot.id}>
                    Display {slot.slotNumber}
                  </option>
                ))}
              </select>
            ) : (
                <div className="rounded-lg border border-red-200 bg-red-50 p-2 text-xs text-red-700">
                No available displays. Manage your display inventory first.
              </div>
            )}
          </div>
        </div>

        <div className="flex shrink-0 justify-end gap-2 border-t border-border pt-3 sm:gap-3 sm:pt-4">
          <DialogClose asChild>
            <Button variant="secondary">Cancel</Button>
          </DialogClose>
          <Button
            onClick={handleActivate}
            disabled={loading || !selectedSlotId}
          >
            {loading && <Loader2 size={16} className="mr-2 animate-spin" />}
            Activate Pack
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
