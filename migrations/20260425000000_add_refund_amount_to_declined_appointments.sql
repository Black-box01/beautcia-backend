-- Add refundAmount column to DeclinedAppointment table
ALTER TABLE "DeclinedAppointment" 
ADD COLUMN IF NOT EXISTS "refundAmount" DECIMAL(10,2) DEFAULT 0;

-- Add comment to explain the column
COMMENT ON COLUMN "DeclinedAppointment"."refundAmount" IS 'Amount refunded to client when appointment was declined';
