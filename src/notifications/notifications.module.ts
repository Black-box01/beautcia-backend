import { Module } from '@nestjs/common';
// Changed from './notifications.service' to use index-based import
import { NotificationsService } from '.';
import { ScheduledNotificationsService } from './scheduled-notifications.service';
import { NotificationsController } from './notifications.controller';
import { DatabaseModule } from '../database/database.module';
import { EmailModule } from '../email/email.module';
import { ScheduleModule } from '@nestjs/schedule';

@Module({
  imports: [DatabaseModule, EmailModule, ScheduleModule.forRoot()],
  controllers: [NotificationsController],
  providers: [NotificationsService, ScheduledNotificationsService],
  exports: [NotificationsService, ScheduledNotificationsService],
})
export class NotificationsModule {}
