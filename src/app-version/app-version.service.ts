import { Injectable } from '@nestjs/common';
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
  constructor(private readonly configService: ConfigService) {}

  /**
   * Resolves the latest published version info for a platform.
   * Values are configurable via environment variables so a new release can be
   * announced without redeploying the mobile binary:
   *   APP_VERSION_ANDROID / APP_VERSION_IOS       -> latest store version
   *   APP_MIN_VERSION_ANDROID / APP_MIN_VERSION_IOS -> force-update threshold
   *   APP_RELEASE_NOTES                            -> optional changelog text
   */
  getVersionInfo(platform: string, currentVersion?: string): AppVersionInfo {
    const isIOS = (platform || '').toLowerCase() === 'ios';

    const version =
      this.configService.get<string>(
        isIOS ? 'APP_VERSION_IOS' : 'APP_VERSION_ANDROID',
      ) || (isIOS ? '1.0.0' : '1.0.0');

    const minVersion =
      this.configService.get<string>(
        isIOS ? 'APP_MIN_VERSION_IOS' : 'APP_MIN_VERSION_ANDROID',
      ) || '1.0.0';

    const releaseNotes =
      this.configService.get<string>('APP_RELEASE_NOTES') || '';

    const storeUrl = isIOS
      ? this.configService.get<string>('APP_STORE_URL_IOS') ||
        'https://apps.apple.com/us/app/beautcia/id6754828178'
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
}
