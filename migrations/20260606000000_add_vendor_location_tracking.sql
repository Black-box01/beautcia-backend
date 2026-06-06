-- Migration: Add Vendor Location Tracking for Home Service Appointments
-- Date: 2026-06-06
-- Description: Captures vendor location when starting home service appointments for security

-- Add location tracking columns to Booking table
ALTER TABLE "Booking" 
ADD COLUMN IF NOT EXISTS "vendorStartLat" DOUBLE PRECISION,
ADD COLUMN IF NOT EXISTS "vendorStartLng" DOUBLE PRECISION,
ADD COLUMN IF NOT EXISTS "vendorStartAddress" TEXT,
ADD COLUMN IF NOT EXISTS "vendorStartCity" TEXT,
ADD COLUMN IF NOT EXISTS "vendorStartState" TEXT,
ADD COLUMN IF NOT EXISTS "vendorStartCountry" TEXT,
ADD COLUMN IF NOT EXISTS "vendorStartPostalCode" TEXT,
ADD COLUMN IF NOT EXISTS "vendorStartAccuracy" DOUBLE PRECISION;

-- Create indexes for location queries
CREATE INDEX IF NOT EXISTS "idx_booking_vendor_location" ON "Booking"("vendorStartLat", "vendorStartLng") 
  WHERE "vendorStartLat" IS NOT NULL;
CREATE INDEX IF NOT EXISTS "idx_booking_vendor_location_captured" ON "Booking"("vendorStartLat", "updatedAt") 
  WHERE "vendorStartLat" IS NOT NULL;

-- Verify the changes
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_name = 'Booking' 
  AND column_name IN ('vendorStartLat', 'vendorStartLng', 'vendorStartAddress', 'vendorStartCity', 'vendorStartState', 'vendorStartCountry', 'vendorStartPostalCode', 'vendorStartAccuracy')
ORDER BY column_name;
