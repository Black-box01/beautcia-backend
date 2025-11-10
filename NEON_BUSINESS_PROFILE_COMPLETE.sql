-- Complete SQL migration for business profile features
-- This file contains all the necessary SQL commands to update the Neon PostgreSQL database

-- Add new columns to Business table for service location, proof of identification, work days and work hours
ALTER TABLE "Business" ADD COLUMN IF NOT EXISTS "serviceLocation" TEXT;
ALTER TABLE "Business" ADD COLUMN IF NOT EXISTS "idType" TEXT;
ALTER TABLE "Business" ADD COLUMN IF NOT EXISTS "idFrontUrl" TEXT;
ALTER TABLE "Business" ADD COLUMN IF NOT EXISTS "idBackUrl" TEXT;
ALTER TABLE "Business" ADD COLUMN IF NOT EXISTS "workDays" TEXT;
ALTER TABLE "Business" ADD COLUMN IF NOT EXISTS "workHours" TEXT;

-- Add comments to describe the new columns
COMMENT ON COLUMN "Business"."serviceLocation" IS 'Service location preference: Both, Home Service, In Store/Site';
COMMENT ON COLUMN "Business"."idType" IS 'Type of identification document';
COMMENT ON COLUMN "Business"."idFrontUrl" IS 'URL to the front image of the identification document stored in Cloudinary';
COMMENT ON COLUMN "Business"."idBackUrl" IS 'URL to the back image of the identification document stored in Cloudinary';
COMMENT ON COLUMN "Business"."workDays" IS 'Selected work days of the week';
COMMENT ON COLUMN "Business"."workHours" IS 'Work hours for each work day as JSON string';

-- Example of how to update a business with work hours
-- UPDATE "Business" 
-- SET "workHours" = '{"monday":{"open":"09:00","close":"17:00"},"tuesday":{"open":"09:00","close":"17:00"}}'
-- WHERE id = 'business-id';

-- Example of how to update a business with ID verification
-- UPDATE "Business" 
-- SET "idType" = 'drivers_license', 
--     "idFrontUrl" = 'https://res.cloudinary.com/your-cloud-name/image/upload/front_id.jpg',
--     "idBackUrl" = 'https://res.cloudinary.com/your-cloud-name/image/upload/back_id.jpg'
-- WHERE id = 'business-id';

-- Example of how to update a business with service location
-- UPDATE "Business" 
-- SET "serviceLocation" = 'Both'
-- WHERE id = 'business-id';

-- Verify the changes
SELECT column_name, data_type, is_nullable 
FROM information_schema.columns 
WHERE table_name = 'Business' 
AND column_name IN ('serviceLocation', 'idType', 'idFrontUrl', 'idBackUrl', 'workDays', 'workHours')
ORDER BY ordinal_position;