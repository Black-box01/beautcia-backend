import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { DatabaseModule } from './database/database.module';
import { ConfigModule } from '@nestjs/config';
import { UserModule } from './users/user.module';
import { ServiceModule } from './services/service.module';
import { BookingModule } from './bookings/booking.module';
import { BookingPaymentsModule } from './booking-payments/booking-payments.module';
import { MessagingModule } from './messaging/messaging.module';
import { SupportModule } from './support/support.module';
import { EmailModule } from './email/email.module';
import { BusinessModule } from './business/business.module';
import { StaffModule } from './staff/staff.module';
import { ReviewsModule } from './reviews';
import { ImagesModule } from './images/images.module';
import { CloudinaryModule } from './cloudinary/cloudinary.module';
// Changed from './notifications/notifications.module' to use index-based import
import { NotificationsModule } from './notifications';
import { HealthController } from './health.controller';
import { WithdrawalModule } from './withdrawals/withdrawal.module';
import { RedirectModule } from './redirect/redirect.module';
import { TransactionModule } from './transactions/transaction.module';
import { ReportsModule } from './reports/reports.module';
import { SchedulerModule } from './scheduler/scheduler.module';
import { CronModule } from './cron/cron.module';
import { VisitorAnalyticsModule } from './visitor-analytics/visitor-analytics.module';
import { SocialAnalyticsModule } from './social-analytics/social-analytics.module';
import { AnalyticsModule } from './analytics/analytics.module';
import { BlogModule } from './blog/blog.module';
import { FaqModule } from './faq/faq.module';
import { TestimonialsModule } from './testimonials/testimonials.module';
import { SiteContentModule } from './site-content/site-content.module';
import { AuditLogModule } from './audit-log/audit-log.module';
import { AppVersionModule } from './app-version/app-version.module';
import { CacheModule } from './cache/cache.module';
import { PlatformSettingsModule } from './platform-settings/platform-settings.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    DatabaseModule,
    AuthModule,
    UserModule,
    BusinessModule,
    StaffModule,
    ServiceModule,
    BookingModule,
    BookingPaymentsModule,
    ReviewsModule,
    MessagingModule,
    EmailModule,
    SupportModule,
    ImagesModule,
    CloudinaryModule,
    NotificationsModule,
    WithdrawalModule,
    RedirectModule,
    TransactionModule,
    ReportsModule,
    SchedulerModule,
    CronModule,
    VisitorAnalyticsModule,
    SocialAnalyticsModule,
    AnalyticsModule,
    BlogModule,
    FaqModule,
    TestimonialsModule,
    SiteContentModule,
    AuditLogModule,
    AppVersionModule,
    CacheModule,
    PlatformSettingsModule,
  ],
  controllers: [AppController, HealthController],
  providers: [AppService],
})
export class AppModule {}
