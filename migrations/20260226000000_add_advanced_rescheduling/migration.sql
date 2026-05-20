-- ============================================
-- ADVANCED RESCHEDULING & CONFIRMATION SYSTEM
-- ============================================
-- This migration adds comprehensive rescheduling functionality including:
-- 1. Appointment confirmation tracking (held/not held)
-- 2. Rescheduling proposal/acceptance workflow
-- 3. Vendor acceptance tracking
-- 4. Post-appointment confirmation system
-- ============================================

-- Add new columns to Booking table for rescheduling workflow
ALTER TABLE "Booking" 
ADD COLUMN IF NOT EXISTS "vendorAccepted" BOOLEAN DEFAULT false,
ADD COLUMN IF NOT EXISTS "vendorAcceptedAt" TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS "rescheduleProposedDate" TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS "rescheduleProposedBy" VARCHAR,
ADD COLUMN IF NOT EXISTS "rescheduleProposalStatus" VARCHAR DEFAULT 'none',
ADD COLUMN IF NOT EXISTS "rescheduleProposalSentAt" TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS "rescheduleResponseDeadline" TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS "appointmentHeld" BOOLEAN,
ADD COLUMN IF NOT EXISTS "appointmentHeldConfirmedBy" VARCHAR,
ADD COLUMN IF NOT EXISTS "appointmentHeldConfirmedAt" TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS "confirmationRequestSentAt" TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS "confirmationResponseDeadline" TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS "autoRefundProcessed" BOOLEAN DEFAULT false,
ADD COLUMN IF NOT EXISTS "autoRefundAmount" FLOAT,
ADD COLUMN IF NOT EXISTS "serviceFeeDeducted" FLOAT,
ADD COLUMN IF NOT EXISTS "cancellationReason" TEXT,
ADD COLUMN IF NOT EXISTS "rescheduleHistory" JSONB DEFAULT '[]';

-- Add indexes for performance
CREATE INDEX IF NOT EXISTS "idx_booking_vendor_accepted" ON "Booking"("vendorAccepted");
CREATE INDEX IF NOT EXISTS "idx_booking_reschedule_proposal_status" ON "Booking"("rescheduleProposalStatus");
CREATE INDEX IF NOT EXISTS "idx_booking_appointment_held" ON "Booking"("appointmentHeld");
CREATE INDEX IF NOT EXISTS "idx_booking_confirmation_deadline" ON "Booking"("confirmationResponseDeadline");

-- Add comments for documentation
COMMENT ON COLUMN "Booking"."vendorAccepted" IS 'Whether vendor has accepted the booking';
COMMENT ON COLUMN "Booking"."vendorAcceptedAt" IS 'Timestamp when vendor accepted the booking';
COMMENT ON COLUMN "Booking"."rescheduleProposedDate" IS 'New date/time proposed for rescheduling';
COMMENT ON COLUMN "Booking"."rescheduleProposedBy" IS 'Who proposed the reschedule (client or vendor)';
COMMENT ON COLUMN "Booking"."rescheduleProposalStatus" IS 'Status: none, pending, accepted, rejected, counter-proposed';
COMMENT ON COLUMN "Booking"."rescheduleProposalSentAt" IS 'When reschedule proposal was sent';
COMMENT ON COLUMN "Booking"."rescheduleResponseDeadline" IS 'Deadline for responding to reschedule proposal (72 hours)';
COMMENT ON COLUMN "Booking"."appointmentHeld" IS 'Whether the appointment actually took place';
COMMENT ON COLUMN "Booking"."appointmentHeldConfirmedBy" IS 'Who confirmed if appointment held (client/vendor)';
COMMENT ON COLUMN "Booking"."appointmentHeldConfirmedAt" IS 'When appointment held was confirmed';
COMMENT ON COLUMN "Booking"."confirmationRequestSentAt" IS 'When confirmation request was sent (2 hours after appointment)';
COMMENT ON COLUMN "Booking"."confirmationResponseDeadline" IS 'Deadline for responding to confirmation (2 hours)';
COMMENT ON COLUMN "Booking"."autoRefundProcessed" IS 'Whether automatic refund was processed after 72 hours';
COMMENT ON COLUMN "Booking"."autoRefundAmount" IS 'Amount refunded to client';
COMMENT ON COLUMN "Booking"."serviceFeeDeducted" IS 'Service fee deducted from refund';
COMMENT ON COLUMN "Booking"."rescheduleHistory" IS 'JSON array tracking all reschedule attempts';
