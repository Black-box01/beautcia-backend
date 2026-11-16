import { Global, Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { CacheInterceptor } from './cache.interceptor';
import { CacheService } from './cache.service';

/**
 * Global response cache. Imported once by AppModule; `@Cacheable` and
 * `@InvalidateCache` work in any feature module without extra imports.
 */
@Global()
@Module({
  providers: [
    CacheService,
    { provide: APP_INTERCEPTOR, useClass: CacheInterceptor },
  ],
  exports: [CacheService],
})
export class CacheModule {}
