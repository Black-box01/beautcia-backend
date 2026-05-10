-- ============================================
-- LATENESS FEE FEATURE MIGRATION
-- ============================================
-- This migration adds lateness fee configuration to the Business table
-- Vendors can set a fee for clients who are late to appointments
-- ============================================

-- Add lateness fee columns to Business table
ALTER TABLE "Business" 
ADD COLUMN IF NOT EXISTS "latenessFeeEnabled" BOOLEAN DEFAULT false,
ADD COLUMN IF NOT EXISTS "latenessFeeAmount" DECIMAL(10, 2) DEFAULT 0;

-- Add comments for documentation
COMMENT ON COLUMN "Business"."latenessFeeEnabled" IS 'Whether lateness fee is enabled for this business';
COMMENT ON COLUMN "Business"."latenessFeeAmount" IS 'The fee amount charged when a client is late (in the business currency)';

-- Create index for faster queries on enabled lateness fees (optional)
CREATE INDEX IF NOT EXISTS "idx_business_lateness_fee_enabled" ON "Business"("latenessFeeEnabled");

-- Verify the migration
DO $$
BEGIN
  -- Check if columns exist
  IF EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'Business' 
    AND column_name = 'latenessFeeEnabled'
  ) THEN
    RAISE NOTICE '✓ Column latenessFeeEnabled added successfully';
  ELSE
    RAISE EXCEPTION '✗ Failed to add latenessFeeEnabled column';
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'Business' 
    AND column_name = 'latenessFeeAmount'
  ) THEN
    RAISE NOTICE '✓ Column latenessFeeAmount added successfully';
  ELSE
    RAISE EXCEPTION '✗ Failed to add latenessFeeAmount column';
  END IF;

  -- Check if index exists
  IF EXISTS (
    SELECT 1 FROM pg_indexes 
    WHERE tablename = 'Business' 
    AND indexname = 'idx_business_lateness_fee_enabled'
  ) THEN
    RAISE NOTICE '✓ Index idx_business_lateness_fee_enabled created successfully';
  END IF;

  RAISE NOTICE '========================================';
  RAISE NOTICE 'LATENESS FEE MIGRATION COMPLETED';
  RAISE NOTICE '========================================';
  RAISE NOTICE 'New columns added to Business table:';
  RAISE NOTICE '  - latenessFeeEnabled (BOOLEAN, default: false)';
  RAISE NOTICE '  - latenessFeeAmount (DECIMAL, default: 0)';
  RAISE NOTICE '========================================';
END $$;
