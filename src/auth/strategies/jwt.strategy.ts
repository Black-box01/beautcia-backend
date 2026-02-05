import { ExtractJwt, Strategy } from 'passport-jwt';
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
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: jwtSecret,
    });
  }

  async validate(payload: JwtPayload) {
    return payload;
  }
}
