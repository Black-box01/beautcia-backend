import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface AppVersionInfo {
  platform: string;
  version: string;
  minVersion: string;
  forceUpdate: boolean;
  storeUrl: string;
  releaseNotes: string;
}

/**
 * Compares two dotted version strings.
 * Returns 1 if a > b, -1 if a < b, 0 if equal.
 */
function compareVersions(a: string, b: string): number {
  const pa = (a || '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = (b || '').split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const va = i < pa.length ? pa[i] : 0;
    const vb = i < pb.length ? pb[i] : 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

@Injectable()
export class AppVersionService {
  private readonly logger = new Logger(AppVersionService.name);
  private readonly storeVersionCache = new Map<
    'ios' | 'android',
    { version: string | null; expiresAt: number }
  >();
  private readonly STORE_CACHE_TTL_MS = 30 * 60 * 1000;
  private readonly IOS_APP_ID = '6754828178';
  private readonly ANDROID_PACKAGE = 'com.yeka1.beautcia';

  constructor(private readonly configService: ConfigService) {}

  /**
   * Resolves the latest published version info for a platform.
   * The live store version is fetched from the public store listings and cached
   * for 30 minutes. APP_VERSION_* / APP_MIN_VERSION_* remain as fallbacks and
   * let us override the store value without redeploying the backend.
   */
  async getVersionInfo(
    platform: string,
    currentVersion?: string,
  ): Promise<AppVersionInfo> {
    const isIOS = (platform || '').toLowerCase() === 'ios';

    const storeVersion = await this.getLatestStoreVersion(isIOS);
    const version =
      storeVersion ||
      this.configService.get<string>(
        isIOS ? 'APP_VERSION_IOS' : 'APP_VERSION_ANDROID',
      ) ||
      (isIOS ? '1.7.2' : '1.6.8');

    const minVersion =
      this.configService.get<string>(
        isIOS ? 'APP_MIN_VERSION_IOS' : 'APP_MIN_VERSION_ANDROID',
      ) || '1.0.0';

    const releaseNotes =
      this.configService.get<string>('APP_RELEASE_NOTES') || '';

    const storeUrl = isIOS
      ? this.configService.get<string>('APP_STORE_URL_IOS') ||
        'https://apps.apple.com/app/id6754828178'
      : this.configService.get<string>('APP_STORE_URL_ANDROID') ||
        'https://play.google.com/store/apps/details?id=com.yeka1.beautcia';

    // Force update when the client is below the minimum supported version.
    const forceUpdate = currentVersion
      ? compareVersions(currentVersion, minVersion) < 0
      : false;

    return {
      platform: isIOS ? 'ios' : 'android',
      version,
      minVersion,
      forceUpdate,
      storeUrl,
      releaseNotes,
    };
  }

  private async getLatestStoreVersion(isIOS: boolean): Promise<string | null> {
    const key = isIOS ? 'ios' : 'android';
    const cached = this.storeVersionCache.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.version;
    }

    const version = isIOS
      ? await this.fetchIosStoreVersion()
      : await this.fetchAndroidStoreVersion();
    this.storeVersionCache.set(key, {
      version,
      expiresAt: Date.now() + this.STORE_CACHE_TTL_MS,
    });
    return version;
  }

  private async fetchIosStoreVersion(): Promise<string | null> {
    try {
      const response = await fetch(
        `https://itunes.apple.com/lookup?id=${this.IOS_APP_ID}&country=ng`,
        { signal: AbortSignal.timeout(6_000) },
      );
      if (!response.ok) return null;
      const data = (await response.json()) as {
        results?: Array<{ version?: unknown }>;
      };
      const version = data?.results?.[0]?.version;
      return typeof version === 'string' && /^\d+(\.\d+)*$/.test(version)
        ? version
        : null;
    } catch (error) {
      this.logger.warn(
        `Unable to read the iOS store version: ${(error as Error).message}`,
      );
      return null;
    }
  }

  private async fetchAndroidStoreVersion(): Promise<string | null> {
    try {
      const response = await fetch(
        `https://play.google.com/store/apps/details?id=${this.ANDROID_PACKAGE}&hl=en&gl=NG`,
        {
          headers: {
            'user-agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
          },
          signal: AbortSignal.timeout(8_000),
        },
      );
      if (!response.ok) return null;
      const html = await response.text();
      const match = html.match(/"141":\[\[\["([0-9]+(?:\.[0-9]+)+)"\]\]\]/);
      return match?.[1] || null;
    } catch (error) {
      this.logger.warn(
        `Unable to read the Android store version: ${(error as Error).message}`,
      );
      return null;
    }
  }
}
