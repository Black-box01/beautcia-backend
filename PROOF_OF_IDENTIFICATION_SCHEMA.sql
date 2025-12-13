-- SQL Migration Script for Adding Facial Photo Verification to Business Profile
-- This script adds a new column to store the facial verification photo URL for business owners

-- Add the facial verification photo URL column to the Business table
ALTER TABLE "Business" 
ADD COLUMN IF NOT EXISTS "facialVerificationUrl" TEXT;

-- Add a comment to document the purpose of the new column
COMMENT ON COLUMN "Business"."facialVerificationUrl" IS 'URL for the facial verification photo of the business owner for identity confirmation';

-- Optional: Create an index on the new column for faster lookups if needed
-- CREATE INDEX IF NOT EXISTS idx_business_facial_verification ON "Business"("facialVerificationUrl");

-- Sample query to verify the column was added successfully
-- SELECT column_name, data_type 
-- FROM information_schema.columns 
-- WHERE table_name = 'Business' AND column_name = 'facialVerificationUrl';