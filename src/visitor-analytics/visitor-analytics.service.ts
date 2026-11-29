import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { TrackVisitDto } from './dto/track-visit.dto';
import { TrackEventDto } from './dto/track-event.dto';
import { CaptureLeadDto } from './dto/capture-lead.dto';

@Injectable()
export class VisitorAnalyticsService {
  private readonly logger = new Logger(VisitorAnalyticsService.name);

  constructor(private readonly databaseService: DatabaseService) {}

  /**
   * Build a site filter clause for SQL queries.
   * When siteId is 'all', returns an empty filter (queries span all sites).
   */
  private siteWhere(siteId: string): { clause: string; params: any[] } {
    if (siteId === 'all') {
      return { clause: '', params: [] };
    }
    return { clause: '"siteId" = $1', params: [siteId] };
  }

  // ─── Public Tracking Endpoints (no auth) ─────────────────────────

  async trackVisit(
    dto: TrackVisitDto,
    ipAddress?: string,
  ): Promise<{ visitorId: string }> {
    const { siteId, sessionId } = dto;

    // Check if visitor already exists for this session
    const existing = await this.databaseService.query(
      'SELECT id FROM "WebsiteVisitor" WHERE "sessionId" = $1 AND "siteId" = $2',
      [sessionId, siteId],
    );

    if (existing.length > 0) {
      // Update existing visitor — heartbeat
      const result = await this.databaseService.query(
        `UPDATE "WebsiteVisitor"
         SET "lastActiveAt" = NOW(),
             "pageViews" = "pageViews" + 1,
             "duration" = EXTRACT(EPOCH FROM (NOW() - "entryAt"))::INT,
             "userAgent" = COALESCE($2, "userAgent"),
             "deviceType" = COALESCE($3, "deviceType"),
             "browser" = COALESCE($4, "browser"),
             "os" = COALESCE($5, "os")
         WHERE id = $1
         RETURNING id`,
        [existing[0].id, dto.userAgent, dto.deviceType, dto.browser, dto.os],
      );
      return { visitorId: result[0]?.id || existing[0].id };
    }

    // Create new visitor
    const result = await this.databaseService.query(
      `INSERT INTO "WebsiteVisitor"
       ("siteId", "sessionId", "fingerprint", "ipAddress", "userAgent", "referrer",
        "utmSource", "utmMedium", "utmCampaign", "landingPage",
        "deviceType", "browser", "os", "metadata", "pageViews")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, 1)
       RETURNING id`,
      [
        siteId,
        sessionId,
        dto.fingerprint || null,
        ipAddress || null,
        dto.userAgent || null,
        dto.referrer || null,
        dto.utmSource || null,
        dto.utmMedium || null,
        dto.utmCampaign || null,
        dto.landingPage || null,
        dto.deviceType || null,
        dto.browser || null,
        dto.os || null,
        JSON.stringify(dto.metadata || {}),
      ],
    );

    return { visitorId: result[0]?.id };
  }

  async trackEvent(dto: TrackEventDto): Promise<{ eventId: string }> {
    const { siteId, sessionId, eventType } = dto;

    // Find visitor by sessionId
    const visitor = await this.databaseService.query(
      'SELECT id FROM "WebsiteVisitor" WHERE "sessionId" = $1 AND "siteId" = $2 ORDER BY "lastActiveAt" DESC LIMIT 1',
      [sessionId, siteId],
    );
    const visitorId = visitor[0]?.id || null;

    // Insert event
    const result = await this.databaseService.query(
      `INSERT INTO "VisitorEvent"
       ("siteId", "sessionId", "visitorId", "eventType", "pagePath", "pageTitle",
        "elementId", "elementText", "elementSelector", "metadata")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING id`,
      [
        siteId,
        sessionId,
        visitorId,
        eventType,
        dto.pagePath || null,
        dto.pageTitle || null,
        dto.elementId || null,
        dto.elementText || null,
        dto.elementSelector || null,
        JSON.stringify(dto.metadata || {}),
      ],
    );

    // Update visitor click count if it's a click event
    if (visitorId && eventType === 'click') {
      await this.databaseService.query(
        'UPDATE "WebsiteVisitor" SET "clicks" = "clicks" + 1 WHERE id = $1',
        [visitorId],
      );
    }

    return { eventId: result[0]?.id };
  }

