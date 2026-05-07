# 🔧 Backend Analytics Integration Guide

## ✅ What's Been Created

### 1. Analytics Module Structure
```
beautcia-backend/src/analytics/
├── analytics.service.ts      # Core analytics service with event tracking
├── analytics.controller.ts   # API endpoints for analytics data
└── analytics.module.ts       # NestJS module
```

### 2. Features Implemented

#### Event Tracking (analytics.service.ts)
- ✅ User registration tracking
- ✅ Email event tracking (sent, delivered, failed)
- ✅ Payment event tracking (initiated, success, failed, refunded)
- ✅ Appointment event tracking (created, confirmed, cancelled, completed)
- ✅ Business event tracking (created, profile completed)
- ✅ API error and performance tracking
- ✅ Batch event processing (queue with 30s intervals)
- ✅ High-priority event immediate sending

#### API Endpoints (analytics.controller.ts)
- ✅ `POST /analytics/event` - Track custom events
- ✅ `GET /analytics/events` - Get analytics events (Admin)
- ✅ `GET /analytics/conversion-funnel` - Get conversion data (Admin)
- ✅ `GET /analytics/campaign-performance` - Get campaign metrics (Admin)
- ✅ `GET /analytics/reports/daily` - Get daily report (Admin)
- ✅ `GET /analytics/reports/weekly` - Get weekly report (Admin)
- ✅ `GET /analytics/user-journey/:userId` - Get user journey

## 📋 Next Steps to Complete Integration

### Step 1: Install Required Package

```bash
cd beautcia-backend
npm install @nestjs/axios
```

### Step 2: Add Environment Variables

Add these to `beautcia-backend/.env`:

```env
# Analytics Configuration
TIKTOK_APP_ID=7608176195183640583
TIKTOK_APP_SECRET=TTz{your_app_secret_here}
CLARITY_PROJECT_ID=w7znkko0h6
```

### Step 3: Register Analytics Module

Update `beautcia-backend/src/app.module.ts`:

```typescript
import { AnalyticsModule } from './analytics/analytics.module';

@Module({
  imports: [
    // ... existing modules
    AnalyticsModule,  // Add this line
  ],
})
export class AppModule {}
```

### Step 4: Integrate into Existing Services

#### A. Email Service (`src/email/email.service.ts`)

```typescript
import { AnalyticsService } from '../analytics/analytics.service';

@Injectable()
export class EmailService {
  constructor(
    private readonly analytics: AnalyticsService,
    // ... other dependencies
  ) {}

  async sendEmail(to: string, subject: string, html: string, userId?: string) {
    try {
      // Your existing email sending logic
      await this.mailerService.sendMail({ to, subject, html });
      
      // Track email sent
      if (userId) {
        await this.analytics.trackEmailSent(userId, 'verification', to);
      }
      
      return { success: true };
    } catch (error) {
      // Track email failure
      if (userId) {
        await this.analytics.trackEmailFailed(userId, 'verification', error.message);
      }
      throw error;
    }
  }
}
```

#### B. Transactions/Payments Service (`src/transactions/transactions.service.ts`)

```typescript
import { AnalyticsService } from '../analytics/analytics.service';

@Injectable()
export class TransactionsService {
  constructor(
    private readonly analytics: AnalyticsService,
    // ... other dependencies
  ) {}

  async processPayment(userId: string, amount: number, appointmentId?: string) {
    const transactionId = `txn_${Date.now()}`;
    
    // Track payment initiated
    await this.analytics.trackPaymentInitiated(userId, amount, 'USD', transactionId);
    
    try {
      // Your existing payment processing logic
      const result = await this.flutterwave.processPayment({ amount, userId });
      
      // Track payment success
      await this.analytics.trackPaymentSuccess(userId, amount, 'USD', transactionId, appointmentId);
      
      return result;
    } catch (error) {
      // Track payment failure
      await this.analytics.trackPaymentFailed(userId, amount, error.message, transactionId);
      throw error;
    }
  }
}
```

#### C. Bookings/Appointments Service (`src/bookings/bookings.service.ts`)

```typescript
import { AnalyticsService } from '../analytics/analytics.service';

@Injectable()
export class BookingsService {
  constructor(
    private readonly analytics: AnalyticsService,
    // ... other dependencies
  ) {}

  async createAppointment(userId: string, businessId: string, appointmentData: any) {
    // Your existing appointment creation logic
    const appointment = await this.appointmentRepository.create(appointmentData);
    
    // Track appointment created
    await this.analytics.trackAppointmentCreated(
      userId,
      businessId,
      appointment.id,
      appointment.totalAmount
    );
    
    return appointment;
  }

  async confirmAppointment(appointmentId: string) {
    // Your existing confirmation logic
    const appointment = await this.appointmentRepository.update(appointmentId, { status: 'confirmed' });
    
    // Track appointment confirmed
    await this.analytics.trackAppointmentConfirmed(
      appointment.userId,
      appointment.businessId,
      appointmentId
    );
    
    return appointment;
  }

  async cancelAppointment(appointmentId: string, reason?: string) {
    // Your existing cancellation logic
    const appointment = await this.appointmentRepository.findOne(appointmentId);
    await this.appointmentRepository.update(appointmentId, { status: 'cancelled' });
    
    // Track appointment cancelled
    await this.analytics.trackAppointmentCancelled(
      appointment.userId,
      appointment.businessId,
      appointmentId,
      reason
    );
    
    return appointment;
  }
}
```

#### D. Users Service (`src/users/users.service.ts`)

