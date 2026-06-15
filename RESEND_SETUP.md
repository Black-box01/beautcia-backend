# Resend Email Setup Guide

## Overview

Beautcia now uses **Resend** for email delivery instead of SMTP/Gmail. Resend provides better deliverability, detailed analytics, and is optimized for transactional emails.

## What Changed

### ❌ Before (SMTP/Gmail)
- Used Gmail SMTP (`smtp.gmail.com`)
- Required Gmail app password
- SMTP configuration (host, port, secure, user, pass)
- Nodemailer library

### ✅ After (Resend)
- Uses Resend API
- Simple API key authentication
- Better deliverability
- Email analytics dashboard
- Resend SDK library

## Setup Instructions

### Step 1: Get Your Resend API Key

1. Go to [Resend.com](https://resend.com)
2. Sign in to your account
3. Navigate to **API Keys** section
4. Copy your API key (starts with `re_`)

### Step 2: Update Backend .env File

Replace the placeholder in `beautcia-backend/.env`:

```bash
# Old (removed):
EMAIL_PASS=duvuwubhemyyeyhv
EMAIL_USER=beautciaservices@gmail.com
EMAIL_HOST=smtp.gmail.com
EMAIL_PORT=465
EMAIL_SECURE=true

# New:
RESEND_API_KEY=re_your_actual_api_key_here
EMAIL_FROM=Beautcia@beautcia.com
```

### Step 3: Add to Vercel Environment Variables

```bash
cd beautcia-backend
vercel env add RESEND_API_KEY production
# Paste your Resend API key when prompted

vercel env add EMAIL_FROM production
# Enter: Beautcia@beautcia.com
```

Or add via Vercel Dashboard:
1. Go to your Vercel project
2. Settings → Environment Variables
3. Add `RESEND_API_KEY` and `EMAIL_FROM`

### Step 4: Deploy

```bash
cd beautcia-backend
git add .
git commit -m "feat: switch from SMTP to Resend for email delivery"
git push
vercel --prod
```

## Resend Domain Configuration (Important!)

To send emails from your custom domain (`Beautcia@beautcia.com`), you need to verify your domain in Resend:

### Step 1: Add Domain in Resend Dashboard

1. Go to **Domains** in Resend dashboard
2. Click **Add Domain**
3. Enter `beautcia.com`
4. Resend will provide DNS records

### Step 2: Add DNS Records

Add the following DNS records to your domain provider (wherever beautcia.com is hosted):

**SPF Record:**
```
Type: TXT
Name: @
Value: v=spf1 include:resend.com ~all
```

**DKIM Record:**
```
Type: TXT
Name: resend._domainkey
Value: (provided by Resend)
```

**MX Record (optional, for receiving emails):**
```
Type: MX
Name: @
Value: feedback-smtp.us-east-1.amazonses.com
Priority: 10
```

### Step 3: Verify Domain

- Wait for DNS propagation (usually 5-30 minutes)
- Resend will automatically verify your domain
- You'll receive a confirmation email

## Testing

### Test Email Sending

After deployment, test by:

1. **Creating a user account** - Should receive welcome email
2. **Requesting password reset** - Should receive OTP email
3. **Making a wallet payment** - Should receive receipt email
4. **Rescheduling appointment** - Should receive notification

### Check Resend Dashboard

1. Go to **Logs** in Resend dashboard
2. You should see all sent emails
3. Check delivery status, opens, clicks
4. Monitor for any bounces or complaints

## Email Types Sent via Resend

✅ Welcome emails (new user registration)  
✅ Password reset OTPs  
✅ Booking confirmations  
✅ Appointment reschedule notifications  
✅ Payment receipt emails (HTML table)  
✅ Email verification OTPs  

## Benefits of Resend

✅ **Better Deliverability** - Emails reach inbox, not spam  
✅ **Analytics** - Track opens, clicks, bounces  
✅ **Fast** - API-based, faster than SMTP  
✅ **Reliable** - 99.99% uptime SLA  
✅ **Easy** - Simple API, no complex SMTP config  
✅ **Scalable** - Handles high email volumes  
✅ **Compliant** - GDPR, CAN-SPAM compliant  
✅ **Support** - Webhooks, templates, scheduling  

## Pricing

Resend offers:
- **Free Tier**: 3,000 emails/month, 100 emails/day
- **Pro Tier**: $20/month for 50,000 emails
- **Scale Tier**: Custom pricing

Current usage should fit well within the free tier.

## Troubleshooting

### Issue: "RESEND_API_KEY not configured"
**Solution**: Add `RESEND_API_KEY` to .env and Vercel environment variables

### Issue: Emails not sending
**Check**:
1. API key is correct (starts with `re_`)
2. Domain is verified in Resend dashboard
3. Check Resend Logs for errors
4. Verify EMAIL_FROM matches verified domain

### Issue: Emails going to spam
**Solution**:
1. Verify your domain (SPF, DKIM records)
2. Don't use generic "from" addresses
3. Include unsubscribe link for marketing emails
4. Monitor bounce rate in Resend dashboard

### Issue: "Domain not verified"
**Solution**:
1. Add domain in Resend dashboard
2. Add DNS records (SPF, DKIM)
3. Wait for DNS propagation (5-30 min)
4. Check domain status in Resend dashboard

## Migration Notes

### What was removed:
- `nodemailer` package
- SMTP configuration (EMAIL_HOST, EMAIL_PORT, EMAIL_SECURE, EMAIL_USER, EMAIL_PASS)
- Gmail app password

### What was added:
- `resend` package
- RESEND_API_KEY environment variable
- Resend email service implementation

### Backward Compatibility:
- All existing email methods work the same
- Frontend doesn't need any changes
- Email templates remain unchanged
- Only the delivery mechanism changed

## API Reference

### Resend SDK Methods Used

```typescript
// Initialize Resend
const resend = new Resend(apiKey);

// Send email
await resend.emails.send({
  from: 'Beautcia@beautcia.com',
  to: 'user@example.com',
  subject: 'Welcome to Beautcia!',
  html: '<h1>Hello!</h1>',
  attachments: [
    {
      filename: 'receipt.png',
      content: base64String,
    }
  ]
});
```

## Support

- **Resend Docs**: https://resend.com/docs
- **Dashboard**: https://resend.com/dashboard
- **API Reference**: https://resend.com/docs/api-reference
- **Support**: support@resend.com

## Summary

Beautcia now uses Resend for reliable, fast email delivery. Just add your API key, verify your domain, and you're ready to go! 🚀
