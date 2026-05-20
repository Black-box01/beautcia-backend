-- ============================================
-- LATENESS FEE DURATION MIGRATION
-- ============================================
-- This migration adds latenessFeeDuration to the Business table
-- Vendors can set the duration interval for cumulative late fees
-- Example: Every 10 minutes late = ₦2000 fee
-- ============================================

-- Add lateness fee duration column to Business table (in minutes)
ALTER TABLE "Business" 
ADD COLUMN IF NOT EXISTS "latenessFeeDuration" INTEGER DEFAULT 10;

-- Add comment for documentation
COMMENT ON COLUMN "Business"."latenessFeeDuration" IS 'Duration in minutes for each lateness fee interval (e.g., 10 = fee charged every 10 minutes late)';

-- Create index for faster queries (optional)
CREATE INDEX IF NOT EXISTS "idx_business_lateness_fee_duration" ON "Business"("latenessFeeDuration");
