-- CreateTable
CREATE TABLE "DeclinedAppointment" (
    "id" TEXT NOT NULL DEFAULT ('declined_'::text || uuid_generate_v4()),
    "bookingId" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(6) DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeclinedAppointment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "idx_declined_booking" ON "DeclinedAppointment"("bookingId");
CREATE INDEX "idx_declined_business" ON "DeclinedAppointment"("businessId");
CREATE INDEX "idx_declined_client" ON "DeclinedAppointment"("clientId");

-- AddForeignKey
ALTER TABLE "DeclinedAppointment" ADD CONSTRAINT "DeclinedAppointment_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DeclinedAppointment" ADD CONSTRAINT "DeclinedAppointment_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DeclinedAppointment" ADD CONSTRAINT "DeclinedAppointment_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
