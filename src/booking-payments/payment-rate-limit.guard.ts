import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

@Injectable()
export class PaymentRateLimitGuard implements CanActivate {
  private static readonly entries = new Map<string, RateLimitEntry>();
  private static readonly limit = 30;
  private static readonly windowMs = 60_000;

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const userId = request.user?.userId || request.ip || 'anonymous';
    const key = `${request.method}:${request.route?.path || request.url}:${userId}`;
    const now = Date.now();
    const entry = PaymentRateLimitGuard.entries.get(key);

    if (!entry || entry.resetAt <= now) {
      PaymentRateLimitGuard.entries.set(key, {
        count: 1,
        resetAt: now + PaymentRateLimitGuard.windowMs,
      });
      if (PaymentRateLimitGuard.entries.size > 5000) {
        for (const [entryKey, value] of PaymentRateLimitGuard.entries) {
          if (value.resetAt <= now) {
            PaymentRateLimitGuard.entries.delete(entryKey);
          }
        }
      }
      return true;
    }

    entry.count += 1;
    if (entry.count > PaymentRateLimitGuard.limit) {
      throw new HttpException(
        'Too many payment requests. Please try again shortly.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return true;
  }
}
