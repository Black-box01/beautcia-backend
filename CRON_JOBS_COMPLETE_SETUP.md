# Complete Cron Jobs Setup Guide

> **MIGRATED (2026-11-16):** All real cron jobs now run in
> `beautcia-scheduler-worker` on Cloudflare every 5 minutes, directly against
> Neon. Do **not** create cron-job.org jobs for these endpoints. The Vercel
> endpoints are disabled by default and only run when
> `CRON_EXECUTION_MODE=backend` is set. See
> `beautcia-scheduler-worker/README.md` for the live setup.

## Overview

Your backend now has **9 automated cron jobs** that handle various background tasks. Since Vercel's Hobby plan only supports daily cron jobs, we use **cron-job.org** for more frequent scheduling.

## Prerequisites

1. Your backend is deployed on Vercel: `https://beautcia-backend.vercel.app`
2. You have a `CRON_SECRET` environment variable set
3. Free account at [cron-job.org](https://cron-job.org)

---

## Cron Jobs List

### 1. Appointment Start Notifications
**Endpoint:** `POST /cron/appointment-start`  
**Frequency:** Every minute  
**Purpose:** Sends email when appointments start

**Setup:**
- URL: `https://beautcia-backend.vercel.app/cron/appointment-start?secret=YOUR_CRON_SECRET`
- Schedule: Every minute (0-59)
- Method: POST

---

### 2. Appointment End Notifications  
**Endpoint:** `POST /cron/appointment-end`  
**Frequency:** Every minute  
**Purpose:** Sends feedback/review request when appointments end

**Setup:**
- URL: `https://beautcia-backend.vercel.app/cron/appointment-end?secret=YOUR_CRON_SECRET`
- Schedule: Every minute (0-59)
- Method: POST

---

### 3. Expired Appointments Auto-Cancel
**Endpoint:** `POST /cron/expired-appointments`  
**Frequency:** Every 5 minutes  
**Purpose:** Auto-cancels pending appointments that weren't accepted

**Setup:**
- URL: `https://beautcia-backend.vercel.app/cron/expired-appointments?secret=YOUR_CRON_SECRET`
- Schedule: Every 5 minutes (0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55)
- Method: POST

---

### 4. Auto Payment Processing
**Endpoint:** `POST /cron/auto-payment`  
**Frequency:** Every 10 minutes  
**Purpose:** Automatically pays businesses after 30-min dispute window

**Setup:**
- URL: `https://beautcia-backend.vercel.app/cron/auto-payment?secret=YOUR_CRON_SECRET`
- Schedule: Every 10 minutes (0, 10, 20, 30, 40, 50)
- Method: POST

---

### 5. Cancellation Refunds ⭐ NEW
**Endpoint:** `POST /cron/cancellation-refunds`  
**Frequency:** Every 5 minutes  
**Purpose:** Refunds 90% to client wallet for cancelled/declined appointments (10% fee retained)

**What it does:**
- Finds cancelled/rejected appointments with `held_in_escrow` payment
- Calculates 90% refund amount
- Adds refund to client wallet
- Sends email notification with refund details
- Sends push notification
- Marks refund as processed

**Setup:**
- URL: `https://beautcia-backend.vercel.app/cron/cancellation-refunds?secret=YOUR_CRON_SECRET`
- Schedule: Every 5 minutes (0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55)
- Method: POST

**Email Sent:**
```
Subject: Refund Processed for Cancelled Appointment

💰 Refund Summary:
- Original Amount: ₦25,000.00
- Cancellation Fee (10%): -₦2,500.00
- Refund Amount: ₦22,500.00
```

---

### 6. Reschedule Notifications ⭐ NEW
**Endpoint:** `POST /cron/reschedule-notifications`  
**Frequency:** Every 5 minutes  
**Purpose:** Sends email when reschedule requests are made

**What it does:**
- Finds bookings with pending reschedule proposals
- Sends email to client (if business proposed)
- Sends email to business (if client proposed)
- Shows original vs proposed date/time
- Marks notification as sent

**Setup:**
- URL: `https://beautcia-backend.vercel.app/cron/reschedule-notifications?secret=YOUR_CRON_SECRET`
- Schedule: Every 5 minutes (0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55)
- Method: POST

**Email Sent:**
```
Subject: 🔄 Appointment Reschedule Request

Original Date: December 15, 2024 at 09:00 AM
Proposed New Date: December 18, 2024 at 02:00 PM

Reason: [Reason provided]

Please log in to accept or decline this request.
```

---

### 7. Appointment Reminders
**Endpoint:** `POST /cron/appointment-reminders`  
**Frequency:** Every 30 minutes  
**Purpose:** Sends reminder emails for upcoming appointments

**Setup:**
- URL: `https://beautcia-backend.vercel.app/cron/appointment-reminders?secret=YOUR_CRON_SECRET`
- Schedule: Every 30 minutes (0, 30)
- Method: POST

---

### 8. Recurring Appointments
**Endpoint:** `POST /cron/recurring-appointments`  
**Frequency:** Every hour  
**Purpose:** Handles recurring appointment creation

**Setup:**
- URL: `https://beautcia-backend.vercel.app/cron/recurring-appointments?secret=YOUR_CRON_SECRET`
- Schedule: Every hour
- Method: POST

---

### 9. Appointment Lifecycle
**Endpoint:** `POST /cron/appointment-lifecycle`  
**Frequency:** Every 15 minutes  
**Purpose:** Comprehensive appointment status management

**Setup:**
- URL: `https://beautcia-backend.vercel.app/cron/appointment-lifecycle?secret=YOUR_CRON_SECRET`
- Schedule: Every 15 minutes (0, 15, 30, 45)
- Method: POST

---

## Setup Instructions

### Step 1: Get Your CRON_SECRET

Check your Vercel environment variables:
```bash
cd beautcia-backend
vercel env pull .env.local
```

Make sure `CRON_SECRET` is set.

### Step 2: Create Cron-Job.org Account

1. Go to [https://cron-job.org](https://cron-job.org)
2. Sign up for free
3. Verify your email

### Step 3: Add All 9 Cron Jobs

For each cron job above:

1. Click **"Create cronjob"**
2. Fill in:
   - **Title:** (use the name from above, e.g., "Cancellation Refunds")
   - **URL:** (copy the full URL with your CRON_SECRET)
   - **Request Method:** POST
   - **Schedule:** (select the frequency)
3. **Optional - Add Header (Recommended for security):**
   - In cron-job.org, look for **"Headers"** or **"Advanced Options"**
   - Add Header Name: `X-Cron-Secret`
   - Add Header Value: `YOUR_CRON_SECRET_HERE`
4. Click **"Save"**

**📝 Important Note:**

You can pass the CRON_SECRET in **TWO ways** (choose ONE):

**Method 1 - Query Parameter (Simplest ✅):**
```
URL: https://beautcia-backend.vercel.app/cron/cancellation-refunds?secret=YOUR_CRON_SECRET
Headers: None needed
```

**Method 2 - HTTP Header (More Secure 🔒):**
```
URL: https://beautcia-backend.vercel.app/cron/cancellation-refunds
Headers: X-Cron-Secret: YOUR_CRON_SECRET
```

**Both methods work!** The backend checks both:
```typescript
const secret = req.headers['x-cron-secret'] || req.query['secret'];
```

**Recommendation:** Use **Method 1 (query parameter)** for simplicity with cron-job.org.

### Step 4: Verify Setup

After creating all cron jobs:

1. Go to **"Cronjobs"** tab
2. Verify all 9 jobs are listed
3. Check **"Last execution"** column to see when they ran
4. Check **"Status"** to ensure they're active

---

## Cron Job Schedule Summary

| # | Job Name | Frequency | Minutes |
|---|----------|-----------|---------|
| 1 | Appointment Start | Every minute | 0-59 |
| 2 | Appointment End | Every minute | 0-59 |
| 3 | Expired Appointments | Every 5 min | 0,5,10,15,20,25,30,35,40,45,50,55 |
| 4 | Auto Payment | Every 10 min | 0,10,20,30,40,50 |
| 5 | **Cancellation Refunds** | Every 5 min | 0,5,10,15,20,25,30,35,40,45,50,55 |
| 6 | **Reschedule Notifications** | Every 5 min | 0,5,10,15,20,25,30,35,40,45,50,55 |
| 7 | Appointment Reminders | Every 30 min | 0,30 |
| 8 | Recurring Appointments | Every hour | 0 |
| 9 | Appointment Lifecycle | Every 15 min | 0,15,30,45 |

---

## Testing Cron Jobs

### Manual Test

You can manually trigger any cron job:

```bash
# Test cancellation refunds
curl -X POST "https://beautcia-backend.vercel.app/cron/cancellation-refunds?secret=YOUR_CRON_SECRET"

# Test reschedule notifications
curl -X POST "https://beautcia-backend.vercel.app/cron/reschedule-notifications?secret=YOUR_CRON_SECRET"

# Test auto payment
curl -X POST "https://beautcia-backend.vercel.app/cron/auto-payment?secret=YOUR_CRON_SECRET"
```

### Check Logs

View Vercel logs:
```bash
vercel logs beautcia-backend.vercel.app --follow
```

Look for:
```
[CronController] Triggering cancellation refunds...
[SchedulerService] Processing refund for cancelled booking...
```

---

## Email Notifications

### Cancellation Refund Email
**Triggered when:** Appointment is cancelled or declined  
**Sent to:** Client  
**Content:**
- Original appointment details
- Refund amount (90%)
- Cancellation fee (10%)
- Updated wallet balance

### Reschedule Request Email
**Triggered when:** Either party proposes a reschedule  
**Sent to:** The other party  
**Content:**
- Original date/time
- Proposed new date/time
- Reason for reschedule
- Link to app to accept/decline

---

## Database Fields Used

### Booking Table
- `refundProcessed` (boolean) - Tracks if refund was processed
- `refundAmount` (numeric) - Amount refunded to client
- `cancellationFee` (numeric) - 10% fee retained
- `rescheduleNotificationSent` (boolean) - Tracks if reschedule email was sent
- `rescheduleProposedBy` (string) - 'client' or 'business'
- `rescheduleProposedDate` (timestamp) - New proposed date

---

## Troubleshooting

### Issue: Cron jobs not running
**Solution:**
1. Check cron-job.org dashboard for errors
2. Verify URL is correct (includes `?secret=`)
3. Check Vercel deployment is active
4. Verify CRON_SECRET matches

### Issue: Refunds not processing
**Solution:**
1. Check booking has `paymentStatus = 'held_in_escrow'`
2. Verify booking status is 'cancelled' or 'rejected'
3. Check `refundProcessed` is NULL or false
4. Review Vercel logs for errors

### Issue: Reschedule emails not sending
**Solution:**
1. Verify `rescheduleProposalStatus = 'pending'`
2. Check `rescheduleNotificationSent` is not TRUE
3. Ensure email addresses exist in database
4. Check Resend email service is configured

---

## Monitoring

### Cron-Job.org Dashboard
- View execution history
- Check for failures
- See response times
- Get email notifications on failures

### Vercel Logs
```bash
# Follow live logs
vercel logs beautcia-backend.vercel.app --follow

# Filter for cron jobs
vercel logs beautcia-backend.vercel.app | grep -i "cron"
```

### Database Queries
```sql
-- Check pending refunds
SELECT id, status, "paymentStatus", "refundProcessed", "refundAmount"
FROM "Booking"
WHERE status IN ('cancelled', 'rejected')
  AND "paymentStatus" = 'held_in_escrow'
  AND ("refundProcessed" IS NULL OR "refundProcessed" = false);

-- Check pending reschedule notifications
SELECT id, "rescheduleProposalStatus", "rescheduleNotificationSent"
FROM "Booking"
WHERE "rescheduleProposalStatus" = 'pending'
  AND "rescheduleNotificationSent" IS NOT TRUE;
```

---

## Security

- All cron endpoints require `CRON_SECRET` validation
- Secret can be passed via query parameter or `X-Cron-Secret` header
- Invalid attempts are logged with IP address
- Never commit CRON_SECRET to git

---

## Next Steps

1. ✅ Deploy backend with new cron endpoints
2. ✅ Set up all 9 cron jobs on cron-job.org
3. ✅ Test each cron job manually
4. ✅ Monitor logs for first 24 hours
5. ✅ Verify emails are being sent
6. ✅ Check refunds are processing correctly

---

## Support

- **Cron Jobs:** cron-job.org support
- **Backend:** Vercel logs
- **Emails:** Resend dashboard (resend.com)
- **Database:** Check PostgreSQL logs

---

## Summary

Your backend now has complete automation for:
✅ Appointment start/end notifications  
✅ Auto-cancellation of expired appointments  
✅ Automatic payment processing after dispute window  
✅ **Automatic refunds for cancellations (90% with 10% fee)** ⭐  
✅ **Email notifications for reschedule requests** ⭐  
✅ Appointment reminders  
✅ Recurring appointment handling  
✅ Comprehensive lifecycle management  

All cron jobs run automatically and send email notifications to keep users informed! 🚀
