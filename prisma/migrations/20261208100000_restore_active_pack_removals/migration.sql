ALTER TABLE "packs"
  ADD COLUMN "activeRemovalSourceSlotId" TEXT,
  ADD COLUMN "activeRemovalReversedAt" TIMESTAMP(3),
  ADD COLUMN "activeRemovalReversedById" TEXT;

CREATE INDEX "packs_store_active_removal_reversed_at_idx"
  ON "packs" ("storeId", "activeRemovalReversedAt");
