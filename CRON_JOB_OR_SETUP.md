# Cron-Job.org Setup Guide for Beautcia Backend

## ⚠️ Important: Vercel Hobby Plan Limitation

**Vercel's Hobby plan only supports daily cron jobs** (once per day with hourly precision). Since your backend needs tasks to run more frequently (every minute, every 5 minutes, etc.), we're using **cron-job.org** instead.

- ❌ **Vercel Crons**: Removed from vercel.json (would cause deployment errors on Hobby plan)
- ✅ **Cron-Job.org**: External service that handles all frequent executions perfectly

This is the recommended approach for Vercel Hobby plan users! 🎉

---

## Quick Setup Instructions

### Step 1: Sign Up
1. Go to **https://cron-job.org**
2. Click **"Sign Up"** and create a free account
3. Verify your email address
4. Log in to your dashboard

---

## Step 2: Create Cron Jobs

You need to create **7 cron jobs**. Follow the exact settings below for each one.

### 🔧 Your Backend URL
Replace `YOUR_BACKEND_URL` with your actual Vercel deployment URL:
- Example: `https://beautcia-backend.vercel.app`
- Find it at: https://vercel.com/dashboard → Your Project → Copy URL

### 🔐 Your CRON_SECRET
```
c06459e35fc09270c45e7ab111e545a55bf3e415119a050e11c3e709d7352c30
```

---

## Cron Job #1: Appointment Start Notifications

**Basic Settings:**
- **Title**: `Beautcia - Appointment Start`
- **URL**: `https://YOUR_BACKEND_URL/cron/appointment-start`
- **Request Method**: `POST`
- **Schedule**: 
  - ☑️ Minute: Select `Every minute` (or select all minutes: 0-59)
  - ☑️ Hour: Select `Every hour` (or select all hours: 0-23)
  - ☑️ Day: Select `Every day`
  - ☑️ Month: Select `Every month`
  - ☑️ Weekday: Select `Every weekday`

**Advanced Settings:**
- **Timeout**: `60` seconds
- **Custom Headers**: Add these headers:
  ```
  Header Name: X-Cron-Secret
  Header Value: c06459e35fc09270c45e7ab111e545a55bf3e415119a050e11c3e709d7352c30
  ```
  ```
  Header Name: Content-Type
  Header Value: application/json
  ```

**Notification Settings:**
- ☑️ Enable notifications on failure
- Enter your email to receive alerts if this cron job fails

---

## Cron Job #2: Appointment End Notifications

**Basic Settings:**
- **Title**: `Beautcia - Appointment End`
- **URL**: `https://YOUR_BACKEND_URL/cron/appointment-end`
- **Request Method**: `POST`
- **Schedule**: 
  - ☑️ Minute: Select `Every minute`
  - ☑️ Hour: Select `Every hour`
  - ☑️ Day: Select `Every day`
  - ☑️ Month: Select `Every month`
  - ☑️ Weekday: Select `Every weekday`

**Advanced Settings:**
- **Timeout**: `60` seconds
- **Custom Headers**:
  ```
  Header Name: X-Cron-Secret
  Header Value: c06459e35fc09270c45e7ab111e545a55bf3e415119a050e11c3e709d7352c30
  ```
  ```
  Header Name: Content-Type
  Header Value: application/json
  ```

---

## Cron Job #3: Expired Appointments Cleanup

**Basic Settings:**
- **Title**: `Beautcia - Expired Appointments`
- **URL**: `https://YOUR_BACKEND_URL/cron/expired-appointments`
- **Request Method**: `POST`
- **Schedule**: 
  - Select minutes: `0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55` (every 5 minutes)
  - ☑️ Hour: Select `Every hour`
  - ☑️ Day: Select `Every day`
  - ☑️ Month: Select `Every month`
  - ☑️ Weekday: Select `Every weekday`

**Advanced Settings:**
- **Timeout**: `60` seconds
- **Custom Headers**:
  ```
  Header Name: X-Cron-Secret
  Header Value: c06459e35fc09270c45e7ab111e545a55bf3e415119a050e11c3e709d7352c30
  ```
  ```
  Header Name: Content-Type
  Header Value: application/json
  ```

