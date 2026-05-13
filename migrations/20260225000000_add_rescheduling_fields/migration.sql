-- Add rescheduling fields to Booking table
ALTER TABLE "Booking" 
ADD COLUMN "rescheduledFrom" TIMESTAMPTZ(6),
ADD COLUMN "isRescheduled" BOOLEAN DEFAULT false,
ADD COLUMN "rescheduleCount" INTEGER DEFAULT 0,
ADD COLUMN "lastRescheduledAt" TIMESTAMPTZ(6);

-- Add comments for documentation
COMMENT ON COLUMN "Booking"."rescheduledFrom" IS 'Original appointment date before rescheduling';
COMMENT ON COLUMN "Booking"."isRescheduled" IS 'Flag indicating if appointment was rescheduled';
COMMENT ON COLUMN "Booking"."rescheduleCount" IS 'Number of times appointment has been rescheduled';
COMMENT ON COLUMN "Booking"."lastRescheduledAt" IS 'Timestamp of last reschedule';

-- Create indexes for querying rescheduled appointments
CREATE INDEX "idx_booking_rescheduled" ON "Booking"("isRescheduled");
CREATE INDEX "idx_booking_rescheduled_from" ON "Booking"("rescheduledFrom");