```typescript
import { AnalyticsService } from '../analytics/analytics.service';

@Injectable()
export class UsersService {
  constructor(
    private readonly analytics: AnalyticsService,
    // ... other dependencies
  ) {}

  async register(userData: any) {
    // Your existing registration logic
    const user = await this.userRepository.create(userData);
    
    // Track user registration
    await this.analytics.trackUserRegistration(
      user.id,
      user.email,
      user.role,
      userData.referralCode
    );
    
    return user;
  }
}
```

#### E. Business Service (`src/business/business.service.ts`)

```typescript
import { AnalyticsService } from '../analytics/analytics.service';

@Injectable()
export class BusinessService {
  constructor(
    private readonly analytics: AnalyticsService,
    // ... other dependencies
  ) {}

  async createBusiness(userId: string, businessData: any) {
    // Your existing business creation logic
    const business = await this.businessRepository.create(businessData);
    
    // Track business created
    await this.analytics.trackBusinessCreated(business.id, userId, business.name);
    
    return business;
  }

  async updateBusinessProfile(businessId: string, updates: any) {
    // Your existing update logic
    const business = await this.businessRepository.update(businessId, updates);
    
    // Calculate completion percentage
    const completion = this.calculateProfileCompletion(business);
    
    // Track profile completion
    if (completion === 100) {
      await this.analytics.trackBusinessProfileCompleted(businessId, business.userId, completion);
    }
    
    return business;
  }
}
```

### Step 5: Add Performance Middleware (Optional)

Create `src/middleware/analytics.middleware.ts`:

```typescript
import { Injectable, NestMiddleware } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { AnalyticsService } from '../analytics/analytics.service';

@Injectable()
export class AnalyticsMiddleware implements NestMiddleware {
  constructor(private readonly analytics: AnalyticsService) {}

  use(req: Request, res: Response, next: NextFunction) {
    const startTime = Date.now();
    
    // Track when response finishes
    res.on('finish', () => {
      const duration = Date.now() - startTime;
      
      // Track slow requests (> 1000ms)
      if (duration > 1000) {
        this.analytics.trackApiPerformance(
          req.originalUrl,
          duration,
          req.method,
          res.statusCode
        );
      }
      
      // Track errors
      if (res.statusCode >= 400) {
        this.analytics.trackApiError(
          req.originalUrl,
          res.statusMessage,
          res.statusCode,
          req.user?.id
        );
      }
    });
    
    next();
  }
}
```

## 📊 Analytics API Usage Examples

### Track Custom Event

```bash
curl -X POST https://your-api.com/analytics/event \
  -H "Content-Type: application/json" \
  -d '{
    "event_type": "custom_event",
    "user_id": "user123",
    "properties": {
      "action": "button_click",
      "screen": "home"
    },
    "value": 10,
    "currency": "USD"
  }'
```

### Get Analytics Events (Admin)

```bash
curl -X GET "https://your-api.com/analytics/events?startDate=2026-04-01&endDate=2026-04-24" \
  -H "Authorization: Bearer YOUR_ADMIN_TOKEN"
```

### Get Conversion Funnel (Admin)

```bash
curl -X GET https://your-api.com/analytics/conversion-funnel \
  -H "Authorization: Bearer YOUR_ADMIN_TOKEN"
```

### Get Daily Report (Admin)

```bash
curl -X GET "https://your-api.com/analytics/reports/daily?date=2026-04-24" \
  -H "Authorization: Bearer YOUR_ADMIN_TOKEN"
```

### Get User Journey

```bash
curl -X GET https://your-api.com/analytics/user-journey/user123 \
  -H "Authorization: Bearer YOUR_USER_TOKEN"
```

## 🎯 Event Types Available

See `AnalyticsEventType` enum in `analytics.service.ts` for all available event types:

- User Events: `USER_REGISTERED`, `USER_LOGIN`, `EMAIL_VERIFIED`
- Email Events: `EMAIL_SENT`, `EMAIL_DELIVERED`, `EMAIL_FAILED`
- Payment Events: `PAYMENT_INITIATED`, `PAYMENT_SUCCESS`, `PAYMENT_FAILED`
- Appointment Events: `APPOINTMENT_CREATED`, `APPOINTMENT_CONFIRMED`, `APPOINTMENT_CANCELLED`
- Business Events: `BUSINESS_CREATED`, `BUSINESS_PROFILE_COMPLETED`
- System Events: `API_ERROR`, `API_PERFORMANCE`

## 🧪 Testing

### 1. Test Event Tracking

```typescript
// In any service
await this.analytics.trackEvent({
  event_type: AnalyticsEventType.USER_REGISTERED,
  user_id: 'test123',
  properties: { test: true },
});
```

### 2. Check Logs

Analytics events are logged with `[AnalyticsService]` prefix.

### 3. Monitor API Endpoints

Use Postman or curl to test the analytics API endpoints.

## 📝 Notes

- Events are queued and processed in batches every 30 seconds
- High-priority events (payments, registrations) are sent immediately
- All analytics endpoints (except event tracking) require authentication
- Admin-only endpoints require `super_admin` role
- Failed API calls to TikTok/Clarity are logged but don't break the app
- The system gracefully handles missing credentials

## 🚀 After Integration

1. Monitor your analytics dashboards:
   - Microsoft Clarity: https://clarity.microsoft.com
   - TikTok: https://business.tiktok.com

2. Check backend logs for analytics events

3. Use the API endpoints to pull reports and conversion data

4. Set up admin dashboard to display analytics (optional)
