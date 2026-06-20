-- Migration: Add price tracking columns to Booking table
-- Date: 2026-04-24
-- Purpose: Store service prices at time of booking for accurate revenue tracking

-- Add price columns to Booking table
ALTER TABLE "Booking" 
ADD COLUMN IF NOT EXISTS "servicePrice" DECIMAL(10,2),
ADD COLUMN IF NOT EXISTS "serviceHomeServicePrice" DECIMAL(10,2),
ADD COLUMN IF NOT EXISTS "serviceOnSitePrice" DECIMAL(10,2);

-- Backfill existing bookings with current service prices
UPDATE "Booking" b
SET 
  "servicePrice" = s.price,
  "serviceHomeServicePrice" = s."homeServicePrice",
  "serviceOnSitePrice" = s."onSitePrice"
FROM "Service" s
WHERE b."serviceId" = s.id
  AND b."servicePrice" IS NULL;

-- Create index for better query performance
CREATE INDEX IF NOT EXISTS idx_booking_service_price ON "Booking"("servicePrice");
