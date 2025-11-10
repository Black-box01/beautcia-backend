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
COMMENT ON COLUMN "Business"."workHours" IS 'Work hours for each work day';