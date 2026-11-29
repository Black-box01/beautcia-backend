import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

/** Emails that must NEVER be tracked in audit logs (developer / system accounts). */
const EXCLUDED_EMAILS = ['onyevid@gmail.com'];

export interface AuditLogEntry {
  userId?: string;
  userEmail?: string;
  userName?: string;
  action: string; // CREATE, UPDATE, DELETE, LOGIN, LOGOUT, EXPORT, VIEW
  entity?: string; // User, Booking, Business, Service, etc.
  entityId?: string;
  description: string;
  details?: Record<string, any>;
  ipAddress?: string;
  userAgent?: string;
}

export interface AuditLogFilters {
  search?: string;
  action?: string;
  entity?: string;
  userId?: string;
  startDate?: string;
  endDate?: string;
  page?: number;
  limit?: number;
}

@Injectable()
export class AuditLogService {
  private readonly logger = new Logger(AuditLogService.name);

  constructor(private readonly databaseService: DatabaseService) {}

  /**
   * Write a single audit log entry.
   * Silently skips if the user email is in the excluded list.
   */
  async log(entry: AuditLogEntry): Promise<void> {
    if (
      entry.userEmail &&
      EXCLUDED_EMAILS.includes(entry.userEmail.toLowerCase())
    ) {
      return; // Developer account — invisible
    }

    try {
      await this.databaseService.query(
        `INSERT INTO "AuditLog" (id, "userId", "userEmail", "userName", action, entity, "entityId", description, details, "ipAddress", "userAgent", "createdAt")
         VALUES (
           'audit_' || uuid_generate_v4(),
           $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, now()
         )`,
        [
          entry.userId || null,
          entry.userEmail || null,
          entry.userName || null,
          entry.action,
          entry.entity || null,
          entry.entityId || null,
          entry.description,
          JSON.stringify(entry.details || {}),
          entry.ipAddress || null,
          entry.userAgent || null,
        ],
      );
    } catch (err) {
      this.logger.warn('Failed to write audit log:', (err as Error).message);
    }
  }

  /**
   * Query audit logs with filters, pagination, and search.
   */
  async getLogs(filters: AuditLogFilters) {
    const conditions: string[] = [];
    const params: any[] = [];
    let paramIndex = 1;

    // Never return developer account logs
    conditions.push(`("userEmail" IS NULL OR "userEmail" != $${paramIndex++})`);
    params.push('onyevid@gmail.com');

    if (filters.search) {
      const searchPattern = `%${filters.search}%`;
      conditions.push(
        `(description ILIKE $${paramIndex} OR "userEmail" ILIKE $${paramIndex} OR "userName" ILIKE $${paramIndex} OR entity ILIKE $${paramIndex} OR "entityId" ILIKE $${paramIndex} OR action ILIKE $${paramIndex})`,
      );
      params.push(searchPattern);
      paramIndex++;
    }

    if (filters.action) {
      conditions.push(`action = $${paramIndex++}`);
      params.push(filters.action);
    }

    if (filters.entity) {
      conditions.push(`entity = $${paramIndex++}`);
      params.push(filters.entity);
    }

    if (filters.userId) {
      conditions.push(`"userId" = $${paramIndex++}`);
      params.push(filters.userId);
    }

    if (filters.startDate) {
      conditions.push(`"createdAt" >= $${paramIndex++}`);
      params.push(filters.startDate);
    }

    if (filters.endDate) {
      conditions.push(`"createdAt" <= $${paramIndex++}`);
      params.push(filters.endDate);
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const page = Math.max(1, filters.page || 1);
    const limit = Math.min(100, Math.max(1, filters.limit || 25));
    const offset = (page - 1) * limit;

    // Get total count
    const countResult = await this.databaseService.query(
      `SELECT COUNT(*) as total FROM "AuditLog" ${whereClause}`,
      params,
    );
    const total = parseInt(countResult[0]?.total || '0');

    // Get paginated results
    const rows = await this.databaseService.query(
      `SELECT id, "userId", "userEmail", "userName", action, entity, "entityId", description, details, "ipAddress", "userAgent", "createdAt"
       FROM "AuditLog"
       ${whereClause}
       ORDER BY "createdAt" DESC
       LIMIT $${paramIndex++} OFFSET $${paramIndex++}`,
      [...params, limit, offset],
    );

    return {
      data: rows.map((r: any) => ({
        id: r.id,
        userId: r.userId,
        userEmail: r.userEmail,
        userName: r.userName,
        action: r.action,
        entity: r.entity,
        entityId: r.entityId,
        description: r.description,
        details:
          typeof r.details === 'string'
            ? JSON.parse(r.details)
            : r.details || {},
        ipAddress: r.ipAddress,
        userAgent: r.userAgent,
        createdAt: r.createdAt,
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Get all distinct action types for filter dropdown.
   */
  async getActionTypes(): Promise<string[]> {
    const rows = await this.databaseService.query(
      `SELECT DISTINCT action FROM "AuditLog" WHERE "userEmail" != $1 ORDER BY action`,
      ['onyevid@gmail.com'],
    );
    return rows.map((r: any) => r.action);
  }

  /**
   * Get all distinct entity types for filter dropdown.
   */
  async getEntityTypes(): Promise<string[]> {
    const rows = await this.databaseService.query(
      `SELECT DISTINCT entity FROM "AuditLog" WHERE "userEmail" != $1 AND entity IS NOT NULL ORDER BY entity`,
      ['onyevid@gmail.com'],
    );
    return rows.map((r: any) => r.entity);
  }

  /**
   * Get summary stats for the audit logs header.
   */
  async getSummary() {
    const rows = await this.databaseService.query(
      `SELECT
         COUNT(*) as total,
         COUNT(*) FILTER (WHERE "createdAt" >= now() - interval '24 hours') as today,
         COUNT(*) FILTER (WHERE "createdAt" >= now() - interval '7 days') as thisWeek,
         COUNT(DISTINCT "userId") as uniqueUsers
       FROM "AuditLog"
       WHERE "userEmail" != $1 OR "userEmail" IS NULL`,
      ['onyevid@gmail.com'],
    );

    const r = rows[0] || {};
    return {
      total: parseInt(r.total || '0'),
      today: parseInt(r.today || '0'),
      thisWeek: parseInt(r.thisWeek || '0'),
      uniqueUsers: parseInt(r.uniqueusers || '0'),
    };
  }
}