  async captureLead(dto: CaptureLeadDto): Promise<{ updated: boolean }> {
    const { siteId, sessionId, email, contact } = dto;

    // Try to update existing visitor
    const result = await this.databaseService.query(
      `UPDATE "WebsiteVisitor"
       SET "email" = $1, "contact" = COALESCE($2, "contact")
       WHERE "sessionId" = $3 AND "siteId" = $4
       RETURNING id`,
      [email, contact || null, sessionId, siteId],
    );

    if (result.length > 0) {
      return { updated: true };
    }

    // No existing visitor — create one with the lead info
    const insertResult = await this.databaseService.query(
      `INSERT INTO "WebsiteVisitor"
       ("siteId", "sessionId", "email", "contact", "pageViews")
       VALUES ($1, $2, $3, $4, 0)
       RETURNING id`,
      [siteId, sessionId, email, contact || null],
    );

    return { updated: insertResult.length > 0 };
  }

  // ─── Admin Dashboard Endpoints (auth required) ───────────────────

  async getVisitors(
    siteId: string,
    page = 1,
    limit = 50,
    filter?: { hasEmail?: boolean; dateFrom?: string; dateTo?: string },
  ): Promise<{ visitors: any[]; total: number; page: number; limit: number }> {
    const offset = (page - 1) * limit;
    const conditions: string[] = [];
    const params: any[] = [];
    let paramIdx = 1;

    if (siteId !== 'all') {
      conditions.push(`v."siteId" = $${paramIdx++}`);
      params.push(siteId);
    }
    if (filter?.hasEmail) {
      conditions.push(`v."email" IS NOT NULL`);
    }
    if (filter?.dateFrom) {
      conditions.push(`v."entryAt" >= $${paramIdx++}`);
      params.push(filter.dateFrom);
    }
    if (filter?.dateTo) {
      conditions.push(`v."entryAt" <= $${paramIdx++}`);
      params.push(filter.dateTo);
    }

    const whereClause =
      conditions.length > 0 ? conditions.join(' AND ') : '1=1';

    const countResult = await this.databaseService.query(
      `SELECT COUNT(*) FROM "WebsiteVisitor" v WHERE ${whereClause}`,
      params,
    );
    const total = parseInt(countResult[0]?.count || '0', 10);

    const visitors = await this.databaseService.query(
      `SELECT v.*, 
              (SELECT "pagePath" FROM "VisitorEvent" e 
               WHERE e."sessionId" = v."sessionId" AND e."eventType" = 'page_view'
               ORDER BY e."createdAt" DESC LIMIT 1) as "currentPage"
       FROM "WebsiteVisitor" v
       WHERE ${whereClause}
       ORDER BY v."lastActiveAt" DESC
       LIMIT $${paramIdx++} OFFSET $${paramIdx}`,
      [...params, limit, offset],
    );

    return { visitors, total, page, limit };
  }

  async getOnlineVisitors(siteId: string): Promise<any[]> {
    const sw = this.siteWhere(siteId);
    const siteAnd = sw.clause ? `${sw.clause} AND ` : '';
    return this.databaseService.query(
      `SELECT v.*,
              (SELECT "pagePath" FROM "VisitorEvent" e 
               WHERE e."sessionId" = v."sessionId" AND e."eventType" = 'page_view'
               ORDER BY e."createdAt" DESC LIMIT 1) as "currentPage"
       FROM "WebsiteVisitor" v
       WHERE ${siteAnd}v."lastActiveAt" > NOW() - INTERVAL '5 minutes'
       ORDER BY v."lastActiveAt" DESC
       LIMIT 50`,
      sw.params,
    );
  }

