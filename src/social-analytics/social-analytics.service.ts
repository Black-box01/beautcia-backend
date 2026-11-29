import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { AttachAttributionDto } from './dto/attach-attribution.dto';
import { TrackConversionDto } from './dto/track-conversion.dto';
import { createHash, randomBytes } from 'crypto';

// X (Twitter) OAuth 2.0 + Ads API endpoints
const X_AUTHORIZE_URL = 'https://x.com/i/oauth2/authorize';
const X_TOKEN_URL = 'https://x.com/i/oauth2/token';
const X_API_BASE = 'https://api.x.com';
const X_OAUTH_SCOPES =
  'offline.access tweet.read users.read ads_read ads.manage_conversions';
// Lazy-refresh policy: refetch Insights at most once per this window
const METRICS_REFRESH_INTERVAL_MS = 20 * 60 * 1000;
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;

@Injectable()
export class SocialAnalyticsService {
  private readonly logger = new Logger(SocialAnalyticsService.name);

  constructor(private readonly databaseService: DatabaseService) {}

  // ─── Attribution ingestion ───────────────────────────────────────

  async attachAttribution(dto: AttachAttributionDto): Promise<{ id: string }> {
    // Guard against arbitrary userId injection on the public endpoint
    const user = await this.databaseService.query(
      'SELECT id FROM "User" WHERE id = $1',
      [dto.userId],
    );
    if (user.length === 0) {
      throw new BadRequestException('Unknown userId for attribution');
    }

    const rows = await this.databaseService.query(
      `INSERT INTO "SocialAttribution"
       ("userId", source, "twclid", "utmSource", "utmMedium", "utmCampaign",
        "utmContent", "landingUrl", "installId", "adServicesToken", platform)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       ON CONFLICT ("userId", source) DO UPDATE SET
         "twclid" = COALESCE(EXCLUDED."twclid", "SocialAttribution"."twclid"),
         "utmSource" = COALESCE(EXCLUDED."utmSource", "SocialAttribution"."utmSource"),
         "utmMedium" = COALESCE(EXCLUDED."utmMedium", "SocialAttribution"."utmMedium"),
         "utmCampaign" = COALESCE(EXCLUDED."utmCampaign", "SocialAttribution"."utmCampaign"),
         "utmContent" = COALESCE(EXCLUDED."utmContent", "SocialAttribution"."utmContent"),
         "landingUrl" = COALESCE(EXCLUDED."landingUrl", "SocialAttribution"."landingUrl"),
         "installId" = COALESCE(EXCLUDED."installId", "SocialAttribution"."installId"),
         "adServicesToken" = COALESCE(EXCLUDED."adServicesToken", "SocialAttribution"."adServicesToken"),
         platform = COALESCE(EXCLUDED.platform, "SocialAttribution".platform)
       RETURNING id`,
      [
        dto.userId,
        dto.source,
        dto.twclid || null,
        dto.utmSource || null,
        dto.utmMedium || null,
        dto.utmCampaign || null,
        dto.utmContent || null,
        dto.landingUrl || null,
        dto.installId || null,
        dto.adServicesToken || null,
        dto.platform || null,
      ],
    );
    return { id: rows[0]?.id };
  }

  // ─── Admin reporting ─────────────────────────────────────────────

  /**
   * Aggregate stats for the Social Analytics dashboard:
   * signup totals grouped by campaign + cached daily campaign metrics.
   * `refresh=true` lazily pulls X Ads Insights in the background
   * (fire-and-forget — the read path never fails on X API issues).
   */
  async getStats(
    period: string = '30d',
    source: string = 'x',
    refresh: boolean = false,
  ) {
    const days = this.parsePeriod(period);

    const summary = await this.databaseService.query(
      `SELECT COUNT(*)::INT AS "totalAttributed",
              COUNT(*) FILTER (WHERE "twclid" IS NOT NULL)::INT AS "withTwclid",
              COUNT(*) FILTER (WHERE "adServicesToken" IS NOT NULL)::INT AS "withAdServices",
              COUNT(DISTINCT "utmCampaign")::INT AS "campaignCount"
       FROM "SocialAttribution"
       WHERE source = $1 AND "createdAt" >= NOW() - ($2 || ' days')::INTERVAL`,
      [source, String(days)],
    );

    const campaigns = await this.databaseService.query(
      `SELECT COALESCE("utmCampaign", '(unknown)') AS campaign,
              COUNT(*)::INT AS signups,
              MAX("createdAt") AS "lastAttributed"
       FROM "SocialAttribution"
       WHERE source = $1 AND "createdAt" >= NOW() - ($2 || ' days')::INTERVAL
       GROUP BY 1
       ORDER BY signups DESC
       LIMIT 50`,
      [source, String(days)],
    );

    const dailyMetrics = await this.databaseService.query(
      `SELECT cmd.date, cmd."campaignId", cmd."campaignName",
              cmd.impressions, cmd.clicks, cmd.spend::FLOAT AS spend,
              cmd.conversions, cmd."ctr"::FLOAT AS ctr
       FROM "CampaignMetricDaily" cmd
       JOIN "BusinessSocialAccount" bsa ON bsa.id = cmd."accountId"
       WHERE bsa.provider = $1 AND cmd.date >= CURRENT_DATE - ($2 || ' days')::INTERVAL
       ORDER BY cmd.date DESC, spend DESC
       LIMIT 500`,
      [source, String(days)],
    );

    if (refresh) {
      this.refreshCampaignMetrics(source, days).catch((err) =>
        this.logger.warn(`Campaign metrics refresh skipped: ${err.message}`),
      );
    }

    return {
      period,
      source,
      summary: summary[0] || {},
      campaigns,
      dailyMetrics,
    };
  }

