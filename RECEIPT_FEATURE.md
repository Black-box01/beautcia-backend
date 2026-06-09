# Email Receipt Generation Feature

## Overview

When a client pays for an appointment using their wallet balance, Beautcia automatically generates a professional branded receipt image and sends it to the client's email as an attachment. The receipt follows a modern SaaS-style design with Beautcia's brand colors and logo.

---

## How It Works

### Payment Flow

1. **Client creates booking** with payment method = `balance` (wallet)
2. **Payment is processed** - amount deducted from client's wallet
3. **Booking is created** with status `held_in_escrow`
4. **Receipt generation triggered** asynchronously
5. **Receipt HTML generated** using brand template
6. **Image created** using Puppeteer (headless Chrome)
7. **Email sent** with receipt image as PNG attachment
8. **Client receives email** with downloadable receipt

### Fallback Mechanism

If image generation fails:
- System logs the error
- Sends HTML email without attachment
- Payment flow continues normally (not blocked)

---

## Technical Architecture

### Components

1. **Receipt Utils** (`src/email/receipt-utils.ts`)
   - Generates unique receipt numbers
   - Format: `BTA-YYYYMMDD-XXXXX`
   - Generates transaction IDs

2. **Receipt Template** (`src/email/receipt-template.ts`)
   - Generates HTML for receipt
   - Uses brand colors (#FF3B8D)
   - Includes all payment details
   - Professional SaaS-style layout

3. **Receipt Service** (`src/email/receipt.service.ts`)
   - Converts HTML to PNG image
   - Uses Puppeteer (headless Chrome)
   - Handles errors gracefully
   - Returns null on failure (triggers fallback)

4. **Email Service** (`src/email/email.service.ts`)
   - Updated to support attachments
   - New method: `sendEmailWithAttachment()`
   - Sends receipt as PNG attachment

5. **Booking Service** (`src/bookings/booking.service.ts`)
   - Triggers receipt generation after payment
   - Asks ReceiptService to generate image
   - Sends email with attachment
   - Handles failures gracefully

---

## File Structure

```
beautcia-backend/
├── src/
│   ├── email/
│   │   ├── email.service.ts          # Updated with attachment support
│   │   ├── email.module.ts           # Exports ReceiptService
│   │   ├── receipt-utils.ts          # Receipt number generator
│   │   ├── receipt-template.ts       # HTML template generator
│   │   └── receipt.service.ts        # Image generation service
│   └── bookings/
│       └── booking.service.ts        # Triggers receipt emails
├── public/
│   └── logo.png                      # Beautcia logo for receipts
├── scripts/
│   └── test-receipt-generation.ts    # Test script
├── .env                              # RECEIPT_LOGO_URL config
├── vercel.json                       # Puppeteer config
└── package.json                      # puppeteer-core dependency
```

---

## Configuration

### Environment Variables

Add to `.env` file:
```env
RECEIPT_LOGO_URL=https://beautcia-backend.vercel.app/logo.png
```

Add to Vercel Dashboard (Production):
```
RECEIPT_LOGO_URL=https://beautcia-backend.vercel.app/logo.png
PUPPETEER_SKIP_DOWNLOAD=true
```

### Dependencies

```bash
npm install puppeteer-core
```

---

## Receipt Design

### Brand Colors

- **Primary Pink**: `#FF3B8D`
- **Light Pink Background**: `#FFF7FA`
- **Page Background**: `#F9F2F5`
- **Border Pink**: `#F6D8E5`
- **Success Green**: `#22C55E`

### Layout Sections

1. **Header**
   - Beautcia logo + brand name
   - "RECEIPT" title
   - Tagline: "Book. Pay. Glow."

2. **Receipt Metadata**
   - Receipt number
   - Date and time
   - 3-column layout with icons

3. **Billing Section**
   - Billed To (client info)
   - Service Provider (business info)
   - 2-column layout

4. **Service & Appointment Details**
   - Service name
   - Appointment date/time
   - Location
   - Row-based layout with icons

5. **Payment Summary**
   - Service amount
   - Booking fee
   - Discount
   - Total paid (large pink text)

6. **Transaction Information**
   - Payment method
   - Status (green "Paid")
   - Transaction ID
   - Payment date

7. **Thank You Section**
   - Heart icon
   - Thank you message
   - "Team Beautcia" signature

8. **Footer**
   - Pink bar with social links
   - Email and website
   - Disclaimer text

---

## Testing

### Local Testing

1. **Install dependencies**:
   ```bash
   npm install puppeteer-core
   ```

2. **Run test script**:
   ```bash
   npx ts-node scripts/test-receipt-generation.ts
   ```

3. **Check output**:
   - `test-receipt.png` file should be created
   - Should show professional receipt design
   - Check all details are correct

### Production Testing

1. **Deploy to Vercel**:
   ```bash
   vercel --prod
   ```

2. **Create test booking** with wallet payment

3. **Check email**:
   - Should receive receipt email
   - Should have PNG attachment
   - Attachment should be downloadable

4. **Check Vercel logs**:
   - Look for "Receipt email sent" message
   - Check for any errors

---

## Troubleshooting

### Issue: Receipt image not generating

**Symptoms**:
- Email sent without attachment
- Logs show "image generation failed"

**Possible Causes**:
1. Puppeteer not installed
2. Chromium not available on Vercel
3. Timeout during generation

**Solutions**:
```bash
# Reinstall puppeteer-core
npm install puppeteer-core

# Check Vercel environment variables
vercel env ls production

# Ensure PUPPETEER_SKIP_DOWNLOAD=true is set
```

### Issue: Logo not showing in receipt

**Symptoms**:
- Receipt shows broken image
- Logo doesn't appear

**Solutions**:
1. Check `RECEIPT_LOGO_URL` is set correctly
2. Verify logo.png exists in `public/` directory
3. Test logo URL in browser: `https://beautcia-backend.vercel.app/logo.png`

### Issue: Email not sent

**Symptoms**:
- No receipt email received
- Payment successful but no email

**Solutions**:
1. Check email configuration in `.env`
2. Verify `EMAIL_HOST`, `EMAIL_USER`, `EMAIL_PASS` are set
3. Check Vercel logs for email errors
4. Test email service manually

### Issue: Puppeteer timeout on Vercel

**Symptoms**:
- Function timeout error
- Receipt generation takes too long

**Solutions**:
1. Increase Vercel function timeout (max 60s for Hobby, 300s for Pro)
2. Optimize HTML template (reduce complexity)
3. Use simpler fonts
4. Check serverless function memory limit

---

## Customization

### Update Brand Colors

Edit `src/email/receipt-template.ts`:

```typescript
// Change these values
const brandColors = {
  primary: '#FF3B8D',      // Main pink
  lightBg: '#FFF7FA',      // Light pink background
  pageBg: '#F9F2F5',       // Page background
  border: '#F6D8E5',       // Border color
};
```

### Update Logo

1. Replace `public/logo.png` with new logo
2. Update `RECEIPT_LOGO_URL` in .env and Vercel
3. Redeploy to Vercel

### Modify Receipt Layout

Edit the HTML template in `src/email/receipt-template.ts`:
- All styles are inline
- Uses standard HTML/CSS
- Test changes with test script

### Add More Fields

Update `ReceiptData` interface in `receipt-template.ts`:
```typescript
export interface ReceiptData {
  // Add new field
  newField: string;
  // ... existing fields
}
```

Then update the HTML template to display it.

---

## Performance Considerations

### Image Generation Time

- **Average**: 2-5 seconds
- **Timeout**: 10 seconds (configured in ReceiptService)
- **Impact**: Async (doesn't block payment response)

### Memory Usage

- **Puppeteer**: ~50-100MB per generation
- **Image Size**: ~200-500KB (PNG)
- **Vercel Limit**: 1024MB (Hobby), 3008MB (Pro)

### Optimization Tips

1. **Use puppeteer-core** (smaller bundle)
2. **Reuse browser instance** (if possible in serverless)
3. **Optimize HTML** (minimal CSS, no external resources)
4. **Use system fonts** (avoid font downloads)

---

## Security

### CRON_SECRET Protection

- Receipt generation doesn't use CRON_SECRET
- Only triggered internally after payment
- Not exposed via public API

### Email Privacy

- Receipt only sent to client's email
- Contains client-specific information
- No sensitive payment data (only amount)

### Puppeteer Security

- Runs in sandboxed mode
- No network access needed
- Generates image from local HTML

---

## Future Enhancements

### Potential Features

1. **PDF receipts** (already supported in ReceiptService)
2. **SMS receipts** with link to download
3. **WhatsApp sharing** button
4. **QR code** on receipt for verification
5. **Multi-language** receipts
6. **Custom branding** per business
7. **Receipt history** in app
8. **Download from app** directly

### Implementation Notes

All future enhancements should:
- Maintain async processing
- Have fallback mechanisms
- Not block payment flow
- Log errors appropriately

---

## Support

For issues or questions:
- Check Vercel function logs
- Run local test script
- Review this documentation
- Check error messages in console

---

## Changelog

### Version 1.0 (June 2026)
- Initial implementation
- PNG receipt generation
- Email attachment support
- Fallback to HTML email
- Brand-compliant design
- Puppeteer integration
