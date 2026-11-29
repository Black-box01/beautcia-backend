import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { NotificationsService } from './notifications.service';

// Development account to exclude from tracking (same rule as the manual admin send endpoints)
const DEV_ACCOUNT_EMAIL = 'onyevide@gmail.com';

export interface CreateScheduleDto {
  title: string;
  body: string;
  channels: 'push' | 'email' | 'both';
  targetType: 'all' | 'role' | 'specific' | 'unverified';
  targetRole?: 'client' | 'business';
  targetUsers?: string[];
  recurrence: 'once' | 'daily' | 'weekly' | 'monthly';
  nextRunAt: string; // ISO string from the browser (timestamptz-correct)
}

export interface UpdateScheduleDto {
  title?: string;
  body?: string;
  channels?: 'push' | 'email' | 'both';
  targetType?: 'all' | 'role' | 'specific' | 'unverified';
  targetRole?: 'client' | 'business';
  targetUsers?: string[];
  recurrence?: 'once' | 'daily' | 'weekly' | 'monthly';
  nextRunAt?: string;
  action?: 'pause' | 'resume';
}

interface ScheduleCreator {
  id: string;
  name: string;
  email: string;
}

@Injectable()
export class ScheduledNotificationsService {
  private readonly logger = new Logger(ScheduledNotificationsService.name);

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly notificationsService: NotificationsService,
  ) {}

  // ---------------------------------------------------------------- CRUD

  async createSchedule(dto: CreateScheduleDto, creator: ScheduleCreator) {
    const title = (dto.title ?? '').trim();
    const body = (dto.body ?? '').trim();
    if (!title || !body) {
      throw new Error('Title and body are required');
    }

    const channels = dto.channels ?? 'push';
    if (!['push', 'email', 'both'].includes(channels)) {
      throw new Error("Invalid channels. Use 'push', 'email' or 'both'");
    }

    const targetType = dto.targetType ?? 'all';
    if (!['all', 'role', 'specific', 'unverified'].includes(targetType)) {
      throw new Error(
        "Invalid targetType. Use 'all', 'role', 'specific' or 'unverified'",
      );
    }
    if (
      targetType === 'role' &&
      !['client', 'business'].includes(dto.targetRole ?? '')
    ) {
      throw new Error(
        "targetRole must be 'client' or 'business' when targetType is 'role'",
      );
    }
    if (
      targetType === 'specific' &&
      (!Array.isArray(dto.targetUsers) || dto.targetUsers.length === 0)
    ) {
      throw new Error(
        'targetUsers must contain at least one user id when targetType is specific',
      );
    }

    const recurrence = dto.recurrence ?? 'once';
    if (!['once', 'daily', 'weekly', 'monthly'].includes(recurrence)) {
      throw new Error(
        "Invalid recurrence. Use 'once', 'daily', 'weekly' or 'monthly'",
      );
    }

    const nextRun = new Date(dto.nextRunAt);
    if (isNaN(nextRun.getTime())) {
      throw new Error('nextRunAt must be a valid ISO date/time');
    }
    if (nextRun.getTime() <= Date.now()) {
      throw new Error('nextRunAt must be in the future');
    }

    const rows = await this.databaseService.query(
      `INSERT INTO "ScheduledNotification"
         ("title", "body", "channels", "targetType", "targetRole", "targetUsers",
          "recurrence", "nextRunAt", "status", "createdById", "createdByName", "createdByEmail")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'active', $9, $10, $11)
       RETURNING *`,
      [
        title,
        body,
        channels,
        targetType,
        targetType === 'role' ? dto.targetRole : null,
        targetType === 'specific' ? JSON.stringify(dto.targetUsers) : null,
        recurrence,
        nextRun.toISOString(),
        creator.id,
        creator.name,
        creator.email,
      ],
    );
    this.logger.log(
      `Scheduled notification created: ${title} (${recurrence}) -> ${nextRun.toISOString()}`,
    );
    return rows[0];
  }

  async listSchedules() {
    return this.databaseService.query(
      `SELECT * FROM "ScheduledNotification" ORDER BY
         CASE WHEN "status" = 'active' THEN 0 ELSE 1 END, "nextRunAt" ASC`,
    );
  }

  async updateSchedule(id: string, dto: UpdateScheduleDto) {
    const existing = await this.getScheduleOrThrow(id);
    if (!['active', 'paused'].includes(existing.status)) {
      throw new Error(
        `Schedule cannot be edited in status '${existing.status}'`,
      );
    }

    // Pause / resume toggles are exclusive with field edits
    if (dto.action === 'pause' || dto.action === 'resume') {
      const newStatus = dto.action === 'pause' ? 'paused' : 'active';
      const rows = await this.databaseService.query(
        `UPDATE "ScheduledNotification" SET "status" = $2, "updatedAt" = NOW()
         WHERE "id" = $1 RETURNING *`,
        [id, newStatus],
      );
      return rows[0];
    }

    // Validate any provided fields before writing
    if (dto.channels && !['push', 'email', 'both'].includes(dto.channels)) {
      throw new Error("Invalid channels. Use 'push', 'email' or 'both'");
    }
    if (
      dto.targetType &&
      !['all', 'role', 'specific', 'unverified'].includes(dto.targetType)
    ) {
      throw new Error(
        "Invalid targetType. Use 'all', 'role', 'specific' or 'unverified'",
      );
    }
    const effectiveTargetType = dto.targetType ?? existing.targetType;
    const effectiveTargetRole = dto.targetRole ?? existing.targetRole;
    const effectiveTargetUsers = dto.targetUsers ?? existing.targetUsers;
    if (
      effectiveTargetType === 'role' &&
      !['client', 'business'].includes(effectiveTargetRole ?? '')
    ) {
      throw new Error(
        "targetRole must be 'client' or 'business' when targetType is 'role'",
      );
    }
    if (
      effectiveTargetType === 'specific' &&
      (!Array.isArray(effectiveTargetUsers) ||
        effectiveTargetUsers.length === 0)
    ) {
      throw new Error(
        'targetUsers must contain at least one user id when targetType is specific',
      );
    }
    if (
      dto.recurrence &&
      !['once', 'daily', 'weekly', 'monthly'].includes(dto.recurrence)
    ) {
      throw new Error(
        "Invalid recurrence. Use 'once', 'daily', 'weekly' or 'monthly'",
      );
    }
    let nextRunIso: string | null = null;
    if (dto.nextRunAt !== undefined) {
      const nextRun = new Date(dto.nextRunAt);
      if (isNaN(nextRun.getTime())) {
        throw new Error('nextRunAt must be a valid ISO date/time');
      }
      if (nextRun.getTime() <= Date.now()) {
        throw new Error('nextRunAt must be in the future');
      }
      nextRunIso = nextRun.toISOString();
    }

    const rows = await this.databaseService.query(
      `UPDATE "ScheduledNotification" SET
         "title" = COALESCE($2, "title"),
         "body" = COALESCE($3, "body"),
         "channels" = COALESCE($4, "channels"),
         "targetType" = COALESCE($5, "targetType"),
         "targetRole" = CASE WHEN COALESCE($5, "targetType") = 'role' THEN $6 ELSE NULL END,
         "targetUsers" = CASE WHEN COALESCE($5, "targetType") = 'specific' THEN $7::jsonb ELSE NULL END,
         "recurrence" = COALESCE($8, "recurrence"),
         "nextRunAt" = COALESCE($9, "nextRunAt"),
         "updatedAt" = NOW()
       WHERE "id" = $1 RETURNING *`,
      [
        id,
        dto.title?.trim() || null,
        dto.body?.trim() || null,
        dto.channels || null,
        dto.targetType || null,
        effectiveTargetType === 'role' ? effectiveTargetRole : null,
        effectiveTargetType === 'specific'
          ? JSON.stringify(effectiveTargetUsers)
          : null,
        dto.recurrence || null,
        nextRunIso,
      ],
    );
    return rows[0];
  }

  async cancelSchedule(id: string) {
    await this.getScheduleOrThrow(id);
    const rows = await this.databaseService.query(
      `UPDATE "ScheduledNotification" SET "status" = 'cancelled', "updatedAt" = NOW()
       WHERE "id" = $1 AND "status" IN ('active', 'paused') RETURNING *`,
      [id],
    );
    if (rows.length === 0) {
      throw new Error('Schedule is no longer cancellable');
    }
    return rows[0];
  }

  async runNow(id: string) {
    await this.getScheduleOrThrow(id);
    const rows = await this.databaseService.query(
      `UPDATE "ScheduledNotification" SET "status" = 'active', "nextRunAt" = NOW(), "updatedAt" = NOW()
       WHERE "id" = $1 AND "status" IN ('active', 'paused') RETURNING *`,
      [id],
    );
    if (rows.length === 0) {
      throw new Error('Only active or paused schedules can be run now');
    }
    return rows[0];
  }

  private async getScheduleOrThrow(id: string) {
    const rows = await this.databaseService.query(
      `SELECT * FROM "ScheduledNotification" WHERE "id" = $1`,
      [id],
    );
    if (rows.length === 0) {
      throw new Error('Scheduled notification not found');
    }
    return rows[0];
  }

  // ------------------------------------------------------- cron processor

  /**
   * Dispatch all due scheduled notifications. Invoked by
   * POST /cron/scheduled-notifications (secret-gated external cron).
   * Each row is CLAIMED (advanced to its next fire) before any sending, so
   * overlapping or concurrent ticks can never double-send.
   */
  async processDueScheduledNotifications(): Promise<{
    processed: number;
    delivered: number;
    failures: number;
    schedules: Array<{
      id: string;
      title: string;
      delivered: number;
      failures: number;
    }>;
  }> {
    const due = await this.databaseService.query(
      // "expectedNextRunAt" carries the DB's microsecond-precision timestamp as
      // text: node-pg would truncate it to ms inside a JS Date, and the claim
      // UPDATE below must compare against the EXACT stored value (rows written
      // by NOW(), e.g. runNow, have sub-ms digits).
      `SELECT *, "nextRunAt"::text AS "expectedNextRunAt" FROM "ScheduledNotification"
       WHERE "status" = 'active' AND "nextRunAt" <= NOW()
       ORDER BY "nextRunAt" ASC`,
    );

    const summary: Array<{
      id: string;
      title: string;
      delivered: number;
      failures: number;
    }> = [];
    let deliveredTotal = 0;
    let failuresTotal = 0;

    for (const schedule of due) {
      // 1) Claim: advance the schedule before sending (catch-up loop keeps
      // cadence anchored to the original fire times, never to "now").
      const now = new Date();
      let claimed: any = null;
      if (schedule.recurrence === 'once') {
        claimed = await this.databaseService.query(
          `UPDATE "ScheduledNotification"
           SET "status" = 'completed', "lastRunAt" = NOW(), "runCount" = "runCount" + 1, "updatedAt" = NOW()
           WHERE "id" = $1 AND "status" = 'active' AND "nextRunAt" = $2
           RETURNING id`,
          [schedule.id, schedule.expectedNextRunAt],
        );
      } else {
        let next = new Date(schedule.nextRunAt);
        let iterations = 0;
        do {
          next = this.addInterval(next, schedule.recurrence);
          iterations++;
        } while (next <= now && iterations < 1000);
        claimed = await this.databaseService.query(
          `UPDATE "ScheduledNotification"
           SET "nextRunAt" = $2, "lastRunAt" = NOW(), "runCount" = "runCount" + 1, "updatedAt" = NOW()
           WHERE "id" = $1 AND "status" = 'active' AND "nextRunAt" = $3
           RETURNING id`,
          [schedule.id, next.toISOString(), schedule.expectedNextRunAt],
        );
      }

      if (claimed.length === 0) {
        // Another tick already claimed this occurrence — skip entirely.
        this.logger.warn(
          `Scheduled notification ${schedule.id} was claimed by another tick — skipped`,
        );
        continue;
      }

      // 2) Dispatch (wrapped so one bad schedule never blocks the others)
      try {
        const { delivered, failures } = await this.dispatchSchedule(schedule);
        deliveredTotal += delivered;
        failuresTotal += failures;
        summary.push({
          id: schedule.id,
          title: schedule.title,
          delivered,
          failures,
        });
        await this.databaseService.query(
          `UPDATE "ScheduledNotification" SET "lastRunStatus" = $2 WHERE "id" = $1`,
          [
            schedule.id,
            `sent to ${delivered} of ${delivered + failures}` +
              (failures ? `, ${failures} failed` : ''),
          ],
        );
      } catch (error) {
        this.logger.error(
          `Scheduled dispatch failed for ${schedule.id}:`,
          error,
        );
        summary.push({
          id: schedule.id,
          title: schedule.title,
          delivered: 0,
          failures: 1,
        });
        await this.databaseService.query(
          `UPDATE "ScheduledNotification" SET "lastRunStatus" = $2 WHERE "id" = $1`,
          [schedule.id, `error: ${error?.message || String(error)}`],
        );
      }
    }

    return {
      processed: summary.length,
      delivered: deliveredTotal,
      failures: failuresTotal,
      schedules: summary,
    };
  }

  /** Advance by one interval using UTC components (Nigeria has no DST, so
   * wall-clock time is preserved for WAT as well). */
  private addInterval(
    base: Date,
    recurrence: 'daily' | 'weekly' | 'monthly',
  ): Date {
    const d = new Date(base.getTime());
    if (recurrence === 'daily') {
      d.setUTCDate(d.getUTCDate() + 1);
    } else if (recurrence === 'weekly') {
      d.setUTCDate(d.getUTCDate() + 7);
    } else {
      const day = d.getUTCDate();
      d.setUTCDate(1);
      d.setUTCMonth(d.getUTCMonth() + 1);
      const lastDay = new Date(
        Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0),
      ).getUTCDate();
      d.setUTCDate(Math.min(day, lastDay)); // clamp: Jan 31 -> Feb 28
    }
    return d;
  }

  private async dispatchSchedule(
    schedule: any,
  ): Promise<{ delivered: number; failures: number }> {
    const sendPush =
      schedule.channels === 'push' || schedule.channels === 'both';
    const sendEmail =
      schedule.channels === 'email' || schedule.channels === 'both';
    const isBroadScope =
      schedule.targetType === 'all' || schedule.targetType === 'role';

    // Resolve the recipient lists at fire time (fresh tokens/audience),
    // mirroring the manual admin-send endpoints:
    //  - push targets users with tokens (regardless of email verification)
    //  - email targets verified users for 'all'/'role'; for 'specific' and
    //    'unverified' the manual tabs pass explicit ids, so we send as listed
    let pushSource: any[] | null = null;
    let emailSource: any[] | null = null;

    if (schedule.targetType === 'all') {
      if (sendPush)
        pushSource =
          await this.notificationsService.getAllUsersWithPushTokens();
      if (sendEmail)
        emailSource = await this.notificationsService.getAllUsers();
    } else if (schedule.targetType === 'role') {
      if (sendPush)
        pushSource =
          await this.notificationsService.getUsersWithPushTokensByRole(
            schedule.targetRole,
          );
      if (sendEmail)
        emailSource = await this.notificationsService.getUsersByRole(
          schedule.targetRole,
        );
    } else {
      let users: any[] = [];
      if (schedule.targetType === 'specific') {
        const ids: string[] = Array.isArray(schedule.targetUsers)
          ? schedule.targetUsers
          : JSON.parse(schedule.targetUsers || '[]');
        if (ids.length > 0) {
          users = await this.databaseService.query(
            `SELECT id, name, email FROM "User" WHERE id::text = ANY($1::text[])`,
            [ids],
          );
        }
      } else if (schedule.targetType === 'unverified') {
        users = await this.databaseService.query(
          `SELECT id, name, email FROM "User" WHERE "isEmailVerified" IS NOT true`,
        );
      }
      if (sendPush) pushSource = users;
      if (sendEmail) emailSource = users;
    }

    const pushIds = pushSource
      ? new Set(pushSource.map((u) => String(u.id)))
      : null;
    const emailIds =
      isBroadScope && emailSource
        ? new Set(emailSource.map((u) => String(u.id)))
        : null;

    // Union of everyone who should receive something (dev account excluded)
    const recipientMap = new Map<
      string,
      { id: string; name: string; email: string }
    >();
    for (const source of [pushSource, emailSource]) {
      for (const u of source ?? []) {
        if (u.email === DEV_ACCOUNT_EMAIL) continue;
        const key = String(u.id);
        if (!recipientMap.has(key)) {
          recipientMap.set(key, { id: u.id, name: u.name, email: u.email });
        }
      }
    }

    const scopeInfo = this.mapTargetScope(schedule);
    let delivered = 0;
    let failures = 0;

    for (const user of recipientMap.values()) {
      const key = String(user.id);
      if (sendPush && pushIds?.has(key)) {
        const outcome = await this.attemptPush(user, schedule, scopeInfo);
        if (outcome.ok) delivered++;
        else failures++;
      }
      if (sendEmail && (emailIds === null || emailIds.has(key))) {
        const ok = await this.attemptEmail(user, schedule, scopeInfo);
        if (ok) delivered++;
        else failures++;
      }
    }

    return { delivered, failures };
  }

  private mapTargetScope(schedule: any): {
    targetScope: string;
    targetRole?: string;
  } {
    if (schedule.targetType === 'all') return { targetScope: 'all' };
    if (schedule.targetType === 'role')
      return {
        targetScope: 'role',
        targetRole: schedule.targetRole || undefined,
      };
    if (schedule.targetType === 'unverified')
      return { targetScope: 'unverified' };
    return { targetScope: 'specific' };
  }

  private async attemptPush(
    user: { id: string; name: string; email: string },
    schedule: any,
    scopeInfo: { targetScope: string; targetRole?: string },
  ): Promise<{ ok: boolean }> {
    try {
      const outcome =
        await this.notificationsService.sendPushNotificationToUser(
          user.id,
          schedule.title,
          schedule.body,
        );
      await this.notificationsService.logNotification({
        recipientId: user.id,
        recipientName: user.name,
        recipientEmail: user.email,
        type: 'push',
        title: schedule.title,
        body: schedule.body,
        targetScope: scopeInfo.targetScope,
        targetRole: scopeInfo.targetRole,
        sentById: schedule.createdById || undefined,
        sentByName: schedule.createdByName || 'Scheduler',
        sentByEmail: schedule.createdByEmail || undefined,
        status: outcome.status === 'ok' ? 'success' : 'error',
        errorMessage:
          outcome.status === 'ok' ? undefined : outcome.error || undefined,
      });
      return { ok: outcome.status === 'ok' };
    } catch (error: any) {
      await this.notificationsService.logNotification({
        recipientId: user.id,
        recipientName: user.name,
        recipientEmail: user.email,
        type: 'push',
        title: schedule.title,
        body: schedule.body,
        targetScope: scopeInfo.targetScope,
        targetRole: scopeInfo.targetRole,
        sentById: schedule.createdById || undefined,
        sentByName: schedule.createdByName || 'Scheduler',
        sentByEmail: schedule.createdByEmail || undefined,
        status: 'error',
        errorMessage: error.message || 'Failed to send notification',
      });
      return { ok: false };
    }
  }

  private async attemptEmail(
    user: { id: string; name: string; email: string },
    schedule: any,
    scopeInfo: { targetScope: string; targetRole?: string },
  ): Promise<boolean> {
    try {
      await this.notificationsService.sendEmailToUser(
        user.id,
        schedule.title,
        schedule.body,
      );
      await this.notificationsService.logNotification({
        recipientId: user.id,
        recipientName: user.name,
        recipientEmail: user.email,
        type: 'email',
        title: schedule.title,
        body: schedule.body,
        targetScope: scopeInfo.targetScope,
        targetRole: scopeInfo.targetRole,
        sentById: schedule.createdById || undefined,
        sentByName: schedule.createdByName || 'Scheduler',
        sentByEmail: schedule.createdByEmail || undefined,
        status: 'success',
      });
      return true;
    } catch (error: any) {
      await this.notificationsService.logNotification({
        recipientId: user.id,
        recipientName: user.name,
        recipientEmail: user.email,
        type: 'email',
        title: schedule.title,
        body: schedule.body,
        targetScope: scopeInfo.targetScope,
        targetRole: scopeInfo.targetRole,
        sentById: schedule.createdById || undefined,
        sentByName: schedule.createdByName || 'Scheduler',
        sentByEmail: schedule.createdByEmail || undefined,
        status: 'error',
        errorMessage: error.message || 'Failed to send email',
      });
      return false;
    }
  }
}
