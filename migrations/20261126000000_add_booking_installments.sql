-- Add grouped gateway checkouts, installment allocations, payment audit records,
-- and business fee debt. Historical wallet balances are intentionally unchanged.
BEGIN;

ALTER TABLE "Business"
  ADD COLUMN IF NOT EXISTS "feeDebtBalance" NUMERIC(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "paidBookingCount" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "Booking"
  ADD COLUMN IF NOT EXISTS "checkoutId" TEXT,
  ADD COLUMN IF NOT EXISTS "recurringRequestId" TEXT,
  ADD COLUMN IF NOT EXISTS "paymentPlanPercentage" INTEGER NOT NULL DEFAULT 100,
  ADD COLUMN IF NOT EXISTS "paymentChannel" TEXT NOT NULL DEFAULT 'legacy',
  ADD COLUMN IF NOT EXISTS "requiresDirectPayment" BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS "upfrontAmount" NUMERIC(12, 2),
  ADD COLUMN IF NOT EXISTS "directPaymentAmount" NUMERIC(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "totalRecordedPayment" NUMERIC(12, 2),
  ADD COLUMN IF NOT EXISTS "outstandingAmount" NUMERIC(12, 2),
  ADD COLUMN IF NOT EXISTS "platformFeeShortfallAmount" NUMERIC(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "gatewayRefundAmount" NUMERIC(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "directRefundDueAmount" NUMERIC(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "directRefundRecordedAmount" NUMERIC(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "settledAt" TIMESTAMPTZ(6);

CREATE TABLE IF NOT EXISTS "BookingCheckout" (
  "id" TEXT PRIMARY KEY DEFAULT 'checkout_' || gen_random_uuid(),
  "clientId" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'awaiting_payment',
  "planPercentage" INTEGER NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'NGN',
  "totalAmount" NUMERIC(12, 2) NOT NULL,
  "upfrontAmount" NUMERIC(12, 2) NOT NULL,
  "gatewayReference" TEXT NOT NULL UNIQUE,
  "gatewayTransactionId" TEXT UNIQUE,
  "idempotencyKey" TEXT NOT NULL,
  "requestHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMPTZ(6) NOT NULL,
  "verifiedAt" TIMESTAMPTZ(6),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  CONSTRAINT "BookingCheckout_client_fkey"
    FOREIGN KEY ("clientId") REFERENCES "User"("id") ON DELETE CASCADE,
  CONSTRAINT "BookingCheckout_plan_percentage_check"
    CHECK ("planPercentage" IN (25, 50, 100)),
  CONSTRAINT "BookingCheckout_status_check"
    CHECK ("status" IN (
      'awaiting_payment', 'paid', 'expired', 'failed',
      'partially_refunded', 'refunded'
    )),
  CONSTRAINT "BookingCheckout_amounts_check"
    CHECK (
      "totalAmount" >= 0
      AND "upfrontAmount" >= 0
      AND "upfrontAmount" <= "totalAmount"
    ),
  CONSTRAINT "BookingCheckout_client_idempotency_key"
    UNIQUE ("clientId", "idempotencyKey")
);

CREATE TABLE IF NOT EXISTS "BookingPayment" (
  "id" TEXT PRIMARY KEY DEFAULT 'booking_payment_' || gen_random_uuid(),
  "bookingId" TEXT NOT NULL,
  "checkoutId" TEXT,
  "businessId" TEXT,
  "kind" TEXT NOT NULL,
  "amount" NUMERIC(12, 2) NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'NGN',
  "method" TEXT,
  "status" TEXT NOT NULL DEFAULT 'completed',
  "providerReference" TEXT,
  "idempotencyKey" TEXT UNIQUE,
  "recordedByUserId" TEXT,
  "metadata" JSONB,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  CONSTRAINT "BookingPayment_booking_fkey"
    FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE,
  CONSTRAINT "BookingPayment_checkout_fkey"
    FOREIGN KEY ("checkoutId") REFERENCES "BookingCheckout"("id") ON DELETE SET NULL,
  CONSTRAINT "BookingPayment_business_fkey"
    FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE SET NULL,
  CONSTRAINT "BookingPayment_recorded_by_fkey"
    FOREIGN KEY ("recordedByUserId") REFERENCES "User"("id") ON DELETE SET NULL,
  CONSTRAINT "BookingPayment_kind_check"
    CHECK ("kind" IN (
      'gateway_payment', 'direct_payment', 'gateway_refund', 'direct_refund',
      'wallet_payout', 'wallet_payout_reversal', 'fee_debt_accrued',
      'fee_debt_offset', 'refund_debt_accrued'
    )),
  CONSTRAINT "BookingPayment_status_check"
    CHECK ("status" IN ('pending', 'processing', 'completed', 'failed', 'reversed')),
  CONSTRAINT "BookingPayment_amount_check" CHECK ("amount" > 0),
  CONSTRAINT "BookingPayment_booking_kind_provider_key"
    UNIQUE ("bookingId", "kind", "providerReference")
);

ALTER TABLE "Booking"
  DROP CONSTRAINT IF EXISTS "Booking_recurring_request_fkey";
ALTER TABLE "Booking"
  ADD CONSTRAINT "Booking_recurring_request_fkey"
  FOREIGN KEY ("recurringRequestId") REFERENCES "RecurringAppointmentRequest"("id") ON DELETE SET NULL;

ALTER TABLE "Booking"
  DROP CONSTRAINT IF EXISTS "Booking_checkout_fkey";
ALTER TABLE "Booking"
  ADD CONSTRAINT "Booking_checkout_fkey"
  FOREIGN KEY ("checkoutId") REFERENCES "BookingCheckout"("id") ON DELETE SET NULL;

ALTER TABLE "Booking"
  DROP CONSTRAINT IF EXISTS "Booking_installment_plan_check";
ALTER TABLE "Booking"
  ADD CONSTRAINT "Booking_installment_plan_check"
  CHECK ("paymentPlanPercentage" IN (25, 50, 100));

ALTER TABLE "Booking"
  DROP CONSTRAINT IF EXISTS "Booking_installment_amounts_check";
ALTER TABLE "Booking"
  ADD CONSTRAINT "Booking_installment_amounts_check"
  CHECK (
    ("upfrontAmount" IS NULL OR "upfrontAmount" >= 0)
    AND "directPaymentAmount" >= 0
    AND ("totalRecordedPayment" IS NULL OR "totalRecordedPayment" >= 0)
    AND ("outstandingAmount" IS NULL OR "outstandingAmount" >= 0)
    AND "platformFeeShortfallAmount" >= 0
    AND "gatewayRefundAmount" >= 0
    AND "directRefundDueAmount" >= 0
    AND "directRefundRecordedAmount" >= 0
    AND "directRefundRecordedAmount" <= "directRefundDueAmount"
  );

UPDATE "Business" bus
SET "paidBookingCount" = counts.count
FROM (
  SELECT "businessId", COUNT(*)::integer AS count
  FROM "Booking"
  WHERE status IN ('completed', 'paid')
    AND "paymentStatus" = 'paid_to_business'
  GROUP BY "businessId"
) counts
WHERE bus.id = counts."businessId";

ALTER TABLE "Business"
  DROP CONSTRAINT IF EXISTS "Business_fee_debt_nonnegative";
ALTER TABLE "Business"
  ADD CONSTRAINT "Business_fee_debt_nonnegative"
  CHECK ("feeDebtBalance" >= 0);

UPDATE "Booking"
SET "paymentPlanPercentage" = 100,
    "paymentChannel" = 'legacy',
    "requiresDirectPayment" = FALSE,
    "platformFeeShortfallAmount" = 0,
    "gatewayRefundAmount" = 0,
    "directRefundDueAmount" = 0,
    "directRefundRecordedAmount" = 0
WHERE "paymentPlanPercentage" IS NULL
   OR "paymentChannel" IS NULL
   OR "requiresDirectPayment" IS NULL;

-- Established legacy escrow/payout rows represent full collection. Keep their
-- upfront/direct split unknown, but make total/outstanding reporting accurate.
WITH legacy_priced AS (
  SELECT
    b.id,
    CASE
      WHEN LOWER(COALESCE(b.notes, '')) LIKE '%home%'
        AND b."serviceHomeServicePrice" IS NOT NULL
        THEN ROUND(b."serviceHomeServicePrice"::numeric, 2)
      WHEN (
        LOWER(COALESCE(b.notes, '')) LIKE '%on-site%'
        OR LOWER(COALESCE(b.notes, '')) LIKE '%onsite%'
        OR LOWER(COALESCE(b.notes, '')) LIKE '%office%'
      ) AND b."serviceOnSitePrice" IS NOT NULL
        THEN ROUND(b."serviceOnSitePrice"::numeric, 2)
      WHEN b."servicePrice" IS NOT NULL
        THEN ROUND(b."servicePrice"::numeric, 2)
      ELSE NULL
    END AS "effectivePrice"
  FROM "Booking" b
  WHERE b."paymentStatus" IN ('held_in_escrow', 'paid_to_business')
)
UPDATE "Booking" b
SET "totalRecordedPayment" = COALESCE(b."totalRecordedPayment", p."effectivePrice"),
    "outstandingAmount" = COALESCE(b."outstandingAmount", 0)
FROM legacy_priced p
WHERE b.id = p.id
  AND p."effectivePrice" IS NOT NULL;

CREATE INDEX IF NOT EXISTS "idx_booking_checkout"
  ON "Booking" ("checkoutId");
CREATE UNIQUE INDEX IF NOT EXISTS "idx_booking_recurring_request_unique"
  ON "Booking" ("recurringRequestId") WHERE "recurringRequestId" IS NOT NULL;
CREATE INDEX IF NOT EXISTS "idx_booking_installment_balance"
  ON "Booking" ("paymentStatus", "requiresDirectPayment", "date");
CREATE INDEX IF NOT EXISTS "idx_booking_checkout_status"
  ON "BookingCheckout" ("status", "expiresAt");
CREATE INDEX IF NOT EXISTS "idx_booking_checkout_client"
  ON "BookingCheckout" ("clientId", "createdAt");
CREATE INDEX IF NOT EXISTS "idx_booking_payment_booking"
  ON "BookingPayment" ("bookingId", "createdAt");
CREATE INDEX IF NOT EXISTS "idx_booking_payment_checkout"
  ON "BookingPayment" ("checkoutId");
CREATE INDEX IF NOT EXISTS "idx_booking_payment_business"
  ON "BookingPayment" ("businessId", "createdAt");
CREATE INDEX IF NOT EXISTS "idx_booking_payment_status"
  ON "BookingPayment" ("kind", "status", "createdAt");

COMMIT;
