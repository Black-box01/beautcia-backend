import { Module } from '@nestjs/common';
import { CronController } from './cron.controller';
import { SchedulerModule } from '../scheduler/scheduler.module';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports: [SchedulerModule, NotificationsModule],
  controllers: [CronController],
})
export class CronModule {}
