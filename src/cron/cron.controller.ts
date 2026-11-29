import { Controller, Post, Logger, Req } from '@nestjs/common';
import { SchedulerService } from '../scheduler/scheduler.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ScheduledNotificationsService } from '../notifications/scheduled-notifications.service';

@Controller('cron')
export class CronController {
  private readonly logger = new Logger(CronController.name);

  constructor(
    private readonly schedulerService: SchedulerService,
    private readonly notificationsService: NotificationsService,
    private readonly scheduledNotificationsService: ScheduledNotificationsService,
  ) {}

  /**
   * Background work now runs in beautcia-scheduler-worker (Cloudflare).
   * The backend endpoints are disabled unless CRON_EXECUTION_MODE=backend, so
   * a leftover cron-job.org schedule cannot double-send or double-refund even
   * when the env var was never configured.
   */
  private blocked(req: any): { status: string; message: string } | null {
    const mode = (process.env.CRON_EXECUTION_MODE || '').toLowerCase();
    if (mode !== 'backend') {
      return {
        status: 'disabled',
        message:
          'Background jobs run on the Cloudflare worker. Set CRON_EXECUTION_MODE=backend to run them here.',
      };
    }
    if (!this.validateCronSecret(req)) {
      return { status: 'unauthorized', message: 'Invalid cron secret' };
    }
    return null;
  }

  // Security: Validate cron secret to prevent unauthorized access
  private validateCronSecret(req: any): boolean {
    // Accept secret from query parameter for Vercel Crons or header for third-party services
    const secret = req.headers['x-cron-secret'] || req.query['secret'];
    const isValid = secret === process.env.CRON_SECRET;

    if (!isValid) {
      this.logger.warn('Invalid cron secret attempt from IP: ' + req.ip);
    }

    return isValid;
  }

  @Post('appointment-start')
  async triggerAppointmentStart(@Req() req: any) {
    const blocked = this.blocked(req);
    if (blocked) return blocked;

    try {
      this.logger.log('Triggering appointment start notifications...');
      await this.schedulerService.handleAppointmentStart();
      return {
        status: 'success',
        message: 'Appointment start notifications processed',
      };
    } catch (error) {
      this.logger.error('Error processing appointment start:', error);
      return {
        status: 'error',
        message: 'Failed to process appointment start notifications',
      };
    }
  }

  @Post('appointment-end')
  async triggerAppointmentEnd(@Req() req: any) {
    const blocked = this.blocked(req);
    if (blocked) return blocked;

    try {
      this.logger.log('Triggering appointment end notifications...');
      await this.schedulerService.handleAppointmentEnd();
      return {
        status: 'success',
        message: 'Appointment end notifications processed',
      };
    } catch (error) {
      this.logger.error('Error processing appointment end:', error);
      return {
        status: 'error',
        message: 'Failed to process appointment end notifications',
      };
    }
  }

  @Post('expired-appointments')
  async triggerExpiredAppointments(@Req() req: any) {
    const blocked = this.blocked(req);
    if (blocked) return blocked;

    try {
      this.logger.log('Triggering expired appointments cleanup...');
      await this.schedulerService.handleExpiredPendingAppointments();
      return { status: 'success', message: 'Expired appointments processed' };
    } catch (error) {
      this.logger.error('Error processing expired appointments:', error);
      return {
        status: 'error',
        message: 'Failed to process expired appointments',
      };
    }
  }

  @Post('auto-payment')
  async triggerAutoPayment(@Req() req: any) {
    const blocked = this.blocked(req);
    if (blocked) return blocked;

    try {
      this.logger.log('Triggering auto-payment processing...');
      await this.schedulerService.handleAutoPaymentProcessing();
      return { status: 'success', message: 'Auto-payments processed' };
    } catch (error) {
      this.logger.error('Error processing auto-payment:', error);
      return { status: 'error', message: 'Failed to process auto-payments' };
    }
  }

  @Post('appointment-reminders')
  async triggerAppointmentReminders(@Req() req: any) {
    const blocked = this.blocked(req);
    if (blocked) return blocked;

    try {
      this.logger.log('Triggering appointment reminders...');
      await this.notificationsService.handleAppointmentReminders();
      return { status: 'success', message: 'Appointment reminders sent' };
    } catch (error) {
      this.logger.error('Error processing appointment reminders:', error);
      return {
        status: 'error',
        message: 'Failed to send appointment reminders',
      };
    }
  }

  @Post('recurring-appointments')
  async triggerRecurringAppointments(@Req() req: any) {
    const blocked = this.blocked(req);
    if (blocked) return blocked;

    try {
      this.logger.log('Triggering recurring appointments...');
      await this.notificationsService.handleRecurringAppointments();
      return { status: 'success', message: 'Recurring appointments processed' };
    } catch (error) {
      this.logger.error('Error processing recurring appointments:', error);
      return {
        status: 'error',
        message: 'Failed to process recurring appointments',
      };
    }
  }

  @Post('appointment-lifecycle')
  async triggerAppointmentLifecycle(@Req() req: any) {
    const blocked = this.blocked(req);
    if (blocked) return blocked;

    try {
      this.logger.log('Triggering appointment lifecycle...');
      await this.notificationsService.processAppointmentLifecycle();
      return { status: 'success', message: 'Appointment lifecycle processed' };
    } catch (error) {
      this.logger.error('Error processing appointment lifecycle:', error);
      return {
        status: 'error',
        message: 'Failed to process appointment lifecycle',
      };
    }
  }

  @Post('cancellation-refunds')
  async triggerCancellationRefunds(@Req() req: any) {
    const blocked = this.blocked(req);
    if (blocked) return blocked;

    try {
      this.logger.log('Triggering cancellation refunds...');
      await this.schedulerService.handleCancellationRefunds();
      return { status: 'success', message: 'Cancellation refunds processed' };
    } catch (error) {
      this.logger.error('Error processing cancellation refunds:', error);
      return {
        status: 'error',
        message: 'Failed to process cancellation refunds',
      };
    }
  }

  @Post('reschedule-notifications')
  async triggerRescheduleNotifications(@Req() req: any) {
    const blocked = this.blocked(req);
    if (blocked) return blocked;

    try {
      this.logger.log('Triggering reschedule notifications...');
      await this.schedulerService.handleRescheduleNotifications();
      return { status: 'success', message: 'Reschedule notifications sent' };
    } catch (error) {
      this.logger.error('Error processing reschedule notifications:', error);
      return {
        status: 'error',
        message: 'Failed to send reschedule notifications',
      };
    }
  }

  @Post('scheduled-notifications')
  async triggerScheduledNotifications(@Req() req: any) {
    const blocked = this.blocked(req);
    if (blocked) return blocked;

    try {
      this.logger.log('Triggering scheduled notifications processor...');
      const result =
        await this.scheduledNotificationsService.processDueScheduledNotifications();
      return { status: 'success', ...result };
    } catch (error) {
      this.logger.error('Error processing scheduled notifications:', error);
      return {
        status: 'error',
        message: 'Failed to process scheduled notifications',
      };
    }
  }
}
