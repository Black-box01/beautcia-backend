-- SQL script to verify proof of identification schema
-- Check if the required columns exist in the Business table

-- 1. Check if idType column exists
SELECT column_name, data_type, is_nullable
FROM information_schema.columns 
WHERE table_name = 'Business' AND column_name = 'idType';

-- 2. Check if idFrontUrl column exists
SELECT column_name, data_type, is_nullable
FROM information_schema.columns 
WHERE table_name = 'Business' AND column_name = 'idFrontUrl';

-- 3. Check if idBackUrl column exists
SELECT column_name, data_type, is_nullable
FROM information_schema.columns 
WHERE table_name = 'Business' AND column_name = 'idBackUrl';

-- 4. Check current values of proof of identification fields for all businesses
SELECT id, name, "idType", "idFrontUrl", "idBackUrl" FROM "Business" LIMIT 5;

-- 5. Example of how to update a business with proof of identification
-- UPDATE "Business" 
-- SET "idType" = 'Passport', 
--     "idFrontUrl" = 'https://res.cloudinary.com/your-cloud-name/image/upload/front_id.jpg',
--     "idBackUrl" = 'https://res.cloudinary.com/your-cloud-name/image/upload/back_id.jpg',
--     "updatedAt" = NOW()
-- WHERE id = 'business-id'
-- RETURNING *;

-- 6. Verify the changes
SELECT column_name, data_type, is_nullable 
FROM information_schema.columns 
WHERE table_name = 'Business' 
AND column_name IN ('idType', 'idFrontUrl', 'idBackUrl')
ORDER BY ordinal_position;