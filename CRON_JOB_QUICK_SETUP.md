# Quick Cron-Job.org Setup Guide

> **MIGRATED (2026-11-16):** Cron jobs run in `beautcia-scheduler-worker` on
> Cloudflare. Do **not** create cron-job.org jobs for the `/cron/*` endpoints;
> they are disabled unless `CRON_EXECUTION_MODE=backend`. See
> `beautcia-scheduler-worker/README.md`.

## Two Methods to Authenticate (Choose ONE)

### ✅ Method 1: Query Parameter (RECOMMENDED - Easiest)

**No headers needed!** Just add `?secret=` to the URL.

#### Example Configuration:

```
Title: Cancellation Refunds
URL: https://beautcia-backend.vercel.app/cron/cancellation-refunds?secret=re_your_secret_here
Request Method: POST
Schedule: Every 5 minutes
```

**That's it! No headers required.** ✨

---

### 🔒 Method 2: HTTP Header (More Secure)

**Don't include secret in URL**, pass it as a header instead.

#### Example Configuration:

```
Title: Cancellation Refunds
URL: https://beautcia-backend.vercel.app/cron/cancellation-refunds
Request Method: POST

Headers (Advanced Options):
  Header Name: X-Cron-Secret
  Header Value: re_your_secret_here

Schedule: Every 5 minutes
```

---

## Step-by-Step Setup (Method 1 - Recommended)

### Step 1: Go to cron-job.org