  async getVisitorDetail(
    visitorId: string,
  ): Promise<{ visitor: any; events: any[] }> {
    const visitors = await this.databaseService.query(
      'SELECT * FROM "WebsiteVisitor" WHERE id = $1',
      [visitorId],
    );
    if (visitors.length === 0) return { visitor: null, events: [] };

    const events = await this.databaseService.query(
      `SELECT * FROM "VisitorEvent"
       WHERE "visitorId" = $1 OR "sessionId" = $2
       ORDER BY "createdAt" ASC`,
      [visitorId, visitors[0].sessionId],
    );

    return { visitor: visitors[0], events };
  }

  async getStats(
    siteId: string,
    period: 'today' | '7d' | '30d' = '7d',
  ): Promise<any> {
    const intervalMap = { today: '1 day', '7d': '7 days', '30d': '30 days' };
    const interval = intervalMap[period];
    const sw = this.siteWhere(siteId);
    const siteAnd = sw.clause ? `${sw.clause} AND ` : '';

    // Total visitors
    const totalVisitors = await this.databaseService.query(
      `SELECT COUNT(*) FROM "WebsiteVisitor"
       WHERE ${siteAnd}"entryAt" >= NOW() - INTERVAL '${interval}'`,
      [...sw.params],
    );

    // Total page views
    const totalPageViews = await this.databaseService.query(
      `SELECT COALESCE(SUM("pageViews"), 0) as count FROM "WebsiteVisitor"
       WHERE ${siteAnd}"entryAt" >= NOW() - INTERVAL '${interval}'`,
      [...sw.params],
    );

    // Total clicks
    const totalClicks = await this.databaseService.query(
      `SELECT COALESCE(SUM("clicks"), 0) as count FROM "WebsiteVisitor"
       WHERE ${siteAnd}"entryAt" >= NOW() - INTERVAL '${interval}'`,
      [...sw.params],
    );

    // Avg session duration — calculate from lastActiveAt - entryAt for all visitors
    const avgDuration = await this.databaseService.query(
      `SELECT COALESCE(AVG(EXTRACT(EPOCH FROM ("lastActiveAt" - "entryAt"))::INT), 0) as avg_duration FROM "WebsiteVisitor"
       WHERE ${siteAnd}"entryAt" >= NOW() - INTERVAL '${interval}'
         AND "lastActiveAt" > "entryAt"`,
      [...sw.params],
    );

    // Leads captured
    const leadsCount = await this.databaseService.query(
      `SELECT COUNT(*) FROM "WebsiteVisitor"
       WHERE ${siteAnd}"entryAt" >= NOW() - INTERVAL '${interval}' AND "email" IS NOT NULL`,
      [...sw.params],
    );

    // Currently online
    const onlineCount = await this.databaseService.query(
      `SELECT COUNT(*) FROM "WebsiteVisitor"
       WHERE ${siteAnd}"lastActiveAt" > NOW() - INTERVAL '5 minutes'`,
      [...sw.params],
    );

    // Top pages
    const topPages = await this.databaseService.query(
      `SELECT "pagePath", COUNT(*) as views
       FROM "VisitorEvent"
       WHERE ${siteAnd}"eventType" = 'page_view'
         AND "createdAt" >= NOW() - INTERVAL '${interval}'
       GROUP BY "pagePath"
       ORDER BY views DESC
       LIMIT 10`,
      [...sw.params],
    );

    // Top referrers
    const topReferrers = await this.databaseService.query(
      `SELECT "referrer", COUNT(*) as count
       FROM "WebsiteVisitor"
       WHERE ${siteAnd}"entryAt" >= NOW() - INTERVAL '${interval}'
         AND "referrer" IS NOT NULL AND "referrer" != ''
       GROUP BY "referrer"
       ORDER BY count DESC
       LIMIT 10`,
      [...sw.params],
    );

    // Device breakdown
    const devices = await this.databaseService.query(
      `SELECT "deviceType", COUNT(*) as count
       FROM "WebsiteVisitor"
       WHERE ${siteAnd}"entryAt" >= NOW() - INTERVAL '${interval}'
         AND "deviceType" IS NOT NULL
       GROUP BY "deviceType"
       ORDER BY count DESC`,
      [...sw.params],
    );

    // Daily visitors trend (last N days)
    const dailyTrend = await this.databaseService.query(
      `SELECT DATE("entryAt") as date, COUNT(*) as visitors, COALESCE(SUM("pageViews"), 0) as page_views
       FROM "WebsiteVisitor"
       WHERE ${siteAnd}"entryAt" >= NOW() - INTERVAL '${interval}'
       GROUP BY DATE("entryAt")
       ORDER BY date ASC`,
      [...sw.params],
    );

    // Most clicked elements
    const topClicks = await this.databaseService.query(
      `SELECT "elementText", "elementSelector", COUNT(*) as clicks
       FROM "VisitorEvent"
       WHERE ${siteAnd}"eventType" = 'click'
         AND "createdAt" >= NOW() - INTERVAL '${interval}'
       GROUP BY "elementText", "elementSelector"
       ORDER BY clicks DESC
       LIMIT 15`,
      [...sw.params],
    );

    return {
      totalVisitors: parseInt(totalVisitors[0]?.count || '0', 10),
      totalPageViews: parseInt(totalPageViews[0]?.count || '0', 10),
      totalClicks: parseInt(totalClicks[0]?.count || '0', 10),
      avgDuration: Math.round(parseFloat(avgDuration[0]?.avg_duration || '0')),
      leadsCount: parseInt(leadsCount[0]?.count || '0', 10),
      onlineCount: parseInt(onlineCount[0]?.count || '0', 10),
      topPages,
      topReferrers,
      devices,
      dailyTrend,
      topClicks,
    };
  }

