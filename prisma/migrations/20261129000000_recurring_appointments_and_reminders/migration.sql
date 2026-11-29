-- Reliable recurring appointments and dual-channel appointment reminders.
-- Additive and idempotent: repairs the reduced production table in place.
BEGIN;

CREATE TABLE IF NOT EXISTS "RecurringAppointmentRequest" (
  "id" TEXT PRIMARY KEY DEFAULT 'rar_' || gen_random_uuid(),
  "businessId" TEXT NOT NULL,
  "serviceId" TEXT NOT NULL,
  "clientId" TEXT NOT NULL,
  "staffId" TEXT,
  "scheduledDate" TIMESTAMPTZ(6) NOT NULL,
  "servicePrice" NUMERIC(12, 2),
  "serviceDuration" INTEGER NOT NULL DEFAULT 0,
  "occurrenceNumber" INTEGER NOT NULL DEFAULT 1,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "paymentMethod" TEXT,
  "originalBookingId" TEXT,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW()
);

ALTER TABLE "RecurringAppointmentRequest"
  ADD COLUMN IF NOT EXISTS "staffId" TEXT,
  ADD COLUMN IF NOT EXISTS "servicePrice" NUMERIC(12, 2),
  ADD COLUMN IF NOT EXISTS "serviceDuration" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "occurrenceNumber" INTEGER NOT NULL DEFAULT 1;

-- Snapshot missing values from the linked occurrence, then from the series
-- booking/service. Existing requests never pay from a mutable Service price.
UPDATE "RecurringAppointmentRequest" r
SET "servicePrice" = COALESCE(
      r."servicePrice",
      (
        SELECT COALESCE(
          CASE
            WHEN LOWER(COALESCE(b.notes, '')) LIKE '%home%'
              THEN b."serviceHomeServicePrice"
            WHEN (
              LOWER(COALESCE(b.notes, '')) LIKE '%on-site%'
              OR LOWER(COALESCE(b.notes, '')) LIKE '%onsite%'
              OR LOWER(COALESCE(b.notes, '')) LIKE '%office%'
            ) THEN b."serviceOnSitePrice"
            ELSE b."servicePrice"
          END,
          linked_service.price,
          linked_service."homeServicePrice",
          linked_service."onSitePrice"
        )
        FROM "Booking" b
        JOIN "Service" linked_service ON linked_service.id = b."serviceId"
        WHERE b."recurringRequestId" = r.id
           OR b.id = r."originalBookingId"
        ORDER BY (b."recurringRequestId" = r.id) DESC
        LIMIT 1
      ),
      service.price,
      service."homeServicePrice",
      service."onSitePrice"
    ),
    "serviceDuration" = COALESCE(
      NULLIF(r."serviceDuration", 0),
      (
        SELECT linked_service.duration
        FROM "Booking" b
        JOIN "Service" linked_service ON linked_service.id = b."serviceId"
        WHERE b."recurringRequestId" = r.id
           OR b.id = r."originalBookingId"
        ORDER BY (b."recurringRequestId" = r.id) DESC
        LIMIT 1
      ),
      service.duration,
      0
    )
FROM "Service" service
WHERE service.id = r."serviceId"
  AND (r."servicePrice" IS NULL OR r."serviceDuration" = 0);

CREATE UNIQUE INDEX IF NOT EXISTS "ux_recurring_request_series_date"
  ON "RecurringAppointmentRequest" ("originalBookingId", "scheduledDate")
  WHERE "originalBookingId" IS NOT NULL;
CREATE INDEX IF NOT EXISTS "idx_recurring_request_due"
  ON "RecurringAppointmentRequest" ("status", "scheduledDate")
  WHERE "status" = 'pending';

