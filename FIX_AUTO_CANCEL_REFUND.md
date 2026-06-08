# Fix: Auto-Cancelled Appointment Refund Not Processing

## Problem

When appointments were automatically cancelled (because vendor didn't accept in time), the refund was **not being processed** to the client's wallet, even though the email mentioned a refund.

## Root Cause

In `scheduler.service.ts` line 185, the refund logic only checked for:
```typescript
if (booking.paymentStatus === 'paid_to_business') {
```

However, appointments can have **two** paid statuses:
- `'paid'` - General paid status
- `'paid_to_business'` - Paid and transferred to business

The code was missing the `'paid'` status check, so refunds only processed for `'paid_to_business'` appointments.

## Solution

Updated the condition to check for **both** payment statuses:

```typescript
if (booking.paymentStatus === 'paid' || booking.paymentStatus === 'paid_to_business') {
```

This matches the logic already used in `notifications.service.ts` line 892.

## Changes Made

### File: `beautcia-backend/src/scheduler/scheduler.service.ts`

**Change 1** (Line 185):
```diff
- if (booking.paymentStatus === 'paid_to_business') {
+ if (booking.paymentStatus === 'paid' || booking.paymentStatus === 'paid_to_business') {
```

**Change 2** (Line 239-241): Improved email subject line
```diff
- 'Appointment Auto-Cancelled - Full Refund Processed',
+ refundAmount > 0 
+   ? 'Appointment Auto-Cancelled - Full Refund Processed' 
+   : 'Appointment Auto-Cancelled',
```

## What This Fixes

✅ Refunds now process for **all paid appointments** (both `'paid'` and `'paid_to_business'`)  
✅ Email subject line is more accurate (doesn't mention refund if no payment was made)  
✅ Consistent with other refund logic in the codebase  

## How It Works Now

When an appointment expires (vendor didn't accept before appointment time):

1. **Check payment status**: If `'paid'` OR `'paid_to_business'`
2. **Calculate refund amount**: Based on service price (considers home/on-site pricing)
3. **Refund client's wallet**: `UPDATE "User" SET "balance" = "balance" + refundAmount`
4. **Update booking status**: Change to `'expired'`
5. **Record in declined appointments**: Track the auto-cancellation
6. **Send email to client**: 
   - If refunded: Subject includes "Full Refund Processed" + shows refund amount
   - If not paid: Subject just says "Auto-Cancelled"
7. **Send push notification**: Mentions refund amount if applicable
8. **Notify business owner**: About the expired appointment

## Testing

To verify this fix works:

1. **Deploy to Vercel**:
   ```bash
   cd c:\Users\Black-Box\Documents\builds\beautcia\beautcia-backend
   vercel --prod
   ```

2. **Create a test appointment** with payment status = `'paid'` (not `'paid_to_business'`)

3. **Wait for auto-cancellation** (or manually trigger):
   ```bash
   curl -X POST "https://beautcia-backend.vercel.app/cron/expired-appointments" \
     -H "X-Cron-Secret: c06459e35fc09270c45e7ab111e545a55bf3e415119a050e11c3e709d7352c30" \
     -H "Content-Type: application/json"
   ```

4. **Check client's wallet balance** - should show the refund

5. **Check email** - should mention refund amount if payment was made

## Manual Refund for Affected User

For the user who reported this issue (Onye Boss), you can manually process the refund:

### Option 1: Database Query (Direct)
```sql
-- Get the booking details first
SELECT id, "clientId", "serviceId", "paymentStatus", status, date
FROM "Booking"
WHERE "clientId" = (SELECT id FROM "User" WHERE name = 'Onye Boss')
  AND status = 'expired'
  AND date = '2026-06-08'
ORDER BY date DESC
LIMIT 1;

-- Get the service price
SELECT price FROM "Service" WHERE id = 'SERVICE_ID_FROM_ABOVE';

-- Refund the client's wallet
UPDATE "User" 
SET balance = balance + SERVICE_PRICE
WHERE id = 'CLIENT_ID';

-- Verify the refund
SELECT balance FROM "User" WHERE name = 'Onye Boss';
```

### Option 2: Via API (If endpoint exists)
Check if there's a manual refund endpoint in the bookings controller.

## Prevention

This bug is now fixed. All future auto-cancellations will properly process refunds for:
- ✅ Appointments with `paymentStatus = 'paid'`
- ✅ Appointments with `paymentStatus = 'paid_to_business'`

## Related Code

- **Scheduler Service**: `beautcia-backend/src/scheduler/scheduler.service.ts` (lines 142-310)
- **Notifications Service**: `beautcia-backend/src/notifications/notifications.service.ts` (lines 880-910)
- **Cron Controller**: `beautcia-backend/src/cron/cron.controller.ts` (lines 59-72)

## Notes

- The cron job runs **every 5 minutes** to check for expired appointments
- Appointments are considered expired if: `status = 'pending'` AND `date < NOW() - 30 minutes`
- Refunds go directly to the client's wallet balance
- The refund is **full amount** (no partial refunds for auto-cancellations)