---

## Cron Job #4: Auto Payment Processing

**Basic Settings:**
- **Title**: `Beautcia - Auto Payment`
- **URL**: `https://YOUR_BACKEND_URL/cron/auto-payment`
- **Request Method**: `POST`
- **Schedule**: 
  - Select minutes: `0, 10, 20, 30, 40, 50` (every 10 minutes)
  - ☑️ Hour: Select `Every hour`
  - ☑️ Day: Select `Every day`
  - ☑️ Month: Select `Every month`
  - ☑️ Weekday: Select `Every weekday`

**Advanced Settings:**
- **Timeout**: `60` seconds
- **Custom Headers**:
  ```
  Header Name: X-Cron-Secret
  Header Value: c06459e35fc09270c45e7ab111e545a55bf3e415119a050e11c3e709d7352c30
  ```
  ```
  Header Name: Content-Type
  Header Value: application/json
  ```

---

## Cron Job #5: Appointment Lifecycle Processing

**Basic Settings:**
- **Title**: `Beautcia - Appointment Lifecycle`
- **URL**: `https://YOUR_BACKEND_URL/cron/appointment-lifecycle`
- **Request Method**: `POST`
- **Schedule**: 
  - Select minutes: `0, 30` (every 30 minutes)
  - ☑️ Hour: Select `Every hour`
  - ☑️ Day: Select `Every day`
  - ☑️ Month: Select `Every month`
  - ☑️ Weekday: Select `Every weekday`

**Advanced Settings:**
- **Timeout**: `60` seconds
- **Custom Headers**:
  ```
  Header Name: X-Cron-Secret
  Header Value: c06459e35fc09270c45e7ab111e545a55bf3e415119a050e11c3e709d7352c30
  ```
  ```
  Header Name: Content-Type
  Header Value: application/json
  ```

---

## Cron Job #6: Appointment Reminders (24h/48h)

**Basic Settings:**
- **Title**: `Beautcia - Appointment Reminders`
- **URL**: `https://YOUR_BACKEND_URL/cron/appointment-reminders`
- **Request Method**: `POST`
- **Schedule**: 
  - Select minute: `0` (at the start of every hour)
  - ☑️ Hour: Select `Every hour`
  - ☑️ Day: Select `Every day`
  - ☑️ Month: Select `Every month`
  - ☑️ Weekday: Select `Every weekday`

**Advanced Settings:**
- **Timeout**: `60` seconds
- **Custom Headers**:
  ```
  Header Name: X-Cron-Secret
  Header Value: c06459e35fc09270c45e7ab111e545a55bf3e415119a050e11c3e709d7352c30
  ```
  ```
  Header Name: Content-Type
  Header Value: application/json
  ```

---

## Cron Job #7: Recurring Appointments

**Basic Settings:**
- **Title**: `Beautcia - Recurring Appointments`
- **URL**: `https://YOUR_BACKEND_URL/cron/recurring-appointments`
- **Request Method**: `POST`
- **Schedule**: 
  - Select minute: `0`
  - Select hour: `0` (midnight)
  - ☑️ Day: Select `Every day`
  - ☑️ Month: Select `Every month`
  - ☑️ Weekday: Select `Every weekday`

**Advanced Settings:**
- **Timeout**: `60` seconds
- **Custom Headers**:
  ```
  Header Name: X-Cron-Secret
  Header Value: c06459e35fc09270c45e7ab111e545a55bf3e415119a050e11c3e709d7352c30
  ```
  ```
  Header Name: Content-Type
  Header Value: application/json
  ```

---

## Quick Reference Table

