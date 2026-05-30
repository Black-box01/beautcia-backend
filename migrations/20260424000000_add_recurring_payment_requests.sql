-- Migration: Add RecurringAppointmentRequest table
-- Date: 2026-04-24
-- Purpose: Track pending recurring appointment requests that require client payment approval

CREATE TABLE IF NOT EXISTS "RecurringAppointmentRequest" (
  id TEXT PRIMARY KEY,
  "originalBookingId" TEXT NOT NULL,
  "clientId" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "serviceId" TEXT NOT NULL,
  "staffId" TEXT,
  "scheduledDate" TIMESTAMP NOT NULL,
  "servicePrice" DECIMAL(10,2) NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending', -- 'pending', 'approved', 'paid', 'skipped', 'cancelled', 'expired'
  "paymentMethod" TEXT, -- 'wallet', 'flutterwave'
  "createdAt" TIMESTAMP NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMP NOT NULL DEFAULT NOW(),
  FOREIGN KEY ("originalBookingId") REFERENCES "Booking"(id),
  FOREIGN KEY ("clientId") REFERENCES "User"(id),
  FOREIGN KEY ("businessId") REFERENCES "Business"(id),
  FOREIGN KEY ("serviceId") REFERENCES "Service"(id)
);

-- Create indexes for better query performance
CREATE INDEX IF NOT EXISTS idx_recurring_request_client ON "RecurringAppointmentRequest"("clientId");
CREATE INDEX IF NOT EXISTS idx_recurring_request_status ON "RecurringAppointmentRequest"(status);
CREATE INDEX IF NOT EXISTS idx_recurring_request_date ON "RecurringAppointmentRequest"("scheduledDate");
CREATE INDEX IF NOT EXISTS idx_recurring_request_original ON "RecurringAppointmentRequest"("originalBookingId");
