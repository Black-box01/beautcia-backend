import { Injectable, Logger } from '@nestjs/common';
import { createHash } from 'crypto';
import { DatabaseService } from '../database/database.service';
import { AppConversionDto } from './dto/app-conversion.dto';

/**
 * X (Twitter) App Conversion API client — server-side only.
 *
 * Endpoint (fixed by X): POST https://ads-api.x.com/12/accounts/{account}/measurement/app_conversions
 * Auth:   X-App-Conversion-Token header, read from X_APP_CONVERSION_TOKEN env.
 *         The access token is generated in X Ads Manager ("Send events to X App
 *         Conversion API" window) and set by the operator — never hard-coded.
 *
 * This is DISTINCT from the OAuth Marketing "conversions" relay already in
 * SocialAnalyticsService (api.x.com/3/conversion_events). The App Conversion
 * API is a measurement endpoint keyed by an app-wide token, so it needs no
 * per-business OAuth and is the path used for app installs.
 */

// X App Store id for Beautcia iOS and the Ads Manager account that owns the
// measurement endpoint. Overridable via env for a second app / account.
const DEFAULT_APP_ID = '6754828178';
// Beautcia Android is keyed by its Google Play package name instead.
const DEFAULT_ANDROID_APP_ID = 'com.yeka1.beautcia';
const DEFAULT_ACCOUNT_ID = '18ce55ulnne';
const APP_CONVERSION_URL = (accountId: string) =>
  `https://ads-api.x.com/12/accounts/${accountId}/measurement/app_conversions`;
// Documented hard limit per request.
const MAX_BATCH = 500;

/** Server-captured request context used to build ip + user_agent identifiers. */
export interface AppConversionContext {
  ip?: string;
  userAgent?: string;
}

export interface AppConversionResult {
  status: 'sent' | 'skipped' | 'error';
  processed?: number;
  debugId?: string;
  message?: string;
}

@Injectable()
export class AppConversionService {
  private readonly logger = new Logger(AppConversionService.name);

  constructor(private readonly databaseService: DatabaseService) {}

  /**
   * Build one conversion from the (optionally user-resolved) DTO + request
   * context, then relay it. Never throws: failures are logged and reported so
   * a bad X response can't break the calling mobile request.
   */
  async trackAppConversion(
    dto: AppConversionDto,
    ctx: AppConversionContext = {},
  ): Promise<AppConversionResult> {
    const conversion = await this.buildConversion(dto, ctx);
    if (!conversion) {
      return { status: 'skipped', message: 'No usable identifiers' };
    }
    // Tokens are generated per app in Ads Manager, so pick the one that
    // matches this conversion's OS before relaying.
    return this.sendConversions([conversion], this.resolveToken(conversion.os_type));
  }

  /**
   * Resolve the App Conversion access token for an OS.
   * X issues a separate token per app (iOS / Android), so the per-OS vars
   * take priority; X_APP_CONVERSION_TOKEN remains the shared fallback for
   * single-app setups and untyped server-side sends.
   */
  private resolveToken(osType?: string): string | undefined {
    const perOsKey =
      osType === 'ANDROID'
        ? 'X_APP_CONVERSION_TOKEN_ANDROID'
        : osType === 'IOS'
          ? 'X_APP_CONVERSION_TOKEN_IOS'
          : undefined;
    return (perOsKey && process.env[perOsKey]) || process.env.X_APP_CONVERSION_TOKEN || undefined;
  }

