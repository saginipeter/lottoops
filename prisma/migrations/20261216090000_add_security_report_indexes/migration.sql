-- Security reports read authoritative scan and login session timestamps.
-- These indexes keep date-filtered manager reports fast as stores accumulate history.
ALTER TABLE "login_sessions"
  ADD COLUMN IF NOT EXISTS ended_reason TEXT;

CREATE INDEX IF NOT EXISTS "live_scan_events_store_scanned_at_idx"
  ON "live_scan_events" (store_id, scanned_at DESC);

CREATE INDEX IF NOT EXISTS "login_sessions_store_signed_in_at_idx"
  ON "login_sessions" (store_id, signed_in_at DESC);

CREATE INDEX IF NOT EXISTS "login_sessions_store_ended_at_idx"
  ON "login_sessions" (store_id, ended_at DESC);
