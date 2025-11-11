-- Check if serviceLocation column exists in Business table
SELECT column_name, data_type, is_nullable
FROM information_schema.columns 
WHERE table_name = 'Business' AND column_name = 'serviceLocation';