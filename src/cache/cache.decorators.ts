import { SetMetadata } from '@nestjs/common';

export const CACHEABLE_KEY = 'beautcia:cacheable';
export const CACHE_INVALIDATE_KEY = 'beautcia:cache:invalidate';

export interface CacheableOptions {
  /** Logical bucket. Invalidating a namespace invalidates every key in it. */
  namespace: string;
  /** Seconds the response stays in Redis. */
  ttl?: number;
  /**
   * Only cache when these query parameters match exactly. Used to cache only
   * public projections, e.g. `{ light: 'true' }` for business lists, so a
   * full/PII response is never written to the shared cache.
   */
  requireQuery?: Record<string, string>;
}

/**
 * Cache a GET handler's response in Upstash Redis.
 *
 * Only use this on endpoints whose response contains **no PII** (no emails,
 * bank details, balances, tokens or full user rows). The cache is shared by
 * every caller, so the response must be identical for all of them.
 */
export const Cacheable = (
  namespace: string,
  ttl = 60,
  requireQuery?: Record<string, string>,
) =>
  SetMetadata(CACHEABLE_KEY, {
    namespace,
    ttl,
    requireQuery,
  } satisfies CacheableOptions);

/**
 * Invalidate one or more cache namespaces after a successful write.
 * Invalidation bumps a version key, so all keys in the namespace become
 * unreachable immediately and expire on their own TTL.
 */
export const InvalidateCache = (...namespaces: string[]) =>
  SetMetadata(CACHE_INVALIDATE_KEY, namespaces);
