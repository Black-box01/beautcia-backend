-- Script to verify serviceLocation column exists and test updating it
-- First, check if the column exists
SELECT column_name, data_type, is_nullable
FROM information_schema.columns 
WHERE table_name = 'Business' AND column_name = 'serviceLocation';

-- If the column exists, test updating a business record
-- Note: Replace 'test-business-id' with an actual business ID from your database
-- UPDATE "Business" SET "serviceLocation" = 'Both' WHERE id = 'test-business-id';

-- Check the current value of serviceLocation for all businesses
SELECT id, name, "serviceLocation" FROM "Business";