CREATE TABLE IF NOT EXISTS "RecurringGenerationQueue" (
  "originalBookingId" TEXT PRIMARY KEY
    REFERENCES "Booking"("id") ON DELETE CASCADE,
  "lastScheduledDate" TIMESTAMPTZ(6) NOT NULL,
  "readyAt" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  "status" TEXT NOT NULL DEFAULT 'pending'
    CHECK ("status" IN ('pending', 'processing')),
  "claimedAt" TIMESTAMPTZ(6),
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "lastError" TEXT,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "idx_recurring_generation_ready"
  ON "RecurringGenerationQueue" ("readyAt", "originalBookingId")
  WHERE "status" = 'pending';
CREATE INDEX IF NOT EXISTS "idx_recurring_generation_lease"
  ON "RecurringGenerationQueue" ("claimedAt", "originalBookingId")
  WHERE "status" = 'processing';

CREATE TABLE IF NOT EXISTS "AppointmentReminderDelivery" (
  "id" TEXT PRIMARY KEY DEFAULT 'appt_reminder_' || gen_random_uuid(),
  "bookingId" TEXT NOT NULL
    REFERENCES "Booking"("id") ON DELETE CASCADE,
  "appointmentDate" TIMESTAMPTZ(6) NOT NULL,
  "kind" TEXT NOT NULL CHECK ("kind" IN ('24h', '48h')),
  "channel" TEXT NOT NULL CHECK ("channel" IN ('push', 'email')),
  "scheduledFor" TIMESTAMPTZ(6) NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending'
    CHECK ("status" IN ('pending', 'sending', 'sent', 'skipped', 'failed', 'unavailable')),
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "nextAttemptAt" TIMESTAMPTZ(6) NOT NULL,
  "claimedAt" TIMESTAMPTZ(6),
  "sentAt" TIMESTAMPTZ(6),
  "lastError" TEXT,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  CONSTRAINT "AppointmentReminderDelivery_unique_occurrence"
    UNIQUE ("bookingId", "appointmentDate", "kind", "channel")
);

ALTER TABLE "AppointmentReminderDelivery"
  DROP CONSTRAINT IF EXISTS "AppointmentReminderDelivery_status_check";
ALTER TABLE "AppointmentReminderDelivery"
  ADD CONSTRAINT "AppointmentReminderDelivery_status_check"
  CHECK ("status" IN ('pending', 'sending', 'sent', 'skipped', 'failed', 'unavailable'));

CREATE INDEX IF NOT EXISTS "idx_appointment_reminder_due"
  ON "AppointmentReminderDelivery" ("nextAttemptAt", "id")
  WHERE "status" = 'pending';
CREATE INDEX IF NOT EXISTS "idx_appointment_reminder_lease"
  ON "AppointmentReminderDelivery" ("claimedAt", "id")
  WHERE "status" = 'sending';
CREATE INDEX IF NOT EXISTS "idx_appointment_reminder_booking"
  ON "AppointmentReminderDelivery" ("bookingId", "status");
CREATE INDEX IF NOT EXISTS "idx_booking_confirmed_upcoming"
  ON "Booking" ("date")
  WHERE "status" = 'confirmed';

CREATE OR REPLACE FUNCTION "beautcia_refresh_booking_reminders"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'confirmed' THEN
      INSERT INTO "AppointmentReminderDelivery"
        ("bookingId", "appointmentDate", "kind", "channel", "scheduledFor",
         "status", "attempts", "nextAttemptAt", "createdAt", "updatedAt")
      SELECT NEW.id, NEW.date, reminder.kind, channel.channel,
             NEW.date - reminder.reminder_offset, 'pending', 0,
             NEW.date - reminder.reminder_offset, NOW(), NOW()
      FROM (VALUES
        ('48h', INTERVAL '48 hours'),
        ('24h', INTERVAL '24 hours')
      ) AS reminder(kind, reminder_offset)
      CROSS JOIN (VALUES ('push'), ('email')) AS channel(channel)
      ON CONFLICT ("bookingId", "appointmentDate", "kind", "channel") DO UPDATE
      SET status = 'pending', attempts = 0,
          "nextAttemptAt" = EXCLUDED."scheduledFor", "claimedAt" = NULL,
          "sentAt" = NULL, "lastError" = NULL, "updatedAt" = NOW()
      WHERE "AppointmentReminderDelivery".status <> 'sent';
    END IF;
  ELSIF NEW.status = 'confirmed' THEN
    IF OLD.status IS DISTINCT FROM 'confirmed'
       OR OLD.date IS DISTINCT FROM NEW.date THEN
      IF OLD.status = 'confirmed' AND OLD.date IS DISTINCT FROM NEW.date THEN
        UPDATE "AppointmentReminderDelivery"
        SET "status" = 'skipped',
            "lastError" = 'Appointment rescheduled',
            "updatedAt" = NOW()
        WHERE "bookingId" = NEW.id
          AND "status" IN ('pending', 'sending', 'failed');
      END IF;

      INSERT INTO "AppointmentReminderDelivery"
        ("bookingId", "appointmentDate", "kind", "channel", "scheduledFor",
         "status", "attempts", "nextAttemptAt", "createdAt", "updatedAt")
      SELECT NEW.id, NEW.date, reminder.kind, channel.channel,
             NEW.date - reminder.reminder_offset, 'pending', 0,
             NEW.date - reminder.reminder_offset, NOW(), NOW()
      FROM (VALUES
        ('48h', INTERVAL '48 hours'),
        ('24h', INTERVAL '24 hours')
      ) AS reminder(kind, reminder_offset)
      CROSS JOIN (VALUES ('push'), ('email')) AS channel(channel)
      ON CONFLICT ("bookingId", "appointmentDate", "kind", "channel") DO UPDATE
      SET status = 'pending', attempts = 0,
          "nextAttemptAt" = EXCLUDED."scheduledFor", "claimedAt" = NULL,
          "sentAt" = NULL, "lastError" = NULL, "updatedAt" = NOW()
      WHERE "AppointmentReminderDelivery".status <> 'sent';
    END IF;
  ELSE
    UPDATE "AppointmentReminderDelivery"
    SET "status" = 'skipped',
        "lastError" = 'Appointment is no longer confirmed',
        "updatedAt" = NOW()
    WHERE "bookingId" = NEW.id
      AND "status" IN ('pending', 'sending', 'failed');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS "booking_refresh_appointment_reminders" ON "Booking";
CREATE TRIGGER "booking_refresh_appointment_reminders"
AFTER INSERT OR UPDATE OF status, date ON "Booking"
FOR EACH ROW EXECUTE FUNCTION "beautcia_refresh_booking_reminders"();

CREATE OR REPLACE FUNCTION "beautcia_enqueue_recurring_booking"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW."recurringRequestId" IS NULL
     AND (
       NEW."isRecurring" IS NOT TRUE
       OR NEW.status NOT IN ('confirmed', 'completed', 'paid')
       OR (NEW."recurrenceEndDate" IS NOT NULL
           AND NEW."recurrenceEndDate" <= NOW())
     ) THEN
    DELETE FROM "RecurringGenerationQueue"
    WHERE "originalBookingId" = NEW.id;
    RETURN NEW;
  END IF;

  IF NEW."recurringRequestId" IS NULL
     AND NEW."isRecurring" IS TRUE
     AND NEW.status IN ('confirmed', 'completed', 'paid') THEN
    IF TG_OP = 'INSERT'
       OR OLD.status NOT IN ('confirmed', 'completed', 'paid')
       OR OLD."isRecurring" IS NOT TRUE
       OR OLD."recurrenceEndDate" IS DISTINCT FROM NEW."recurrenceEndDate"
       OR OLD."recurrenceInterval" IS DISTINCT FROM NEW."recurrenceInterval"
       OR OLD."recurrencePattern" IS DISTINCT FROM NEW."recurrencePattern" THEN
      INSERT INTO "RecurringGenerationQueue"
        ("originalBookingId", "lastScheduledDate", "readyAt", "status",
         "attempts", "createdAt", "updatedAt")
      VALUES (NEW.id, NEW.date, NOW(), 'pending', 0, NOW(), NOW())
      ON CONFLICT ("originalBookingId") DO UPDATE
      SET "lastScheduledDate" = GREATEST(
            "RecurringGenerationQueue"."lastScheduledDate", NEW.date),
          "readyAt" = NOW(),
          "status" = 'pending',
          "claimedAt" = NULL,
          "lastError" = NULL,
          "updatedAt" = NOW();
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS "booking_enqueue_recurring_generation" ON "Booking";
CREATE TRIGGER "booking_enqueue_recurring_generation"
AFTER INSERT OR UPDATE OF status, "isRecurring", "recurrenceEndDate",
  "recurrenceInterval", "recurrencePattern" ON "Booking"
FOR EACH ROW EXECUTE FUNCTION "beautcia_enqueue_recurring_booking"();

CREATE OR REPLACE FUNCTION "beautcia_enqueue_recurring_request"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW."originalBookingId" IS NOT NULL
     AND NEW.status IN ('paid', 'skipped', 'expired')
     AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status)
     AND EXISTS (
       SELECT 1 FROM "Booking" series
       WHERE series.id = NEW."originalBookingId"
         AND series."recurringRequestId" IS NULL
         AND series."isRecurring" IS TRUE
         AND series.status IN ('confirmed', 'completed', 'paid')
         AND (series."recurrenceEndDate" IS NULL
              OR series."recurrenceEndDate" > NOW())
     ) THEN
    INSERT INTO "RecurringGenerationQueue"
      ("originalBookingId", "lastScheduledDate", "readyAt", "status",
       "attempts", "createdAt", "updatedAt")
    VALUES (NEW."originalBookingId", NEW."scheduledDate", NOW(), 'pending',
            0, NOW(), NOW())
    ON CONFLICT ("originalBookingId") DO UPDATE
    SET "lastScheduledDate" = GREATEST(
          "RecurringGenerationQueue"."lastScheduledDate", NEW."scheduledDate"),
        "readyAt" = NOW(),
        "status" = 'pending',
        "claimedAt" = NULL,
        "lastError" = NULL,
        "updatedAt" = NOW();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS "recurring_request_enqueue_generation"
  ON "RecurringAppointmentRequest";
