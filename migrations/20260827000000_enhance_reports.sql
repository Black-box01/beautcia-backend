-- ============================================================
-- Migration: Enhance Report model for attachments and payment details
-- Date: 2026-08-27
-- Description: Add support for image attachments and payment/deposit
--              information on reports (client & vendor)
-- Safety: All columns use IF NOT EXISTS — safe to run on production
-- ============================================================

-- 1. Add attachments column (array of Cloudinary URLs)
ALTER TABLE "Report" ADD COLUMN IF NOT EXISTS "attachments" TEXT[] DEFAULT '{}';

-- 2. Add payment amount column (the amount the user is reporting about)
ALTER TABLE "Report" ADD COLUMN IF NOT EXISTS "paymentAmount" REAL;

-- 3. Add payment description column (details about the payment/deposit)
ALTER TABLE "Report" ADD COLUMN IF NOT EXISTS "paymentDescription" TEXT;

-- ============================================================
-- Verification queries
-- ============================================================

-- Verify all 3 columns exist
SELECT column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_name = 'Report'
  AND column_name IN ('attachments', 'paymentAmount', 'paymentDescription')
ORDER BY ordinal_position;

-- Count should return 3
SELECT COUNT(*) AS "new_columns_count"
FROM information_schema.columns
WHERE table_name = 'Report'
  AND column_name IN ('attachments', 'paymentAmount', 'paymentDescription');
