-- Add a vendor-level toggle to enable/disable part (installment) payment for the
-- business's services. When enabled, clients see part payment options (25/50/100%)
-- when booking; when disabled, clients can only pay in full (100%).
-- Non-destructive: uses ADD COLUMN IF NOT EXISTS and does not touch any existing
-- schema, data, or database functions.
BEGIN;

ALTER TABLE "Business"
  ADD COLUMN IF NOT EXISTS "partPaymentEnabled" BOOLEAN NOT NULL DEFAULT FALSE;

COMMENT ON COLUMN "Business"."partPaymentEnabled" IS
  'When true, clients are offered part/installment payment plans (25/50/100%) when booking this business. When false, clients can only pay in full (100%).';

COMMIT;
