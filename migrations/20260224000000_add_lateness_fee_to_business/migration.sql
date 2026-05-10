-- Add lateness fee configuration to Business table
-- This allows vendors to set a fee for clients who are late to appointments

ALTER TABLE "Business" 
ADD COLUMN IF NOT EXISTS "latenessFeeEnabled" BOOLEAN DEFAULT false,
ADD COLUMN IF NOT EXISTS "latenessFeeAmount" DECIMAL(10, 2) DEFAULT 0;

-- Add comments for documentation
COMMENT ON COLUMN "Business"."latenessFeeEnabled" IS 'Whether lateness fee is enabled for this business';
COMMENT ON COLUMN "Business"."latenessFeeAmount" IS 'The fee amount charged when a client is late (in the business currency)';
