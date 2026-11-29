-- Persist the company profit percentage and snapshot it on each booking.
BEGIN;

CREATE TABLE IF NOT EXISTS "PlatformSetting" (
  "id" TEXT PRIMARY KEY DEFAULT 'platform',
  "companyProfitPercentage" NUMERIC(5, 2) NOT NULL DEFAULT 10,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  CONSTRAINT "PlatformSetting_profit_percentage_range"
    CHECK ("companyProfitPercentage" >= 0 AND "companyProfitPercentage" <= 100)
);

INSERT INTO "PlatformSetting" ("id", "companyProfitPercentage")
VALUES ('platform', 10)
ON CONFLICT ("id") DO NOTHING;

ALTER TABLE "Booking"
  ADD COLUMN IF NOT EXISTS "platformFeeRate" NUMERIC(5, 2) NOT NULL DEFAULT 10,
  ADD COLUMN IF NOT EXISTS "platformFeeAmount" REAL,
  ADD COLUMN IF NOT EXISTS "businessPaymentAmount" REAL;

ALTER TABLE "Booking" DROP CONSTRAINT IF EXISTS "Booking_platform_fee_rate_range";
ALTER TABLE "Booking"
  ADD CONSTRAINT "Booking_platform_fee_rate_range"
  CHECK ("platformFeeRate" >= 0 AND "platformFeeRate" <= 100);

UPDATE "Booking"
SET "platformFeeRate" = 10
WHERE "platformFeeRate" IS NULL;

-- Reconstruct historical settlement amounts without changing wallet balances.
-- The first three paid bookings for each business remain commission-free.
WITH priced_bookings AS (
  SELECT
    b.id,
    b."businessId",
    CASE
      WHEN LOWER(COALESCE(b.notes, '')) LIKE '%home%'
        AND b."serviceHomeServicePrice" IS NOT NULL
        THEN b."serviceHomeServicePrice"
      WHEN (
        LOWER(COALESCE(b.notes, '')) LIKE '%on-site%'
        OR LOWER(COALESCE(b.notes, '')) LIKE '%onsite%'
        OR LOWER(COALESCE(b.notes, '')) LIKE '%office%'
      ) AND b."serviceOnSitePrice" IS NOT NULL
        THEN b."serviceOnSitePrice"
      ELSE b."servicePrice"
    END AS "effectivePrice"
  FROM "Booking" b
  WHERE b.status IN ('completed', 'paid')
    AND b."paymentStatus" = 'paid_to_business'
), ranked_bookings AS (
  SELECT
    p.*,
    ROW_NUMBER() OVER (
      PARTITION BY p."businessId"
      ORDER BY COALESCE(b."actualEndTime", b."updatedAt", b."createdAt", b.date), p.id
    ) AS "settlementOrder"
  FROM priced_bookings p
  JOIN "Booking" b ON b.id = p.id
), historical_settlements AS (
  SELECT
    id,
    CASE WHEN "settlementOrder" <= 3 THEN 0
         ELSE ROUND((ROUND("effectivePrice"::numeric, 2) * 10 / 100)::numeric, 2)
    END AS "feeAmount",
    "effectivePrice"
  FROM ranked_bookings
  WHERE "effectivePrice" IS NOT NULL
)
UPDATE "Booking" b
SET
  "platformFeeAmount" = COALESCE(b."platformFeeAmount", h."feeAmount"),
  "businessPaymentAmount" = COALESCE(
    b."businessPaymentAmount",
    ROUND(
      ROUND(h."effectivePrice"::numeric, 2)
      - COALESCE(b."platformFeeAmount"::numeric, h."feeAmount"::numeric),
      2
    )::real
  )
FROM historical_settlements h
WHERE b.id = h.id
  AND (b."platformFeeAmount" IS NULL OR b."businessPaymentAmount" IS NULL);

-- Preserve recorded refunds; fill only missing historical values. Business-declined
-- bookings receive full refunds, while client cancellations use the booked rate.
WITH refundable_bookings AS (
  SELECT
    b.*,
    CASE
      WHEN LOWER(COALESCE(b.notes, '')) LIKE '%home%'
        AND b."serviceHomeServicePrice" IS NOT NULL
        THEN b."serviceHomeServicePrice"
      WHEN (
        LOWER(COALESCE(b.notes, '')) LIKE '%on-site%'
        OR LOWER(COALESCE(b.notes, '')) LIKE '%onsite%'
        OR LOWER(COALESCE(b.notes, '')) LIKE '%office%'
      ) AND b."serviceOnSitePrice" IS NOT NULL
        THEN b."serviceOnSitePrice"
      ELSE b."servicePrice"
    END AS "effectivePrice"
  FROM "Booking" b
  WHERE b.status IN ('cancelled', 'rejected')
    AND b."paymentStatus" = 'held_in_escrow'
    AND b."refundProcessed" IS TRUE
)
UPDATE "Booking" b
SET
  "cancellationFee" = COALESCE(
    b."cancellationFee",
    CASE WHEN b.status = 'rejected' THEN 0
         ELSE ROUND((ROUND(r."effectivePrice"::numeric, 2) * b."platformFeeRate" / 100)::numeric, 2)
    END
  ),
  "refundAmount" = COALESCE(
    b."refundAmount",
    CASE WHEN b.status = 'rejected' THEN ROUND(r."effectivePrice"::numeric, 2)
         ELSE ROUND(
           ROUND(r."effectivePrice"::numeric, 2)
           - ROUND((ROUND(r."effectivePrice"::numeric, 2) * b."platformFeeRate" / 100)::numeric, 2),
           2
         )
    END
  ),
  "platformFeeAmount" = COALESCE(
    b."platformFeeAmount",
    CASE WHEN b.status = 'rejected' THEN 0
         ELSE ROUND((ROUND(r."effectivePrice"::numeric, 2) * b."platformFeeRate" / 100)::numeric, 2)
    END
  ),
  "businessPaymentAmount" = COALESCE(b."businessPaymentAmount", 0)
FROM refundable_bookings r
WHERE b.id = r.id
  AND r."effectivePrice" IS NOT NULL
  AND (
    b."cancellationFee" IS NULL
    OR b."refundAmount" IS NULL
    OR b."platformFeeAmount" IS NULL
    OR b."businessPaymentAmount" IS NULL
  );

COMMIT;