| # | Title | URL Path | Schedule | Minutes to Select |
|---|-------|----------|----------|-------------------|
| 1 | Appointment Start | `/cron/appointment-start` | Every minute | All (0-59) |
| 2 | Appointment End | `/cron/appointment-end` | Every minute | All (0-59) |
| 3 | Expired Appointments | `/cron/expired-appointments` | Every 5 min | 0,5,10,15,20,25,30,35,40,45,50,55 |
| 4 | Auto Payment | `/cron/auto-payment` | Every 10 min | 0,10,20,30,40,50 |
| 5 | Appointment Lifecycle | `/cron/appointment-lifecycle` | Every 30 min | 0,30 |
| 6 | Appointment Reminders | `/cron/appointment-reminders` | Every hour | 0 |
| 7 | Recurring Appointments | `/cron/recurring-appointments` | Daily midnight | 0 (at hour 0) |

---

## Setup Checklist

- [ ] Deployed backend to Vercel (without cron configuration)
- [ ] Created cron-job.org account
- [ ] Verified email address
- [ ] Created Cron Job #1: Appointment Start
- [ ] Created Cron Job #2: Appointment End
- [ ] Created Cron Job #3: Expired Appointments
- [ ] Created Cron Job #4: Auto Payment
- [ ] Created Cron Job #5: Appointment Lifecycle
- [ ] Created Cron Job #6: Appointment Reminders
- [ ] Created Cron Job #7: Recurring Appointments
- [ ] All cron jobs have X-Cron-Secret header set
- [ ] All cron jobs are enabled (toggle is ON)
- [ ] Enabled email notifications for failures

---

## Testing Your Setup

### Test Manually First:

1. **Open browser** and go to one of your cron URLs:
   ```
   https://YOUR_BACKEND_URL/cron/appointment-start
   ```
   You should see: `{"statusCode":401,"message":"Unauthorized"}` (this is expected without the secret)

2. **Test with the secret** using curl (on your computer):
   ```bash
   curl -X POST "https://YOUR_BACKEND_URL/cron/appointment-start" \
     -H "X-Cron-Secret: c06459e35fc09270c45e7ab111e545a55bf3e415119a050e11c3e709d7352c30" \
     -H "Content-Type: application/json"
   ```
   You should see: `{"status":"success","message":"Appointment start notifications processed"}`

