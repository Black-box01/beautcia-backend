-- AlterTable
ALTER TABLE "Booking" ADD COLUMN "startNotificationSent" BOOLEAN DEFAULT false;
ALTER TABLE "Booking" ADD COLUMN "endNotificationSent" BOOLEAN DEFAULT false;
