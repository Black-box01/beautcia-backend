-- Track when the platform-held upfront portion of an installment booking has
-- been released to the business wallet. The direct balance collected by the
-- vendor is recorded separately and must not release the upfront twice.
BEGIN;

ALTER TABLE "Booking"
  ADD COLUMN IF NOT EXISTS "upfrontSettledAt" TIMESTAMPTZ(6);

CREATE INDEX IF NOT EXISTS "idx_booking_upfront_settlement"
  ON "Booking" ("status", "paymentStatus", "upfrontSettledAt")
  WHERE "requiresDirectPayment" = TRUE;

COMMIT;
