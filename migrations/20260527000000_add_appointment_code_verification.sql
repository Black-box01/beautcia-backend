-- Migration: Add Appointment Code Verification System
-- Date: 2026-05-27
-- Description: Adds appointment code verification fields and indexes to Booking table

-- Add new columns to Booking table
ALTER TABLE "Booking" 
ADD COLUMN IF NOT EXISTS "appointmentCode" VARCHAR(6) UNIQUE,
ADD COLUMN IF NOT EXISTS "codeVerifiedAt" TIMESTAMPTZ(6),
ADD COLUMN IF NOT EXISTS "appointmentStartedAt" TIMESTAMPTZ(6),
ADD COLUMN IF NOT EXISTS "actualEndTime" TIMESTAMPTZ(6),
ADD COLUMN IF NOT EXISTS "autoCompletionChecked" BOOLEAN DEFAULT false;

-- Create indexes for better query performance
CREATE INDEX IF NOT EXISTS "idx_booking_code_verified" ON "Booking"("codeVerifiedAt");
CREATE INDEX IF NOT EXISTS "idx_booking_auto_completion" ON "Booking"("autoCompletionChecked", "status");
CREATE INDEX IF NOT EXISTS "idx_booking_appointment_code" ON "Booking"("appointmentCode");

-- Add comment to status column to document new values
COMMENT ON COLUMN "Booking".status IS 'pending, confirmed, in-progress, completed, cancelled, no-show';

-- Verify the changes
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_name = 'Booking' 
  AND column_name IN ('appointmentCode', 'codeVerifiedAt', 'appointmentStartedAt', 'actualEndTime', 'autoCompletionChecked')
ORDER BY column_name;
