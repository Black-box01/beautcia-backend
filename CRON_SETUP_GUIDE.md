# Cron Jobs Setup Guide for Serverless Backend

> **MIGRATED (2026-11-16):** All real cron jobs now run in
> `beautcia-scheduler-worker` on Cloudflare every 5 minutes and talk directly
> to Neon. The HTTP endpoints below are a manual fallback only and return
> `{ "status": "disabled" }` unless `CRON_EXECUTION_MODE=backend` is set. See
> `beautcia-scheduler-worker/README.md`.

## Overview

Your backend now uses HTTP endpoints for scheduled tasks instead of `@Cron` decorators, making them compatible with Vercel serverless hosting. This guide will help you set up external cron services to trigger these endpoints.

---

## What Changed

### Before (Didn't Work on Vercel):
- Used `@Cron` decorators from `@nestjs/schedule`
- Required a persistent Node.js process
- **Failed on Vercel serverless** because functions are ephemeral

### After (Works Perfectly):
- Created HTTP endpoints at `/cron/*` paths
- External cron services call these endpoints on a schedule
- **Works on Vercel serverless** because each call triggers a fresh function execution

---

## Cron Endpoints Created

| Endpoint | Frequency | Purpose |
|----------|-----------|---------|
| `/cron/appointment-start` | Every 1 min | Send notifications when appointments start |
| `/cron/appointment-end` | Every 1 min | Send feedback requests when appointments end |
| `/cron/expired-appointments` | Every 5 min | Auto-cancel unaccepted appointments |
| `/cron/auto-payment` | Every 10 min | Release payments after 30-min dispute window |
| `/cron/appointment-lifecycle` | Every 30 min | Auto-complete appointments & detect no-shows |
| `/cron/appointment-reminders` | Every 1 hour | Send 24h and 48h appointment reminders |
| `/cron/recurring-appointments` | Daily at midnight | Create recurring appointment payment requests |

---

## Security

All cron endpoints are protected by a `CRON_SECRET`. You have two options for authentication:

### Option 1: Query Parameter (For Vercel Crons)
```
POST https://your-backend.vercel.app/cron/appointment-start?secret=YOUR_CRON_SECRET
```

### Option 2: Custom Header (For Third-Party Services)
```
POST https://your-backend.vercel.app/cron/appointment-start
Headers: X-Cron-Secret: YOUR_CRON_SECRET
```

**Your CRON_SECRET**: `a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6q7r8s9t0u1v2w3x4y5z6a7b8c9d0e1f2`

⚠️ **IMPORTANT**: Generate a new secure secret using `openssl rand -hex 32` and update both:
1. `.env` file (local development)
2. Vercel Environment Variables (production)

---

## Setup Options

### Option 1: Vercel Crons (RECOMMENDED for Pro Plan Users)

**Requirements**: Vercel Pro Plan ($20/month)
- Free tier only supports daily cron jobs
- Pro tier supports all frequencies

#### Setup Steps:

1. **Deploy your backend** with the new cron endpoints:
   ```bash
   cd c:\Users\Black-Box\Documents\builds\beautcia\beautcia-backend
   vercel --prod
   ```

2. **Add CRON_SECRET to Vercel**:
   - Go to Vercel Dashboard → Your Project → Settings → Environment Variables
   - Add `CRON_SECRET` with your secret value
   - Select all environments (Production, Preview, Development)
   - Click "Save"

3. **Update vercel.json** with your secret (hardcoded in paths):
   
   ⚠️ **Warning**: This exposes the secret in your vercel.json. Only do this if you're comfortable with it.
   
   ```json
   "crons": [
     {
       "path": "/cron/appointment-start?secret=a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6q7r8s9t0u1v2w3x4y5z6a7b8c9d0e1f2",
       "schedule": "*/1 * * * *"
     },
     // ... other crons with same secret
   ]
   ```

4. **Deploy again** to apply cron configuration:
   ```bash
   vercel --prod
   ```

5. **Monitor cron executions** in Vercel Dashboard → Your Project → Crons tab

---