  async getAttributions(
    source: string = 'x',
    page: number = 1,
    limit: number = 25,
    dateFrom?: string,
    dateTo?: string,
  ) {
    const conditions: string[] = ['sa.source = $1'];
    const params: any[] = [source];
    if (dateFrom) {
      params.push(dateFrom);
      conditions.push(`sa."createdAt" >= ($${params.length})::TIMESTAMPTZ`);
    }
    if (dateTo) {
      params.push(dateTo);
      conditions.push(`sa."createdAt" <= ($${params.length})::TIMESTAMPTZ`);
    }
    const where = conditions.join(' AND ');

    const countRows = await this.databaseService.query(
      `SELECT COUNT(*)::INT AS total FROM "SocialAttribution" sa WHERE ${where}`,
      params,
    );
    const total = countRows[0]?.total ?? 0;

    params.push(limit);
    params.push((page - 1) * limit);
    const rows = await this.databaseService.query(
      `SELECT sa.id, sa."userId", u.name AS "userName", u.email, sa.source,
              sa."twclid", sa."utmSource", sa."utmMedium", sa."utmCampaign",
              sa."utmContent", sa."landingUrl", sa.platform,
              (sa."adServicesToken" IS NOT NULL) AS "hasAdServices",
              sa."matchedAds", sa."createdAt"
       FROM "SocialAttribution" sa
       LEFT JOIN "User" u ON u.id = sa."userId"
       WHERE ${where}
       ORDER BY sa."createdAt" DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );

    return { data: rows, total, page, limit };
  }

  // ─── Linked social accounts ──────────────────────────────────────

  async getAccounts(provider: string = 'x') {
    return this.databaseService.query(
      `SELECT id, provider, "providerAccountId", "accountName", status,
              "adsAccountId", ("accessToken" IS NOT NULL) AS connected,
              "expiresAt", "createdAt", "updatedAt"
       FROM "BusinessSocialAccount"
       WHERE provider = $1
       ORDER BY "createdAt" DESC`,
      [provider],
    );
  }

  async unlinkAccount(id: string) {
    const rows = await this.databaseService.query(
      `UPDATE "BusinessSocialAccount"
       SET status = 'revoked', "accessToken" = NULL, "refreshToken" = NULL, "updatedAt" = NOW()
       WHERE id = $1 RETURNING id`,
      [id],
    );
    return { unlinked: rows.length > 0 };
  }

  // ─── X OAuth 2.0 (PKCE) connect flow ─────────────────────────────

  /**
   * Build the X authorize URL. state + PKCE verifier are persisted in
   * "SocialOAuthState" so any serverless instance can validate the callback.
   */
  async getXConnectUrl(
    redirectUri: string,
  ): Promise<{ url: string; state: string }> {
    const clientId = process.env.X_OAUTH_CLIENT_ID;
    if (!clientId) {
      throw new BadRequestException(
        'X_OAUTH_CLIENT_ID is not configured on the backend (add it in Vercel env vars)',
      );
    }

    const state = randomBytes(16).toString('hex');
    const verifier = randomBytes(32).toString('base64url');
    const challenge = createHash('sha256').update(verifier).digest('base64url');

    await this.databaseService.query(
      `INSERT INTO "SocialOAuthState" (state, verifier, "redirectUri", "expiresAt")
       VALUES ($1, $2, $3, NOW() + ($4 || ' milliseconds')::INTERVAL)`,
      [state, verifier, redirectUri, String(OAUTH_STATE_TTL_MS)],
    );
    // Opportunistic cleanup of expired rows
    await this.databaseService.query(
      `DELETE FROM "SocialOAuthState" WHERE "expiresAt" < NOW()`,
    );

    const url =
      `${X_AUTHORIZE_URL}?response_type=code` +
      `&client_id=${encodeURIComponent(clientId)}` +
      `&redirect_uri=${encodeURIComponent(redirectUri)}` +
      `&scope=${encodeURIComponent(X_OAUTH_SCOPES)}` +
      `&state=${state}` +
      `&code_challenge=${challenge}&code_challenge_method=S256`;

    return { url, state };
  }

  /**
   * Handle the OAuth redirect: exchange the code, fetch the user identity,
   * and upsert the linked account.
   */
  async handleXCallback(
    code: string,
    state: string,
    fallbackRedirectUri?: string,
  ) {
    const stateRows = await this.databaseService.query(
      `SELECT verifier, "redirectUri" FROM "SocialOAuthState"
       WHERE state = $1 AND "expiresAt" > NOW()`,
      [state],
    );
    if (stateRows.length === 0) {
      throw new BadRequestException('Invalid or expired OAuth state');
    }
    const verifier = stateRows[0].verifier;
    // The token exchange redirect_uri MUST match the one used to build the
    // authorize URL. Prefer the persisted value; fall back to the env/config
    // value only if the row predates redirect persistence.
    const redirectUri = stateRows[0].redirectUri || fallbackRedirectUri;
    if (!redirectUri) {
      throw new BadRequestException('No redirect URI recorded for OAuth state');
    }
    await this.databaseService.query(
      `DELETE FROM "SocialOAuthState" WHERE state = $1`,
      [state],
    );

    const clientId = process.env.X_OAUTH_CLIENT_ID;
    const clientSecret = process.env.X_OAUTH_CLIENT_SECRET;
    if (!clientId || !clientSecret) {
      throw new BadRequestException(
        'X OAuth credentials are not configured on the backend',
      );
    }

    const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
    const tokenRes = await fetch(X_TOKEN_URL, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basic}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirectUri,
        code_verifier: verifier,
      }),
    });
    if (!tokenRes.ok) {
      const text = await tokenRes.text();
      this.logger.error(
        `X token exchange failed (${tokenRes.status}): ${text}`,
      );
      throw new BadRequestException('X token exchange failed');
    }
    const token: any = await tokenRes.json();

    // Resolve the account identity for display + unique key
    let providerAccountId = token.sub || 'unknown';
    let accountName: string | null = null;
    try {
      const meRes = await fetch(`${X_API_BASE}/2/users/me`, {
        headers: { Authorization: `Bearer ${token.access_token}` },
      });
      if (meRes.ok) {
        const me: any = await meRes.json();
        providerAccountId = String(me.data?.id || providerAccountId);
        accountName = me.data?.username ? `@${me.data.username}` : null;
      }
    } catch (err) {
      this.logger.warn(`X users/me lookup failed: ${err.message}`);
    }

    const expiresAt = new Date(Date.now() + (token.expires_in || 3600) * 1000);
    const rows = await this.databaseService.query(
      `INSERT INTO "BusinessSocialAccount"
       (provider, "providerAccountId", "accountName", "accessToken", "refreshToken", "expiresAt", status, "createdAt", "updatedAt")
       VALUES ('x', $1, $2, $3, $4, $5, 'connected', NOW(), NOW())
       ON CONFLICT ("provider", "providerAccountId") DO UPDATE SET
         "accountName" = EXCLUDED."accountName",
         "accessToken" = EXCLUDED."accessToken",
         "refreshToken" = COALESCE(EXCLUDED."refreshToken", "BusinessSocialAccount"."refreshToken"),
         "expiresAt" = EXCLUDED."expiresAt",
         status = 'connected',
         "updatedAt" = NOW()
       RETURNING id, "providerAccountId", "accountName"`,
      [
        providerAccountId,
        accountName,
        token.access_token,
        token.refresh_token || null,
        expiresAt.toISOString(),
      ],
    );

    return { accountId: rows[0]?.id, accountName };
  }

  // ─── X Ads Insights (lazy refresh) ───────────────────────────────

  /**
   * Pull daily campaign metrics from the X Ads Marketing API for every
   * connected X account and upsert into "CampaignMetricDaily".
   * Requires elevated Ads API access; failures are logged, never thrown.
   */
  async refreshCampaignMetrics(
    provider: string = 'x',
    days: number = 30,
  ): Promise<number> {
    const accounts = await this.databaseService.query(
      `SELECT id, "accessToken", "adsAccountId", "updatedAt"
       FROM "BusinessSocialAccount"
       WHERE provider = $1 AND status = 'connected' AND "accessToken" IS NOT NULL`,
      [provider],
    );
    if (accounts.length === 0) return 0;

    const now = Date.now();
    let upserted = 0;

    for (const account of accounts) {
      // Respect the refresh interval per account (serverless-safe: uses DB updatedAt)
      if (
        account.updatedAt &&
        now - new Date(account.updatedAt).getTime() <
          METRICS_REFRESH_INTERVAL_MS
      ) {
        continue;
      }
      const adsAccountId = account.adsAccountId || process.env.X_ADS_ACCOUNT_ID;
      if (!adsAccountId) {
        this.logger.warn(
          `Account ${account.id} has no adsAccountId — skipping insights fetch`,
        );
        continue;
      }

      try {
        const end = new Date().toISOString().slice(0, 10);
        const start = new Date(now - days * 86400000)
          .toISOString()
          .slice(0, 10);
        const url =
          `${X_API_BASE}/3/insights/a/${adsAccountId}/campaign_metrics` +
          `?start_time=${start}T00:00:00Z&end_time=${end}T23:59:59Z` +
          `&metric_groups=BILLING,ENGAGEMENT&entity=campaign`;
        const res = await fetch(url, {
          headers: { Authorization: `Bearer ${account.accessToken}` },
        });
        if (!res.ok) {
          const text = await res.text();
          this.logger.warn(
            `X insights ${res.status} for account ${account.id}: ${text.slice(0, 200)}`,
          );
          continue;
        }
        const json: any = await res.json();
        const list = json.data || [];

        for (const item of list) {
          const campaignId = String(item.campaign_id || item.id || '');
          if (!campaignId) continue;
          const metricsByDate = item.metrics || {};
          for (const [dateKey, m] of Object.entries<any>(metricsByDate)) {
            const date = this.normalizeInsightsDate(String(m?.date || dateKey));
            const impressions = Number(m?.impressions || 0);
            const clicks = Number(m?.clicks || 0);
            const spend = Number(m?.spent || 0);
            const conversions = Number(m?.total_engagements || 0);
            const ctr = impressions > 0 ? clicks / impressions : 0;
            await this.databaseService.query(
              `INSERT INTO "CampaignMetricDaily"
               ("accountId", date, "campaignId", "campaignName", impressions, clicks, spend, conversions, "ctr", "updatedAt")
               VALUES ($1, $2::DATE, $3, $4, $5, $6, $7, $8, $9, NOW())
               ON CONFLICT ("accountId", date, "campaignId") DO UPDATE SET
                 "campaignName" = COALESCE(EXCLUDED."campaignName", "CampaignMetricDaily"."campaignName"),
                 impressions = EXCLUDED.impressions,
                 clicks = EXCLUDED.clicks,
                 spend = EXCLUDED.spend,
                 conversions = EXCLUDED.conversions,
                 "ctr" = EXCLUDED."ctr",
                 "updatedAt" = NOW()`,
              [
                account.id,
                date,
                campaignId,
                item.campaign_name || null,
                impressions,
                clicks,
                spend,
                conversions,
                ctr,
              ],
            );
            upserted++;
          }
        }
        await this.databaseService.query(
          `UPDATE "BusinessSocialAccount" SET "updatedAt" = NOW() WHERE id = $1`,
          [account.id],
        );
      } catch (err) {
        this.logger.warn(
          `X insights fetch failed for account ${account.id}: ${err.message}`,
        );
      }
    }
    return upserted;
  }

  // ─── X Ads Conversions API (server-to-server relay) ──────────────

  /**
   * Relay a conversion to X. Best-effort: on success returns sent; on any
   * failure the event stays queued in "SocialConversionOutbox" for retry and
   * the caller still receives 200 (never breaks mobile UX).
   */
  async sendXConversion(dto: TrackConversionDto): Promise<{ status: string }> {
    const payload = {
      ...dto,
      eventSentAt: new Date().toISOString(),
    };

    // Persist to outbox first (audit trail + retry source)
    const queued = await this.databaseService.query(
      `INSERT INTO "SocialConversionOutbox" (payload, status, "attempts")
       VALUES ($1, 'pending', 0) RETURNING id`,
      [JSON.stringify(payload)],
    );
    const outboxId = queued[0]?.id;

    try {
      const delivered = await this.deliverToX(payload);
      await this.databaseService.query(
        `UPDATE "SocialConversionOutbox"
         SET status = $2, "processedAt" = NOW(), "attempts" = "attempts" + 1 WHERE id = $1`,
        [outboxId, delivered ? 'sent' : 'pending'],
      );
      return { status: delivered ? 'sent' : 'queued' };
    } catch (err) {
      this.logger.warn(
        `X conversion relay failed (queued for retry): ${err.message}`,
      );
      await this.databaseService.query(
        `UPDATE "SocialConversionOutbox"
         SET status = 'failed', "lastError" = $2, "attempts" = "attempts" + 1 WHERE id = $1`,
        [outboxId, String(err.message).slice(0, 500)],
      );
      return { status: 'queued' };
    }
  }

  /** Retry pending/failed outbox rows (max 3 attempts). Triggered on stats reads. */
  async retryOutbox(): Promise<{ retried: number; sent: number }> {
    const rows = await this.databaseService.query(
      `SELECT id, payload FROM "SocialConversionOutbox"
       WHERE status IN ('pending','failed') AND "attempts" < 3
       ORDER BY "createdAt" ASC LIMIT 25`,
    );
    let sent = 0;
    for (const row of rows) {
      try {
        const delivered = await this.deliverToX(row.payload);
        await this.databaseService.query(
          `UPDATE "SocialConversionOutbox"
           SET status = $2, "processedAt" = NOW(), "attempts" = "attempts" + 1 WHERE id = $1`,
          [row.id, delivered ? 'sent' : 'pending'],
        );
        if (delivered) sent++;
      } catch {
        await this.databaseService.query(
          `UPDATE "SocialConversionOutbox" SET "attempts" = "attempts" + 1 WHERE id = $1`,
          [row.id],
        );
      }
    }
    return { retried: rows.length, sent };
  }

  /**
   * POST the event to the X Ads Marketing API conversion_events endpoint.
   * Requires: connected account with ads.manage_conversions scope + an
   * ads account id (stored per account or via X_ADS_ACCOUNT_ID env).
   */
  private async deliverToX(payload: any): Promise<boolean> {
    const accounts = await this.databaseService.query(
      `SELECT id, "accessToken", "providerAccountId", "adsAccountId"
       FROM "BusinessSocialAccount"
       WHERE provider = 'x' AND status = 'connected' AND "accessToken" IS NOT NULL
       ORDER BY "updatedAt" DESC LIMIT 1`,
    );
    if (accounts.length === 0) {
      this.logger.log('No connected X account — conversion stays in outbox');
      return false;
    }
    const account = accounts[0];
    const adsAccountId = account.adsAccountId || process.env.X_ADS_ACCOUNT_ID;
    if (!adsAccountId) {
      this.logger.log(
        'No ads account id configured — conversion stays in outbox',
      );
      return false;
    }

    // Resolve a SHA-256 email hash: use the client-provided one if present,
    // otherwise hash the user's email server-side (mobile never needs crypto).
    let emailHash: string | null = payload.hashedEmail || null;
    if (!emailHash && payload.userId) {
      const userRows = await this.databaseService.query(
        'SELECT email FROM "User" WHERE id = $1',
        [payload.userId],
      );
      const email: string | undefined = userRows[0]?.email;
      if (email) {
        emailHash = createHash('sha256')
          .update(email.trim().toLowerCase())
          .digest('hex');
      }
    }

    const url = `${X_API_BASE}/3/conversion_events/${adsAccountId}?event_source=web`;
    const body = {
      battle_test: false,
      conversions: [
        {
          entity: {
            twclid: payload.twclid || null,
            forso: null,
            idem: payload.installId || null,
            sha256_email_hash: emailHash,
            adServicesToken: payload.adServicesToken || null,
          },
          type: payload.eventType,
          immediate: 1,
          timestamp: new Date(payload.eventSentAt || Date.now()).toISOString(),
          value: payload.value ?? null,
          currency: payload.currency ?? null,
          user: {
            idem: payload.installId || null,
            sha256_email: emailHash,
          },
        },
      ],
    };

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${account.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`X conversions ${res.status}: ${text.slice(0, 300)}`);
    }
    return true;
  }

  // ─── Helpers ─────────────────────────────────────────────────────

  private parsePeriod(period: string): number {
    const match = /^(\d+)d$/.exec(period || '');
    const days = match ? parseInt(match[1], 10) : 30;
    return Math.min(Math.max(days, 1), 365);
  }

  private normalizeInsightsDate(raw: string): string {
    // Insights keys look like "2026-11-01T00:00:00Z" or "2026-11-01"
    const m = /^(\d{4}-\d{2}-\d{2})/.exec(raw || '');
    return m ? m[1] : new Date().toISOString().slice(0, 10);
  }
}
