-- SQL script to test serviceLocation functionality
-- 1. Check if serviceLocation column exists
SELECT column_name, data_type, is_nullable
FROM information_schema.columns 
WHERE table_name = 'Business' AND column_name = 'serviceLocation';

-- 2. Check current values of serviceLocation for all businesses
SELECT id, name, "serviceLocation" FROM "Business";

-- 3. Test updating a business with serviceLocation (replace 'test-business-id' with actual ID)
-- UPDATE "Business" SET "serviceLocation" = 'Both', "updatedAt" = NOW() WHERE id = 'test-business-id' RETURNING *;