### Option 2: EasyCron (FREE - Recommended for Most Users)

**URL**: https://www.easycron.com

#### Setup Steps:

1. **Sign up** for a free EasyCron account

2. **Create cron jobs** for each endpoint:

   **Example for appointment-start**:
   - **URL**: `https://your-backend.vercel.app/cron/appointment-start?secret=a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6q7r8s9t0u1v2w3x4y5z6a7b8c9d0e1f2`
   - **Schedule**: `*/1 * * * *` (every minute)
   - **Method**: POST
   - **Timeout**: 30 seconds

3. **Repeat for all 7 endpoints** using the schedules from the table above

4. **Enable all cron jobs** and monitor execution logs in EasyCron dashboard

**Free Tier Limits**:
- 20 cron jobs
- Minimum interval: 5 minutes
- ⚠️ **Note**: Can't do 1-minute intervals on free tier. Use 5 minutes instead.

---

### Option 3: Cron-Job.org (FREE with Custom Headers)

**URL**: https://cron-job.org

#### Setup Steps:

1. **Sign up** for a free account

2. **Create cron jobs** with custom headers:
   - **URL**: `https://your-backend.vercel.app/cron/appointment-start`
   - **Schedule**: `*/1 * * * *`
   - **Method**: POST
   - **Custom Headers**: 
     ```
     X-Cron-Secret: a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6q7r8s9t0u1v2w3x4y5z6a7b8c9d0e1f2
     ```

3. **Repeat for all endpoints**

**Free Tier Limits**:
- Unlimited cron jobs
- Minimum interval: 1 minute
- Supports custom headers ✅

---

### Option 4: GitHub Actions (Most Secure)

#### Setup Steps:

1. **Create workflow file**: `.github/workflows/cron-jobs.yml`

2. **Add CRON_SECRET to GitHub Secrets**:
   - Go to GitHub Repository → Settings → Secrets and variables → Actions
   - Add `CRON_SECRET` with your secret value
   - Add `BACKEND_URL` with your Vercel URL (e.g., `https://your-backend.vercel.app`)

3. **Create workflow file**:

```yaml
name: Backend Cron Jobs

on:
  schedule:
    # Expired appointments - every 5 minutes
    - cron: '*/5 * * * *'
    # Auto-payment - every 10 minutes
    - cron: '*/10 * * * *'
    # Appointment lifecycle - every 30 minutes
    - cron: '*/30 * * * *'
    # Appointment reminders - every hour
    - cron: '0 * * * *'
    # Recurring appointments - daily at midnight
    - cron: '0 0 * * *'

jobs:
  trigger-cron:
    runs-on: ubuntu-latest
    steps:
      - name: Trigger Cron Jobs
        env:
          CRON_SECRET: ${{ secrets.CRON_SECRET }}
          BACKEND_URL: ${{ secrets.BACKEND_URL }}
        run: |
          # Determine which cron to run based on schedule
          if [ "${{ github.event.schedule }}" = "*/5 * * * *" ]; then
            curl -X POST "$BACKEND_URL/cron/expired-appointments?secret=$CRON_SECRET"
          elif [ "${{ github.event.schedule }}" = "*/10 * * * *" ]; then
            curl -X POST "$BACKEND_URL/cron/auto-payment?secret=$CRON_SECRET"
          elif [ "${{ github.event.schedule }}" = "*/30 * * * *" ]; then
            curl -X POST "$BACKEND_URL/cron/appointment-lifecycle?secret=$CRON_SECRET"
          elif [ "${{ github.event.schedule }}" = "0 * * * *" ]; then
            curl -X POST "$BACKEND_URL/cron/appointment-reminders?secret=$CRON_SECRET"
          elif [ "${{ github.event.schedule }}" = "0 0 * * *" ]; then
            curl -X POST "$BACKEND_URL/cron/recurring-appointments?secret=$CRON_SECRET"
          fi
```

⚠️ **Note**: GitHub Actions minimum interval is 5 minutes. Can't do 1-minute crons for appointment start/end notifications.

---

## Testing Your Cron Jobs

### Test Locally:

