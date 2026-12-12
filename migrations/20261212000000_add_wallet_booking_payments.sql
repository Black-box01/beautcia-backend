-- Allow clients to pay for booking checkouts directly from their wallet
-- balance. Wallet payments are captured (held in escrow) immediately, so the
-- checkout records which instrument was used and the audit ledger can
-- distinguish wallet captures from Flutterwave captures.
BEGIN;

ALTER TABLE "BookingCheckout"
  ADD COLUMN IF NOT EXISTS "paymentMethod" TEXT NOT NULL DEFAULT 'flutterwave';

ALTER TABLE "BookingCheckout"
  DROP CONSTRAINT IF EXISTS "BookingCheckout_payment_method_check";
ALTER TABLE "BookingCheckout"
  ADD CONSTRAINT "BookingCheckout_payment_method_check"
  CHECK ("paymentMethod" IN ('flutterwave', 'wallet'));

ALTER TABLE "BookingPayment"
  DROP CONSTRAINT IF EXISTS "BookingPayment_kind_check";
ALTER TABLE "BookingPayment"
  ADD CONSTRAINT "BookingPayment_kind_check"
  CHECK ("kind" IN (
    'gateway_payment', 'wallet_payment', 'direct_payment',
    'gateway_refund', 'direct_refund', 'wallet_payout',
    'wallet_payout_reversal', 'fee_debt_accrued', 'fee_debt_offset',
    'refund_debt_accrued'
  ));

COMMIT;
