import { Injectable, Logger } from '@nestjs/common';
import { Redis } from '@upstash/redis';
import { createHash } from 'crypto';

/**
 * Upstash Redis response cache.
 *
 * Design notes:
 *  - **Fail open.** Any Redis error (or a 1s timeout) returns a cache miss and
 *    the request runs normally. Redis must never take the API down.
 *  - **No credentials = no-op.** Without `UPSTASH_REDIS_REST_URL` and
 *    `UPSTASH_REDIS_REST_TOKEN` every method is a cheap no-op, so this can be
 *    deployed before the database is provisioned. `CACHE_ENABLED=false`
 *    force-disables it for rollback.
 *  - **Versioned namespaces.** Keys embed a per-namespace version. A write
 *    increments the version, which invalidates every key in that namespace in
 *    one command. Old payloads become unreachable and expire on their TTL.
 *  - **Short version memo.** The version is memoised in process for 5 seconds,
 *    so a normal cached read costs one Redis command instead of two. An admin
 *    edit is visible on every instance within 5 seconds.
 */

const KEY_PREFIX = 'beautcia:cache';
const VERSION_MEMO_MS = 5_000;
const OP_TIMEOUT_MS = 1_000;
const FAILURE_THRESHOLD = 3;
const FAILURE_COOLDOWN_MS = 30_000;

interface CachedPayload<T> {
  data: T;
  cachedAt: number;
}

type ExecuteResult<T> = { ok: true; value: T } | { ok: false };

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`Redis operation timed out after ${ms}ms`)),
      ms,
    );
    // Do not keep the serverless event loop alive for the timeout itself.
    (timer as unknown as { unref?: () => void }).unref?.();
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

@Injectable()
export class CacheService {
  private readonly logger = new Logger(CacheService.name);
  private readonly redis: Redis | null = null;
  private readonly versions = new Map<
    string,
    { value: number; expiresAt: number }
  >();
  private failures = 0;
  private bypassUntil = 0;

  constructor() {
    const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
    const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
    const enabled =
      (process.env.CACHE_ENABLED || 'true').toLowerCase() !== 'false';

    if (url && token && enabled) {
      try {
        this.redis = new Redis({ url, token, retry: { retries: 1 } });
        this.logger.log('Upstash Redis response cache enabled');
      } catch (error) {
        this.logger.error(
          `Upstash Redis response cache disabled (invalid config): ${
            (error as Error)?.message || error
          }`,
        );
      }
    } else {
      this.logger.log(
        'Upstash Redis response cache disabled (set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN to enable)',
      );
    }
  }

  get enabled(): boolean {
    return this.redis !== null;
  }

  /**
   * Build a compact, versioned cache key. Returns null when the cache is off
   * or Redis is in its failure cooldown, which makes the caller bypass it.
   */
  async buildKey(namespace: string, resource: string): Promise<string | null> {
    if (!this.redis) return null;
    const version = await this.currentVersion(namespace);
    if (version === null) return null;
    const digest = createHash('sha1').update(resource).digest('hex');
    return `${KEY_PREFIX}:${namespace}:v${version}:${digest}`;
  }

  async get<T>(key: string): Promise<T | null> {
    if (!this.redis) return null;
    const result = await this.execute(() =>
      this.redis!.get<CachedPayload<T>>(key),
    );
    if (!result.ok) return null;
    const payload = result.value;
    if (
      !payload ||
      typeof payload !== 'object' ||
      !Object.prototype.hasOwnProperty.call(payload, 'data')
    ) {
      return null;
    }
    return payload.data;
  }

  async set<T>(key: string, value: T, ttlSeconds: number): Promise<void> {
    if (!this.redis) return;
    const payload: CachedPayload<T> = { data: value, cachedAt: Date.now() };
    const ex = Math.max(1, Math.floor(ttlSeconds));
    await this.execute(() => this.redis!.set(key, payload, { ex }));
  }

  async invalidate(namespaces: string[]): Promise<void> {
    if (!this.redis || namespaces.length === 0) return;
    await Promise.all(
      namespaces.map(async (namespace) => {
        const result = await this.execute(() =>
          this.redis!.incr(`${KEY_PREFIX}:ver:${namespace}`),
        );
        if (!result.ok) {
          this.logger.warn(
            `Cache invalidation failed for "${namespace}"; entries expire on their TTL`,
          );
          return;
        }
        const value = Number(result.value) || 1;
        this.versions.set(namespace, {
          value,
          expiresAt: Date.now() + VERSION_MEMO_MS,
        });
      }),
    );
  }

  private async currentVersion(namespace: string): Promise<number | null> {
    if (!this.redis) return null;
    if (Date.now() < this.bypassUntil) return null;

    const memo = this.versions.get(namespace);
    if (memo && memo.expiresAt > Date.now()) return memo.value;

    const result = await this.execute(() =>
      this.redis!.get<number | string>(`${KEY_PREFIX}:ver:${namespace}`),
    );
    if (!result.ok) return null;

    const value =
      result.value === null || result.value === undefined
        ? 0
        : Number(result.value) || 0;
    this.versions.set(namespace, {
      value,
      expiresAt: Date.now() + VERSION_MEMO_MS,
    });
    return value;
  }

  private async execute<T>(
    operation: () => Promise<T>,
  ): Promise<ExecuteResult<T>> {
    if (!this.redis || Date.now() < this.bypassUntil) return { ok: false };
    try {
      const value = await withTimeout(operation(), OP_TIMEOUT_MS);
      this.failures = 0;
      return { ok: true, value };
    } catch (error) {
      this.failures += 1;
      if (this.failures >= FAILURE_THRESHOLD) {
        this.failures = 0;
        this.bypassUntil = Date.now() + FAILURE_COOLDOWN_MS;
        this.logger.warn(
          `Upstash Redis unavailable; cache bypassed for ${
            FAILURE_COOLDOWN_MS / 1000
          }s: ${(error as Error)?.message || error}`,
        );
      }
      return { ok: false };
    }
  }
}
