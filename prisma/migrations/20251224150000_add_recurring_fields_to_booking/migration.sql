ALTER TABLE "Booking" ADD COLUMN "isRecurring" BOOLEAN DEFAULT false, ADD COLUMN "recurrenceInterval" TEXT, ADD COLUMN "recurrenceEndDate" TIMESTAMP(3), ADD COLUMN "recurrencePattern" TEXT;
