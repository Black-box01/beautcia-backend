import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  Logger,
} from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import { Request } from 'express';
import { AuditLogService } from './audit-log.service';

/**
 * Global interceptor that automatically logs all mutating admin actions
 * (POST, PUT, PATCH, DELETE) to the AuditLog table.
 * GET requests are NOT logged to avoid noise.
 *
 * The developer account (onyevid@gmail.com) is silently excluded inside AuditLogService.log().
 */
@Injectable()
export class AuditLogInterceptor implements NestInterceptor {
  private readonly logger = new Logger(AuditLogInterceptor.name);

  constructor(private readonly auditLogService: AuditLogService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest<Request>();
    const method = request.method?.toUpperCase();

    // Only log mutating operations
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
      return next.handle();
    }

    const user = (request as any).user;
    if (!user?.email) {
      return next.handle();
    }

    // Map HTTP method to audit action
    const actionMap: Record<string, string> = {
      POST: 'CREATE',
      PUT: 'UPDATE',
      PATCH: 'UPDATE',
      DELETE: 'DELETE',
    };

    const action = actionMap[method] || 'UPDATE';

    // Extract entity from the route path (e.g., /users/123 -> User, /bookings -> Booking)
    const pathParts = request.path.split('/').filter(Boolean);
    let entity = '';
    let entityId = '';

    if (pathParts.length >= 1) {
      const resource = pathParts[0];
      // Map route segments to entity names
      const entityMap: Record<string, string> = {
        users: 'User',
        businesses: 'Business',
        bookings: 'Booking',
        services: 'Service',
        staff: 'Staff',
        reviews: 'Review',
        withdrawals: 'Withdrawal',
        transactions: 'Transaction',
        reports: 'Report',
        support: 'Support',
        blog: 'Blog',
        faq: 'FAQ',
        testimonials: 'Testimonial',
        'site-content': 'SiteContent',
        notifications: 'Notification',
        auth: 'Auth',
      };
      entity = entityMap[resource] || resource;
    }

    // Check for entity ID in the path (e.g., /users/user_xxx)
    if (pathParts.length >= 2 && pathParts[1].includes('_')) {
      entityId = pathParts[1];
    }

    // Build a human-readable description
    const description = this.buildDescription(
      action,
      entity,
      entityId,
      request.body,
    );

    return next.handle().pipe(
      tap((responseData) => {
        // Fire-and-forget audit log — don't block the response
        this.auditLogService
          .log({
            userId: user.userId || user.id,
            userEmail: user.email,
            userName: user.name || user.email,
            action,
            entity,
            entityId:
              entityId || responseData?.id || responseData?.data?.id || '',
            description,
            details: {
              method,
              path: request.path,
              body: this.sanitizeBody(request.body),
              statusCode: context.switchToHttp().getResponse().statusCode,
            },
            ipAddress: this.getClientIp(request),
            userAgent: request.headers['user-agent'] || '',
          })
          .catch((err) => this.logger.warn('Audit log failed:', err.message));
      }),
    );
  }

  private buildDescription(
    action: string,
    entity: string,
    entityId: string,
    body: any,
  ): string {
    const entityLabel = entity || 'Record';
    const idLabel = entityId ? ` (${entityId})` : '';

    switch (action) {
      case 'CREATE':
        return `Created new ${entityLabel}${idLabel}`;
      case 'UPDATE':
        return `Updated ${entityLabel}${idLabel}`;
      case 'DELETE':
        return `Deleted ${entityLabel}${idLabel}`;
      default:
        return `${action} on ${entityLabel}${idLabel}`;
    }
  }

  /**
   * Remove sensitive fields from the body before storing in audit log.
   */
  private sanitizeBody(body: any): Record<string, any> {
    if (!body || typeof body !== 'object') return {};
    const sanitized = { ...body };
    const sensitiveFields = [
      'password',
      'currentPassword',
      'newPassword',
      'token',
      'secret',
      'creditCard',
    ];
    for (const field of sensitiveFields) {
      if (field in sanitized) {
        sanitized[field] = '[REDACTED]';
      }
    }
    return sanitized;
  }

  private getClientIp(request: Request): string {
    const forwarded = request.headers['x-forwarded-for'];
    if (forwarded) {
      return Array.isArray(forwarded)
        ? forwarded[0]
        : forwarded.split(',')[0].trim();
    }
    return request.ip || request.socket?.remoteAddress || '';
  }
}