3. **Deploy to Vercel** (if you haven't already):
   ```bash
   cd c:\Users\Black-Box\Documents\builds\beautcia\beautcia-backend
   vercel --prod
   ```
   The deployment should now succeed without cron job errors!

### Check Cron-Job.org Logs:

1. Go to your **cron-job.org dashboard**
2. Click on any cron job
3. Click **"Execution Log"** tab
4. You should see successful executions with status `200`
5. Click on an execution to see the response details

### Check Vercel Logs:

1. Go to **Vercel Dashboard** → Your Project
2. Click **"Functions"** tab
3. Look for `/cron/*` function invocations
4. Click on them to see execution logs

---

## Expected Response Format

### Success Response:
```json
{
  "status": "success",
  "message": "Appointment start notifications processed"
}
```

### Error Response (if task fails):
```json
{
  "status": "error",
  "message": "Failed to process appointment start notifications"
}
```

### Unauthorized Response (wrong/missing secret):
```json
{
  "status": "unauthorized",
  "message": "Invalid cron secret"
}
```

---

## Troubleshooting

### Issue: Vercel deployment fails with "Hobby accounts are limited to daily cron jobs"

**This has been fixed!** The cron configuration has been removed from vercel.json.

**What to do:**
1. Pull the latest changes
2. Deploy to Vercel again - it should work now
3. Use cron-job.org for all scheduled tasks instead

### Issue: Cron job shows "Failed" in execution log

**Possible causes:**
1. **Wrong URL**: Check that your backend URL is correct
2. **Missing header**: Verify X-Cron-Secret header is set correctly
3. **Backend not deployed**: Make sure your Vercel deployment is active
4. **Timeout**: Increase timeout to 60 seconds

**Fix:**
- Copy the exact URL and test it in your browser first
- Check Vercel function logs for errors

### Issue: Getting "Unauthorized" response

**Fix:**
- Double-check the X-Cron-Secret header value
- Make sure there are no extra spaces
- Verify it matches exactly: `c06459e35fc09270c45e7ab111e545a55bf3e415119a050e11c3e709d7352c30`

### Issue: Cron job not executing at all

**Fix:**
- Make sure the cron job is **enabled** (toggle switch is ON)
- Check the schedule settings are correct
- Wait 1-2 minutes after creation for first execution

### Issue: Getting 404 Not Found

**Fix:**
- Verify your backend is deployed to Vercel
- Check the URL path is exactly `/cron/appointment-start` (no typos)
- Make sure you deployed AFTER adding the cron endpoints

---

## Monitoring & Alerts

### Enable Email Notifications:

For each cron job in cron-job.org:
1. Click on the cron job
2. Go to **"Notification"** tab
3. ☑️ Enable "Notify on failure"
4. Enter your email address
5. Save

### Check Execution History:

1. Go to cron-job.org dashboard
2. Click any cron job
3. View **"Execution Log"** tab
4. Look for:
   - **Status 200**: Success ✅
   - **Status 401**: Unauthorized (check secret) ❌
   - **Status 404**: Not found (check URL) ❌
   - **Status 500**: Server error (check Vercel logs) ❌

### Monitor Your Database:

Check that tasks are actually running:
- **Expired appointments**: Look for bookings with status='expired'
- **Auto-payments**: Check Business.balance increasing
- **Reminders**: Check email inbox for reminder emails
- **Recurring**: Check RecurringAppointmentRequest table for new entries

---

## Important Notes

⚠️ **VERCEL HOBBY PLAN:**
- Vercel Crons: Only 1x per day (not suitable for your needs)
- **Solution**: Using cron-job.org for all frequent executions ✅
- Your vercel.json has NO cron configuration (to avoid deployment errors)

⚠️ **CRON-JOB.ORG FREE TIER:**
- Unlimited cron jobs ✅
- Minimum interval: 1 minute ✅ (perfect for your needs)
- Execution time limit: 60 seconds per request
- Custom headers supported ✅

⚠️ **BEST PRACTICES:**
- Enable email notifications for all cron jobs
- Check execution logs daily for the first week
- Monitor your database to ensure tasks are working
- Keep your CRON_SECRET secure - don't share it

⚠️ **SECURITY:**
- All endpoints require the X-Cron-Secret header
- Failed authentication attempts are logged
- Only HTTPS URLs are allowed in production
- Your CRON_SECRET should be kept private

---

## Need Help?

If you encounter issues:

1. **Check cron-job.org execution logs** first
2. **Check Vercel function logs** for backend errors
3. **Test the endpoint manually** with curl
4. **Verify your CRON_SECRET** matches exactly

### Test Command Template:
```bash
curl -X POST "https://YOUR_BACKEND_URL/cron/ENDPOINT_NAME" \
  -H "X-Cron-Secret: c06459e35fc09270c45e7ab111e545a55bf3e415119a050e11c3e709d7352c30" \
  -H "Content-Type: application/json"
```

Replace `ENDPOINT_NAME` with:
- `appointment-start`
- `appointment-end`
- `expired-appointments`
- `auto-payment`
- `appointment-lifecycle`
- `appointment-reminders`
- `recurring-appointments`

---

## Summary

✅ **7 cron jobs** to create on cron-job.org  
✅ **All use POST method**  
✅ **All use X-Cron-Secret header**  
✅ **Secret**: `c06459e35fc09270c45e7ab111e545a55bf3e415119a050e11c3e709d7352c30`  
✅ **Timeout**: 60 seconds for all  
✅ **Enable notifications** for failures  
✅ **Vercel vercel.json**: No cron configuration (avoids Hobby plan errors)  

Once all 7 cron jobs are created and enabled on cron-job.org, your backend scheduled tasks will work perfectly! 🎉

---

## Deployment Steps

1. **Deploy backend to Vercel** (now without cron errors):
   ```bash
   cd c:\Users\Black-Box\Documents\builds\beautcia\beautcia-backend
   vercel --prod
   ```

2. **Get your Vercel URL** from the deployment output

3. **Create all 7 cron jobs** on cron-job.org using the guide above

4. **Replace YOUR_BACKEND_URL** with your actual Vercel URL in all cron jobs

5. **Enable all cron jobs** and monitor execution logs