CREATE TRIGGER "recurring_request_enqueue_generation"
AFTER INSERT OR UPDATE OF status ON "RecurringAppointmentRequest"
FOR EACH ROW EXECUTE FUNCTION "beautcia_enqueue_recurring_request"();

CREATE OR REPLACE FUNCTION "beautcia_confirm_recurring_request"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW."recurringRequestId" IS NOT NULL AND NEW.status = 'confirmed' THEN
    UPDATE "RecurringAppointmentRequest"
    SET status = 'confirmed', "updatedAt" = NOW()
    WHERE id = NEW."recurringRequestId" AND status = 'paid';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS "booking_confirm_recurring_request" ON "Booking";
CREATE TRIGGER "booking_confirm_recurring_request"
AFTER INSERT OR UPDATE OF status ON "Booking"
FOR EACH ROW EXECUTE FUNCTION "beautcia_confirm_recurring_request"();

-- Existing active series enter the same queue used by new bookings.
INSERT INTO "RecurringGenerationQueue"
  ("originalBookingId", "lastScheduledDate", "readyAt", "status",
   "attempts", "createdAt", "updatedAt")
SELECT b.id,
       GREATEST(
         b.date,
         COALESCE((
           SELECT MAX(r."scheduledDate")
           FROM "RecurringAppointmentRequest" r
           WHERE r."originalBookingId" = b.id
         ), b.date)
       ),
       CASE WHEN EXISTS (
         SELECT 1 FROM "RecurringAppointmentRequest" pending
         WHERE pending."originalBookingId" = b.id
           AND pending.status = 'pending'
       ) THEN 'infinity'::timestamptz ELSE NOW() END,
       'pending', 0, NOW(), NOW()
FROM "Booking" b
WHERE b."isRecurring" IS TRUE
  AND b."recurringRequestId" IS NULL
  AND b.status IN ('confirmed', 'completed', 'paid')
  AND (b."recurrenceEndDate" IS NULL OR b."recurrenceEndDate" > NOW())
ON CONFLICT ("originalBookingId") DO NOTHING;

-- Existing future confirmed appointments receive the same reminder outbox.
INSERT INTO "AppointmentReminderDelivery"
  ("bookingId", "appointmentDate", "kind", "channel", "scheduledFor",
   "status", "attempts", "nextAttemptAt", "createdAt", "updatedAt")
SELECT b.id, b.date, reminder.kind, channel.channel,
       b.date - reminder.reminder_offset, 'pending', 0,
       b.date - reminder.reminder_offset, NOW(), NOW()
FROM "Booking" b
CROSS JOIN (VALUES
  ('48h', INTERVAL '48 hours'),
  ('24h', INTERVAL '24 hours')
) AS reminder(kind, reminder_offset)
CROSS JOIN (VALUES ('push'), ('email')) AS channel(channel)
WHERE b.status = 'confirmed'
  AND b.date > NOW()
ON CONFLICT DO NOTHING;

COMMIT;
