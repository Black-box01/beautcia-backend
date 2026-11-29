import { Strategy } from 'passport-jwt';
import { PassportStrategy } from '@nestjs/passport';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export type JwtPayload = {
  userId: string;
  email: string;
  role: string;
};

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  private readonly logger = new Logger(JwtStrategy.name);

  constructor(private readonly configService: ConfigService) {
    // Get JWT secret from environment variables with a fallback
    const jwtSecret =
      configService.get<string>('JWT_SECRET') ||
      'fallback_secret_key_for_development';

    // Log a warning if we're using the fallback secret
    if (!configService.get<string>('JWT_SECRET')) {
      console.warn(
        'WARNING: Using fallback JWT secret. Please set JWT_SECRET environment variable in production.',
      );
    }

    super({
      jwtFromRequest: (req: any) => {
        if (!req) return null;

        // HTTP requests: Authorization header
        const headerAuth =
          req.headers?.authorization ||
          req.handshake?.headers?.authorization ||
          req.handshake?.headers?.Authorization;

        if (
          typeof headerAuth === 'string' &&
          headerAuth.startsWith('Bearer ')
        ) {
          return headerAuth.slice(7);
        }

        // WebSocket auth: token sent in handshake auth
        const authToken =
          req.handshake?.auth?.token || req.auth?.token || req.headers?.token;

        if (typeof authToken === 'string') {
          return authToken.startsWith('Bearer ')
            ? authToken.slice(7)
            : authToken;
        }

        return null;
      },
      ignoreExpiration: false,
      secretOrKey: jwtSecret,
    });
  }

  async validate(payload: JwtPayload) {
    this.logger.debug(
      `JWT validated for user: ${payload.email}, role: ${payload.role}`,
    );
    console.log('[JWT Strategy] Payload:', payload);
    return payload;
  }
}