  async getLeads(
    siteId: string,
    page = 1,
    limit = 50,
    dateFrom?: string,
  ): Promise<{ leads: any[]; total: number }> {
    const offset = (page - 1) * limit;
    const conditions: string[] = ['"email" IS NOT NULL'];
    const params: any[] = [];
    let paramIdx = 1;

    if (siteId !== 'all') {
      conditions.push(`"siteId" = $${paramIdx++}`);
      params.push(siteId);
    }

    if (dateFrom) {
      conditions.push(`"entryAt" >= $${paramIdx++}`);
      params.push(dateFrom);
    }

    const whereClause = conditions.join(' AND ');

    const countResult = await this.databaseService.query(
      `SELECT COUNT(*) FROM "WebsiteVisitor" WHERE ${whereClause}`,
      params,
    );
    const total = parseInt(countResult[0]?.count || '0', 10);

    const leads = await this.databaseService.query(
      `SELECT id, "siteId", "sessionId", "email", "contact", "landingPage", "referrer",
              "deviceType", "browser", "os", "pageViews", "clicks", "duration",
              "entryAt", "lastActiveAt"
       FROM "WebsiteVisitor"
       WHERE ${whereClause}
       ORDER BY "entryAt" DESC
       LIMIT $${paramIdx++} OFFSET $${paramIdx}`,
      [...params, limit, offset],
    );

    return { leads, total };
  }

  async getAllLeadsForExport(
    siteId: string,
    dateFrom?: string,
  ): Promise<any[]> {
    const conditions: string[] = ['"email" IS NOT NULL'];
    const params: any[] = [];
    let paramIdx = 1;

    if (siteId !== 'all') {
      conditions.push(`"siteId" = $${paramIdx++}`);
      params.push(siteId);
    }

    if (dateFrom) {
      conditions.push(`"entryAt" >= $${paramIdx++}`);
      params.push(dateFrom);
    }

    const whereClause = conditions.join(' AND ');

    return this.databaseService.query(
      `SELECT id, "email", "contact", "landingPage", "referrer",
              "deviceType", "browser", "os", "pageViews", "clicks", "duration",
              "entryAt", "lastActiveAt"
       FROM "WebsiteVisitor"
       WHERE ${whereClause}
       ORDER BY "entryAt" DESC`,
      params,
    );
  }
}
