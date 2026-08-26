-- ============================================================================
-- Migration: Add Client Location Tracking for Dispute Resolution
-- Date: 2026-08-26
-- Description: Captures client GPS location when clients share their location
--              for appointment dispute resolution. Mirrors vendor location tracking.
-- 
-- SAFETY: All operations use IF NOT EXISTS — safe to run multiple times.
--         No existing data is modified. No columns are dropped or altered.
-- ============================================================================

-- Step 1: Add client location columns to Booking table
-- All columns are nullable (no NOT NULL) so no existing rows are affected
ALTER TABLE "Booking" 
ADD COLUMN IF NOT EXISTS "clientStartLat" DOUBLE PRECISION,
ADD COLUMN IF NOT EXISTS "clientStartLng" DOUBLE PRECISION,
ADD COLUMN IF NOT EXISTS "clientStartAddress" TEXT,
ADD COLUMN IF NOT EXISTS "clientStartCity" TEXT,
ADD COLUMN IF NOT EXISTS "clientStartState" TEXT,
ADD COLUMN IF NOT EXISTS "clientStartCountry" TEXT,
ADD COLUMN IF NOT EXISTS "clientStartPostalCode" TEXT,
ADD COLUMN IF NOT EXISTS "clientStartAccuracy" DOUBLE PRECISION,
ADD COLUMN IF NOT EXISTS "clientLocationCapturedAt" TIMESTAMPTZ;

-- Step 2: Create partial indexes for client location queries
-- Partial indexes (WHERE ... IS NOT NULL) keep index size small
-- Only indexes rows that actually have client location data
CREATE INDEX IF NOT EXISTS "idx_booking_client_location" 
  ON "Booking"("clientStartLat", "clientStartLng") 
  WHERE "clientStartLat" IS NOT NULL;

CREATE INDEX IF NOT EXISTS "idx_booking_client_location_captured" 
  ON "Booking"("clientLocationCapturedAt") 
  WHERE "clientLocationCapturedAt" IS NOT NULL;

-- Step 3: Verify all columns were added successfully
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_name = 'Booking' 
  AND column_name IN (
    'clientStartLat', 
    'clientStartLng', 
    'clientStartAddress', 
    'clientStartCity', 
    'clientStartState', 
    'clientStartCountry', 
    'clientStartPostalCode', 
    'clientStartAccuracy', 
    'clientLocationCapturedAt'
  )
ORDER BY column_name;

-- Step 4: Verify indexes were created
SELECT indexname, tablename 
FROM pg_indexes 
WHERE tablename = 'Booking' 
  AND indexname LIKE 'idx_booking_client_location%'
ORDER BY indexname;
