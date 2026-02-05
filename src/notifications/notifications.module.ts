import { Module } from '@nestjs/common';
// Changed from './notifications.service' to use index-based import
import { NotificationsService } from '.';
import { DatabaseModule } from '../database/database.module';
import { EmailModule } from '../email/email.module';
import { ScheduleModule } from '@nestjs/schedule';

@Module({
  imports: [DatabaseModule, EmailModule, ScheduleModule.forRoot()],
  providers: [NotificationsService],
  exports: [NotificationsService],
})
export class NotificationsModule {}