  /**
   * Send one or more fully-formed conversions, chunked to <= 500 per request.
   */
  async sendConversions(
    conversions: Record<string, any>[],
    tokenArg?: string,
  ): Promise<AppConversionResult> {
    // Same batch = same app/OS; use the first conversion to pick the token.
    const token = tokenArg || this.resolveToken(conversions[0]?.os_type);
    if (!token) {
      this.logger.warn(
        'X_APP_CONVERSION_TOKEN is not set — App Conversion event skipped (add it in Vercel env / .env)',
      );
      return { status: 'skipped', message: 'X_APP_CONVERSION_TOKEN not configured' };
    }

    const accountId = process.env.X_APP_CONVERSION_ACCOUNT_ID || DEFAULT_ACCOUNT_ID;
    const url = APP_CONVERSION_URL(accountId);

    let processed = 0;
    let debugId: string | undefined;

    try {
      for (let i = 0; i < conversions.length; i += MAX_BATCH) {
        const batch = conversions.slice(i, i + MAX_BATCH);
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'X-App-Conversion-Token': token,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ conversions: batch }),
        });

        const text = await res.text();
        if (!res.ok) {
          this.logger.error(
            `X App Conversion ${res.status}: ${text.slice(0, 400)}`,
          );
          return {
            status: 'error',
            message: `X responded ${res.status}: ${text.slice(0, 200)}`,
          };
        }

        let json: any = {};
        try {
          json = JSON.parse(text);
        } catch {
          /* empty body — treat as success */
        }
        processed += Number(json?.data?.conversions_processed ?? batch.length);
        debugId = json?.data?.debug_id || debugId;
      }
      return { status: 'sent', processed, debugId };
    } catch (err) {
      this.logger.error(`X App Conversion relay failed: ${(err as Error).message}`);
      return { status: 'error', message: (err as Error).message };
    }
  }

  // ─── Payload builder ─────────────────────────────────────────────

  private async buildConversion(
    dto: AppConversionDto,
    ctx: AppConversionContext,
  ): Promise<Record<string, any> | null> {
    const identifiers: Array<Record<string, string>> = [];

    // 1. Raw device advertising ID (IDFA / Android AAID) — sent unhashed.
    const deviceId = this.normalizeDeviceId(dto.device_id);
    if (deviceId) identifiers.push({ device_id: deviceId });

    // 2. Hashed email + phone. Prefer explicit values; otherwise resolve from
    //    the userId so the device never needs a crypto module.
    let email = dto.email?.trim() || '';
    let phone = dto.phone_number?.trim() || '';
    if ((!email || !phone) && dto.userId) {
      const rows = await this.databaseService.query(
        'SELECT email, "phoneNumber" FROM "User" WHERE id = $1',
        [dto.userId],
      );
      if (rows.length > 0) {
        email = email || rows[0].email || '';
        phone = phone || rows[0].phoneNumber || '';
      }
    }
    const hashedEmail = this.sha256Hex(this.normalizeEmail(email));
    if (hashedEmail) identifiers.push({ hashed_email: hashedEmail });

    const hashedPhone = this.sha256Hex(this.normalizePhone(phone));
    if (hashedPhone) identifiers.push({ hashed_phone_number: hashedPhone });

    // 3. ip_address + user_agent — must be sent together (per X docs).
    const ip = (ctx.ip || '').trim();
    const ua = (ctx.userAgent || '').trim();
    if (ip && ua) {
      identifiers.push({ ip_address: ip });
      identifiers.push({ user_agent: ua });
    }

    // At least one identifier is required; otherwise there is nothing to match.
    if (identifiers.length === 0) return null;

    const osType = (dto.os_type || 'IOS').toUpperCase();
    // Android apps are keyed by the Play package name, iOS by the App Store id.
    const defaultAppId =
      osType === 'ANDROID'
        ? process.env.X_ANDROID_APP_ID || DEFAULT_ANDROID_APP_ID
        : process.env.X_APP_ID || DEFAULT_APP_ID;

    const conversion: Record<string, any> = {
      app_id: dto.app_id || defaultAppId,
      os_type: osType,
      event_name: (dto.event_name || 'INSTALL').toUpperCase(),
      conversion_timestamp: dto.conversion_timestamp || Date.now(),
      identifiers,
      limit_ad_tracking: this.resolveLimitAdTracking(dto),
    };

    if (typeof dto.value === 'number') conversion.value = dto.value;
    if (dto.price_currency) conversion.price_currency = dto.price_currency;
    if (typeof dto.number_items === 'number') {
      conversion.number_items = dto.number_items;
    }
    if (Array.isArray(dto.contents) && dto.contents.length) {
      conversion.contents = dto.contents;
    }
    return conversion;
  }

  /**
   * limit_ad_tracking comes from ATT on iOS 14.5+. The device supplies it when
   * known; when a raw device_id (IDFA) is present we treat tracking as allowed,
   * and when nothing is supplied we default conservative (true) so we never
   * claim consent we didn't get.
   */
  private resolveLimitAdTracking(dto: AppConversionDto): boolean {
    if (typeof dto.limit_ad_tracking === 'boolean') {
      return dto.limit_ad_tracking;
    }
    const deviceId = this.normalizeDeviceId(dto.device_id);
    if (deviceId) return false; // had a real IDFA → ATT was granted
    return true;
  }

  // ─── Normalization / hashing helpers ─────────────────────────────

  /** A zeroed-out IDFA (all zeros) means restricted/denied — drop it. */
  private normalizeDeviceId(raw?: string): string | null {
    const v = (raw || '').trim();
    if (!v) return null;
    if (/^0+(-0+)*$/i.test(v)) return null; // 00000000-0000-0000-0000-000000000000
    return v;
  }

  /** Trim + lowercase an email. Returns '' for anything without an '@'. */
  private normalizeEmail(raw?: string): string {
    const v = (raw || '').trim().toLowerCase();
    return v.includes('@') ? v : '';
  }

  /**
   * Best-effort E.164: strip everything but digits and a leading '+', then
   * ensure a leading '+'. Numbers already carrying a country code pass
   * through; a bare national number is prefixed only if it used '00'.
   */
  private normalizePhone(raw?: string): string {
    let v = (raw || '').trim();
    if (!v) return '';
    const hadPlus = v.startsWith('+');
    v = v.replace(/[^\d]/g, '');
    if (!v) return '';
    if (hadPlus) return `+${v}`;
    if (v.startsWith('00')) return `+${v.replace(/^0+/, '')}`;
    // No explicit country code and no way to infer it reliably — return the
    // digits with a '+' only when it already looks international (11+ digits).
    return v.length >= 11 ? `+${v}` : '';
  }

  /** SHA-256 as lowercase hex, or '' for an empty value. */
  private sha256Hex(value: string): string {
    if (!value) return '';
    return createHash('sha256').update(value).digest('hex');
  }
}