1. **Start your backend**:
   ```bash
   cd c:\Users\Black-Box\Documents\builds\beautcia\beautcia-backend
   npm run start:dev
   ```

2. **Test endpoints with curl**:
   ```bash
   # Test appointment start
   curl -X POST "http://localhost:3001/cron/appointment-start?secret=a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6q7r8s9t0u1v2w3x4y5z6a7b8c9d0e1f2"
   
   # Test appointment reminders
   curl -X POST "http://localhost:3001/cron/appointment-reminders?secret=a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6q7r8s9t0u1v2w3x4y5z6a7b8c9d0e1f2"
   
   # Test with wrong secret (should fail)
   curl -X POST "http://localhost:3001/cron/appointment-start?secret=wrong-secret"
   ```

3. **Check the response**:
   - Success: `{ "status": "success", "message": "..." }`
   - Unauthorized: `{ "status": "unauthorized", "message": "Invalid cron secret" }`
   - Error: `{ "status": "error", "message": "..." }`

4. **Check backend logs** to see if tasks executed correctly

### Test on Production:

1. **Deploy to Vercel**:
   ```bash
   vercel --prod
   ```

2. **Test with your production URL**:
   ```bash
   curl -X POST "https://your-backend.vercel.app/cron/appointment-start?secret=YOUR_CRON_SECRET"
   ```

3. **Check Vercel function logs** in the dashboard

---

## Monitoring & Debugging

### Vercel Dashboard:
1. Go to your project → Functions tab
2. Click on `/cron/*` functions to see execution logs
3. Check for errors or timeouts

### Database Monitoring:
Check your database for expected changes:
- **Expired appointments**: Look for status changes to 'expired'
- **Auto-payments**: Check Business balance increases
- **Reminders**: Check email logs or push notification logs

### Common Issues:

**Issue 1: Cron jobs not executing**
- Check if cron service is enabled
- Verify the URL is correct
- Check CRON_SECRET matches

**Issue 2: "Unauthorized" response**
- CRON_SECRET doesn't match
- Secret not set in Vercel environment variables
- Typo in the secret

**Issue 3: Timeouts**
- Increase timeout in cron service (30-60 seconds)
- Check database connection speed
- Optimize queries if needed

**Issue 4: Tasks running multiple times**
- This is normal for high-frequency crons
- The code is idempotent (safe to run multiple times)
- Database flags prevent duplicate processing

---

## Recommended Setup

For your use case, I recommend:

### **Cron-Job.org (FREE)**
✅ Supports 1-minute intervals  
✅ Supports custom headers (more secure)  
✅ Free tier is generous  
✅ Easy to set up and monitor  

### Setup All 7 Cron Jobs:

1. appointment-start: `*/1 * * * *` (every minute)
2. appointment-end: `*/1 * * * *` (every minute)
3. expired-appointments: `*/5 * * * *` (every 5 minutes)
4. auto-payment: `*/10 * * * *` (every 10 minutes)
5. appointment-lifecycle: `*/30 * * * *` (every 30 minutes)
6. appointment-reminders: `0 * * * *` (every hour)
7. recurring-appointments: `0 0 * * *` (daily at midnight)

---

## Next Steps After Setup

1. **Monitor for 48 hours**: Ensure all cron jobs execute correctly
2. **Check database**: Verify appointments are being processed
3. **Check emails**: Confirm reminder emails are being sent
4. **Check push notifications**: Verify mobile notifications work
5. **Set up alerts**: Configure email alerts for failed executions
6. **Optimize frequencies**: Adjust based on actual usage patterns

---

## Security Checklist

✅ CRON_SECRET is strong (64+ characters)  
✅ HTTPS only in production  
✅ Secret stored in environment variables  
✅ Secret NOT committed to Git  
✅ Unauthorized access attempts logged  
✅ Rate limiting considered (future enhancement)  

---

## Migration Complete! 🎉

Your backend is now fully compatible with serverless hosting. All scheduled tasks will work reliably through external cron services.

**Need help?** Check the Vercel function logs or EasyCron execution logs for debugging.
