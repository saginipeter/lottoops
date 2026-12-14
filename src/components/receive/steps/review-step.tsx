"use client";

import { useState } from "react";
import Image from "next/image";
import { AlertTriangle, CheckCircle2, FileText } from "lucide-react";

import type {
  ShipmentState,
  PackWithGame,
} from "@/lib/types";

import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import { InlineGuidance } from "@/components/ui/inline-guidance";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import { ScannedPackTable } from "../scanned-pack-table";

interface ReviewStepProps {
  shipment: ShipmentState;
  packs: PackWithGame[];
  setShipment: React.Dispatch<React.SetStateAction<ShipmentState>>;
  updatePack: (pack: PackWithGame) => void;
  onOverrideApproved: () => void;
  overrideApproved?: boolean;

  nextStep: () => void;
  previousStep: () => void;
  onCancel: () => void;
}

export function ReviewStep({
  shipment,
  packs,
  setShipment,
  updatePack,
  onOverrideApproved,
  overrideApproved = false,
  nextStep,
  previousStep,
  onCancel,
}: ReviewStepProps) {
  const [overrideLoading, setOverrideLoading] = useState(false);
  const [overrideError, setOverrideError] = useState("");
  const [overrideDialogOpen, setOverrideDialogOpen] = useState(false);
  const [overrideReason, setOverrideReason] = useState("");
  const expected = shipment.expectedPacks ?? 0;
  const expectedRetailValue = Number(shipment.expectedRetailValue ?? 0);
  const scanned = packs.length;
  const remaining = expected - scanned;
  const scannedRetailValue = packs.reduce(
    (sum, pack) =>
      sum + Number(pack.ticketPrice ?? 0) * Number(pack.ticketQuantity ?? 0),
    0
  );
  const calculatedInventoryCost = Math.round(scannedRetailValue * 0.95 * 100) / 100;
  const inventoryCostMatches =
    expectedRetailValue > 0 &&
    Math.round(expectedRetailValue * 100) === Math.round(calculatedInventoryCost * 100);

  function requestOverride() {
    if (!shipment.id) return;
    setOverrideError("");
    setOverrideDialogOpen(true);
  }

  async function approveOverride() {
    const reason = overrideReason.trim();
    if (reason.length < 10) {
      setOverrideError("Enter a detailed reason of at least 10 characters.");
      return;
    }
    try {
      setOverrideLoading(true);
      setOverrideError("");
      const response = await fetch("/api/shipments/override", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ shipmentId: shipment.id, reason: reason.trim() }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setOverrideError(data?.error || "Unable to approve shipment override.");
        return;
      }
      setOverrideDialogOpen(false);
      setOverrideReason("");
      onOverrideApproved();
    } catch (error) {
      console.error("Unable to approve shipment override:", error);
      setOverrideError("Unable to approve shipment override.");
    } finally {
      setOverrideLoading(false);
    }
  }

  const duplicatePacks = packs.filter(
    (pack, index) =>
      packs.findIndex(
        (p) =>
          p.packNumber === pack.packNumber &&
          p.gameNumber === pack.gameNumber
      ) !== index
  );

  return (
    <div className="grid gap-4">
      <InlineGuidance title="Step 3 · Review Shipment">
        Review the scanned pack list, pack count, and invoice totals. Resolve any mismatch before you continue to confirmation.
      </InlineGuidance>

      <div className="space-y-4">

        {/* Shipment details */}
        <Panel className="p-5">

          <div className="mb-5 flex items-center gap-3">

            <FileText className="text-purple-700" />

            <div>

              <h2 className="text-xl font-semibold">
                Review shipment
              </h2>

                <p className="operator-guidance-hint">
                  Verify all shipment information before confirming.
              </p>

            </div>

          </div>

          <div className="grid gap-3 sm:grid-cols-2">

            <details className="sm:col-span-2 border border-border bg-muted/10 p-3">
              <summary className="cursor-pointer text-sm font-semibold text-text">View source documents</summary>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {/* Invoice information */}
            <div className="rounded-lg bg-blue-50 p-4 border border-blue-200">
              <h4 className="text-sm font-semibold text-blue-900 mb-3">Invoice Information</h4>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Info label="Order Number" value={shipment.invoiceNumber ?? ""} />
                <Info label="Status" value={shipment.status ?? ""} />
              </div>
              {shipment.invoicePhoto && (
                <div className="mt-3 flex h-24 items-center rounded border bg-white p-2">
                  <Image src={shipment.invoicePhoto} alt="Invoice" width={320} height={96} unoptimized className="h-full object-contain" />
                </div>
              )}
            </div>

            {/* Shipment confirmation */}
            <div className="rounded-lg bg-green-50 p-4 border border-green-200">
              <h4 className="text-sm font-semibold text-green-900 mb-3">Shipment Confirmation</h4>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Info label="Tracking Number" value={shipment.shipmentConfirmationNumber ?? ""} />
              </div>
              {shipment.confirmationReceiptPhoto && (
                <div className="mt-3 flex h-24 items-center rounded border bg-white p-2">
                  <Image src={shipment.confirmationReceiptPhoto} alt="Confirmation" width={320} height={96} unoptimized className="h-full object-contain" />
                </div>
              )}
            </div>
              </div>
            </details>

            {/* Summary */}
            <div className="grid grid-cols-3 gap-3">
              <Info label="Expected Packs" value={expected.toString()} />
              <Info label="Scanned Packs" value={scanned.toString()} />
              <Info label="Remaining" value={remaining.toString()} />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="rounded-xl border bg-gray-50 p-4">
                <span className="text-xs uppercase tracking-wide text-gray-500">Expected Inventory Cost</span>
                <input type="number" onWheel={(event) => event.currentTarget.blur()} min="0" step="0.01" value={expectedRetailValue || ""} onChange={(event) => setShipment((current) => ({ ...current, expectedRetailValue: Number(event.target.value) }))} className="mt-2 w-full border border-gray-300 bg-white px-3 py-2 font-semibold outline-none focus:border-emerald-600" />
                <span className="operator-guidance-hint mt-1 block">Enter the supplier cost; the system validates it against 95% of face value.</span>
              </label>
              <Info
                label="Calculated Cost (95%)"
                value={`$${calculatedInventoryCost.toFixed(2)}`}
              />
            </div>

          </div>

        </Panel>

        {/* Validation Results */}
        <Panel className="p-5">

          <h3 className="mb-5 text-lg font-semibold">
            Validation Results
          </h3>

          <ValidationItem
            success={remaining === 0}
            title="Shipment Count"
            description={
              remaining === 0
                ? "All expected packs have been scanned."
                : `${remaining} pack(s) still missing.`
            }
          />

          {(remaining !== 0 || !inventoryCostMatches) && (
            <div className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-4">
              <p className="text-sm font-semibold text-amber-900">Manager or Owner action required</p>
              <p className="mt-1 text-sm text-amber-800">A manager may approve this shipment discrepancy after reviewing the invoice and scanned packs.</p>
              <Button type="button" className="mt-3" variant="outline" onClick={requestOverride} disabled={overrideLoading}>
                {overrideLoading ? "Approving..." : "Approve Shipment Override"}
              </Button>
            </div>
          )}

          <ValidationItem
            success={duplicatePacks.length === 0}
            title="Duplicate Packs"
            description={
              duplicatePacks.length === 0
                ? "No duplicate packs detected."
                : `${duplicatePacks.length} duplicate pack(s) found.`
            }
          />

          <ValidationItem
            success={inventoryCostMatches}
            title="Inventory Cost Match"
            description={
              inventoryCostMatches
                ? "Entered inventory cost matches 95% of the scanned face value."
                : `Entered cost: $${expectedRetailValue.toFixed(2)}. Required 95% cost: $${calculatedInventoryCost.toFixed(2)}.`
            }
          />

        </Panel>

        {/* Pack Details */}
        <Panel className="p-4">
          <h3 className="mb-4 text-lg font-semibold">
            Scanned Packs
          </h3>
          <p className="text-sm text-gray-500 mb-4">
            Review all pack details: barcode, game, price, quantity, and image.
          </p>
        </Panel>

        <ScannedPackTable
          packs={packs}
          editable
          onUpdatePack={updatePack}
        />

      </div>

      <div className="flex flex-wrap gap-3 border-t border-border pt-4">

          <Button
            variant="secondary"
            className="min-w-40 flex-1"
            onClick={previousStep}
          >
            ← Back
          </Button>

          <Button variant="outline" className="min-w-40 flex-1" onClick={onCancel}>
            Cancel
          </Button>

          <Button
            className="min-w-56 flex-[2]"
            disabled={
              (!overrideApproved && remaining > 0) ||
              duplicatePacks.length > 0 ||
              (!overrideApproved && !inventoryCostMatches)
            }
            onClick={nextStep}
          >
            Next: Choose Destination →
          </Button>

      </div>

      <Dialog open={overrideDialogOpen} onOpenChange={(open) => {
        if (!overrideLoading) setOverrideDialogOpen(open);
      }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Approve shipment override</DialogTitle>
            <DialogDescription>
              <span className="operator-guidance-hint block">Enter a detailed reason for approving this shipment discrepancy. At least 10 characters are required.</span>
            </DialogDescription>
          </DialogHeader>
          <label className="grid gap-2 text-sm font-medium text-text" htmlFor="shipment-override-reason">
            Override reason
            <textarea
              id="shipment-override-reason"
              autoFocus
              rows={4}
              maxLength={1000}
              value={overrideReason}
              onChange={(event) => setOverrideReason(event.target.value)}
              placeholder="Explain the discrepancy and why it is approved"
              className="w-full resize-y rounded-md border border-border bg-surface px-3 py-2 font-normal outline-none focus:border-accent"
              disabled={overrideLoading}
            />
          </label>
          <p className="text-xs text-text-tertiary">{overrideReason.trim().length}/10 minimum characters</p>
          {overrideError && <p role="alert" className="text-sm text-red-700">{overrideError}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOverrideDialogOpen(false)} disabled={overrideLoading}>
              Cancel
            </Button>
            <Button type="button" onClick={() => void approveOverride()} disabled={overrideLoading || overrideReason.trim().length < 10}>
              {overrideLoading ? "Approving..." : "Approve Override"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
  );
}

/* ---------- Components ---------- */

function ValidationItem({
  success,
  title,
  description,
}: {
  success: boolean;
  title: string;
  description: string;
}) {
  return (
    <div
      className={`mb-4 rounded-xl border p-4 ${
        success
          ? "border-green-200 bg-green-50"
          : "border-yellow-300 bg-yellow-50"
      }`}
    >
      <div className="flex items-start gap-3">

        {success ? (
          <CheckCircle2
            className="mt-1 text-green-600"
            size={20}
          />
        ) : (
          <AlertTriangle
            className="mt-1 text-yellow-600"
            size={20}
          />
        )}

        <div>

          <div className="font-semibold">
            {title}
          </div>

          <div className="text-sm text-gray-600">
            {description}
          </div>

        </div>

      </div>

    </div>
  );
}

function Info({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-xl border bg-gray-50 p-4">

      <div className="text-xs uppercase tracking-wide text-gray-500">
        {label}
      </div>

      <div className="mt-2 font-semibold">
        {value}
      </div>

    </div>
  );
}
