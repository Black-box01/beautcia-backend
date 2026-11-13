-- Create RecurringAppointmentRequest table
CREATE TABLE "RecurringAppointmentRequest" (
    "id" TEXT NOT NULL DEFAULT ('rar_'::text || uuid_generate_v4()),
    "businessId" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "scheduledDate" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "paymentMethod" TEXT,
    "originalBookingId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecurringAppointmentRequest_pkey" PRIMARY KEY ("id")
);