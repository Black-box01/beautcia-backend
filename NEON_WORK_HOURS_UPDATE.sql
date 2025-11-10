-- SQL migration file to update Business table with work hours fields
-- This file adds the necessary columns for storing work hours information

-- Add new columns to Business table for work hours functionality
ALTER TABLE "Business" ADD COLUMN IF NOT EXISTS "workHours" TEXT;
ALTER TABLE "Business" ADD COLUMN IF NOT EXISTS "serviceLocation" TEXT;
ALTER TABLE "Business" ADD COLUMN IF NOT EXISTS "idType" TEXT;
ALTER TABLE "Business" ADD COLUMN IF NOT EXISTS "idFrontUrl" TEXT;
ALTER TABLE "Business" ADD COLUMN IF NOT EXISTS "idBackUrl" TEXT;

-- Example of how work hours data will be stored:
-- {
--   "Monday": {"open": "09:00", "close": "17:00"},
--   "Tuesday": {"open": "09:00", "close": "17:00"},
--   "Wednesday": {"open": "09:00", "close": "17:00"},
--   "Thursday": {"open": "09:00", "close": "17:00"},
--   "Friday": {"open": "09:00", "close": "17:00"},
--   "Saturday": {"open": "10:00", "close": "16:00"},
--   "Sunday": {"open": "10:00", "close": "16:00"}
-- }

-- Example of how work days data will be stored:
-- ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]

-- Example of how service location will be stored:
-- "Both", "Home Service", "In Store/Site"

-- Example of how ID type will be stored:
-- "Passport", "NIN", "Drivers License"

-- Example of how ID image URLs will be stored:
-- "https://res.cloudinary.com/your-cloud-name/image/upload/v1234567890/business/id-front.jpg"
-- "https://res.cloudinary.com/your-cloud-name/image/upload/v1234567890/business/id-back.jpg"