1. Visit [https://cron-job.org](https://cron-job.org)
2. Login to your account
3. Click **"Create cronjob"**

### Step 2: Fill in the Form

**For Cancellation Refunds:**
```
Title: Cancellation Refunds
URL: https://beautcia-backend.vercel.app/cron/cancellation-refunds?secret=YOUR_CRON_SECRET
Request Method: POST ☑️
Schedule: 
  - Execute every: 5 minutes
  - OR Custom: 0,5,10,15,20,25,30,35,40,45,50,55
```

**For Reschedule Notifications:**
```
Title: Reschedule Notifications
URL: https://beautcia-backend.vercel.app/cron/reschedule-notifications?secret=YOUR_CRON_SECRET
Request Method: POST ☑️
Schedule:
  - Execute every: 5 minutes
  - OR Custom: 0,5,10,15,20,25,30,35,40,45,50,55
```

**For Auto Payment:**
```
Title: Auto Payment Processing
URL: https://beautcia-backend.vercel.app/cron/auto-payment?secret=YOUR_CRON_SECRET
Request Method: POST ☑️
Schedule:
  - Execute every: 10 minutes
  - OR Custom: 0,10,20,30,40,50
```

### Step 3: Save

Click **"Create cronjob"** button.

**Done!** No headers needed when using query parameter method. ✅

---

## All 9 Cron Jobs - Quick Copy URLs

Replace `YOUR_CRON_SECRET` with your actual secret.

| # | Title | URL | Schedule |
|---|-------|-----|----------|
| 1 | Appointment Start | `https://beautcia-backend.vercel.app/cron/appointment-start?secret=YOUR_CRON_SECRET` | Every minute |
| 2 | Appointment End | `https://beautcia-backend.vercel.app/cron/appointment-end?secret=YOUR_CRON_SECRET` | Every minute |
| 3 | Expired Appointments | `https://beautcia-backend.vercel.app/cron/expired-appointments?secret=YOUR_CRON_SECRET` | Every 5 min |
| 4 | Auto Payment | `https://beautcia-backend.vercel.app/cron/auto-payment?secret=YOUR_CRON_SECRET` | Every 10 min |
| 5 | **Cancellation Refunds** | `https://beautcia-backend.vercel.app/cron/cancellation-refunds?secret=YOUR_CRON_SECRET` | Every 5 min |
| 6 | **Reschedule Notifications** | `https://beautcia-backend.vercel.app/cron/reschedule-notifications?secret=YOUR_CRON_SECRET` | Every 5 min |
| 7 | Appointment Reminders | `https://beautcia-backend.vercel.app/cron/appointment-reminders?secret=YOUR_CRON_SECRET` | Every 30 min |
| 8 | Recurring Appointments | `https://beautcia-backend.vercel.app/cron/recurring-appointments?secret=YOUR_CRON_SECRET` | Every hour |
| 9 | Appointment Lifecycle | `https://beautcia-backend.vercel.app/cron/appointment-lifecycle?secret=YOUR_CRON_SECRET` | Every 15 min |

---

## Visual Example (cron-job.org Form)

```
┌─────────────────────────────────────────────────────┐
│ Create Cronjob                                      │
├─────────────────────────────────────────────────────┤
│ Title: Cancellation Refunds                         │
│                                                     │
│ URL: https://beautcia-backend.vercel.app/           │
│      cron/cancellation-refunds                      │
│      ?secret=re_your_secret_here                    │
│                                                     │
│ Request Method: ⦿ POST  ○ GET                       │
│                                                     │
│ ┌─ Schedule ───────────────────────────────────┐   │
│ │ Execute every: [5] minutes                   │   │
│ │                                               │   │
│ │ OR                                            │   │
│ │ Custom: 0,5,10,15,20,25,30,35,40,45,50,55   │   │
│ └───────────────────────────────────────────────┘   │
│                                                     │
│ ┌─ Headers (Optional - NOT NEEDED) ────────────┐   │
│ │ [Leave empty when using ?secret= in URL]     │   │
│ └───────────────────────────────────────────────┘   │
│                                                     │
│ [Cancel]                    [Create cronjob ✅]     │
└─────────────────────────────────────────────────────┘
```

---

## Testing Your Setup

### Test 1: Manual Trigger

After creating the cron job, you can test it immediately:

1. Go to your cron-job.org dashboard
2. Find the cron job you just created
3. Click **"Execute now"** button
4. Check the response

**Expected Response (Success):**
```json
{
  "status": "success",
  "message": "Cancellation refunds processed"
}
```

**Expected Response (No work to do):**
```json
{
  "status": "success",
  "message": "Cancellation refunds processed"
}
```
*(This means it ran successfully but found no cancelled appointments to refund)*

### Test 2: Check Vercel Logs

```bash
# Watch logs in real-time
vercel logs beautcia-backend.vercel.app --follow

# Then trigger your cron job and watch for:
[CronController] Triggering cancellation refunds...
[SchedulerService] Checking for cancelled/declined appointments needing refunds...
```

### Test 3: Check Email

If there are cancelled appointments with pending refunds:
1. Trigger the cron job manually
2. Check your email inbox
3. You should receive a refund notification email

---

## Common Issues & Solutions

### Issue 1: "Unauthorized" Error

**Response:**
```json
{
  "status": "unauthorized",
  "message": "Invalid cron secret"
}
```

**Solution:**
- Check that `?secret=YOUR_CRON_SECRET` is in the URL
- Verify the secret matches your Vercel environment variable
- Make sure there are no spaces in the URL

### Issue 2: Cron job not executing

**Solution:**
1. Check cron-job.org dashboard for error messages
2. Verify URL is accessible (test in browser)
3. Make sure Request Method is set to **POST**
4. Check your Vercel deployment is active

### Issue 3: Headers not working

**If you chose Method 2 (headers):**
- In cron-job.org, look for "Advanced Options" or "Headers" section
- Header Name must be exactly: `X-Cron-Secret` (case-sensitive)
- Header Value must match your CRON_SECRET exactly

**Recommendation:** Switch to Method 1 (query parameter) - it's simpler!

---

## Security Note

Both methods are secure:

✅ **Query Parameter Method:**
- URL is encrypted (HTTPS)
- Only visible to cron-job.org and your server
- Simpler to configure

✅ **Header Method:**
- Secret not in URL
- Slightly more secure
- Requires extra configuration

**We recommend Method 1** for ease of use with cron-job.org.

---

## Quick Start Checklist

- [ ] Get your CRON_SECRET from Vercel
- [ ] Create cron-job.org account
- [ ] Create all 9 cron jobs using Method 1 (query parameter)
- [ ] Test each cron job manually
- [ ] Verify they appear in cron-job.org dashboard
- [ ] Check Vercel logs for successful execution
- [ ] Monitor email notifications

---

## Need Help?

**Check the full guide:** [CRON_JOBS_COMPLETE_SETUP.md](./CRON_JOBS_COMPLETE_SETUP.md)

**Backend code:** 
- Controller: `src/cron/cron.controller.ts`
- Service: `src/scheduler/scheduler.service.ts`

**Vercel logs:**
```bash
vercel logs beautcia-backend.vercel.app --follow
```

---

## Summary

✅ Use **Method 1 (query parameter)** for simplicity  
✅ **No headers needed** when using `?secret=` in URL  
✅ All 9 cron jobs use the same pattern  
✅ Test each one after creating  
✅ Monitor Vercel logs for verification  

**Example URL pattern:**
```
https://beautcia-backend.vercel.app/cron/[ENDPOINT]?secret=[YOUR_SECRET]
```

That's it! Simple and secure. 🚀
