import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Observable, lastValueFrom, of } from 'rxjs';
import {
  CACHEABLE_KEY,
  CACHE_INVALIDATE_KEY,
  CacheableOptions,
} from './cache.decorators';
import { CacheService } from './cache.service';

/**
 * Applies `@Cacheable` and `@InvalidateCache` metadata.
 *
 * Order matters: invalidation runs after a successful write and *awaits* the
 * version bump, so the response cannot race ahead of the invalidation. Cache
 * errors never fail the request (the service fails open).
 */
@Injectable()
export class CacheInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly cache: CacheService,
  ) {}

  async intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<Observable<any>> {
    const handler = context.getHandler();
    const request = context.switchToHttp().getRequest();
    const response = context.switchToHttp().getResponse();

    const invalidate = this.reflector.get<string[]>(
      CACHE_INVALIDATE_KEY,
      handler,
    );
    if (invalidate && invalidate.length > 0) {
      const result = await lastValueFrom(next.handle());
      await this.cache.invalidate(invalidate);
      return of(result);
    }

    const options = this.reflector.get<CacheableOptions>(
      CACHEABLE_KEY,
      handler,
    );
    if (!options) return next.handle();

    if (request.method !== 'GET' || !this.cache.enabled) {
      this.setHeader(response, 'BYPASS');
      return next.handle();
    }

    if (options.requireQuery) {
      for (const [key, expected] of Object.entries(options.requireQuery)) {
        if (String(request.query?.[key] ?? '') !== expected) {
          this.setHeader(response, 'BYPASS');
          return next.handle();
        }
      }
    }

    const key = await this.cache.buildKey(
      options.namespace,
      canonicalUrl(request),
    );
    if (!key) {
      this.setHeader(response, 'BYPASS');
      return next.handle();
    }

    const cached = await this.cache.get<unknown>(key);
    if (cached !== null) {
      this.setHeader(response, 'HIT');
      return of(cached);
    }

    const result = await lastValueFrom(next.handle());
    this.setHeader(response, 'MISS');

    const statusCode = Number(response.statusCode) || 200;
    if (
      statusCode >= 200 &&
      statusCode < 300 &&
      result !== null &&
      result !== undefined
    ) {
      await this.cache.set(key, result, options.ttl ?? 60);
    }
    return of(result);
  }

  private setHeader(response: any, value: 'HIT' | 'MISS' | 'BYPASS'): void {
    if (typeof response?.setHeader === 'function') {
      response.setHeader('X-Cache', value);
    }
  }
}

/**
 * Stable cache key input: path + query parameters sorted by name, so
 * `?a=1&b=2` and `?b=2&a=1` share an entry.
 */
function canonicalUrl(request: any): string {
  const rawPath = String(request.path || request.url || '/');
  const path = rawPath.split('?')[0];
  const query = request.query || {};
  const params = new URLSearchParams();
  for (const key of Object.keys(query).sort()) {
    const value = query[key];
    if (Array.isArray(value)) {
      for (const item of value) params.append(key, String(item));
    } else if (value !== undefined && value !== null) {
      params.set(key, String(value));
    }
  }
  const queryString = params.toString();
  return queryString ? `${path}?${queryString}` : path;
}
