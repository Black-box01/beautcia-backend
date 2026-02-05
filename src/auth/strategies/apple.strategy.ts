import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy } from 'passport-apple';
import { ConfigService } from '@nestjs/config';
import { AuthService } from '../auth.service';

@Injectable()
export class AppleStrategy extends PassportStrategy(Strategy, 'apple') {
  constructor(
    private readonly configService: ConfigService,
    private readonly authService: AuthService,
  ) {
    super({
      clientID: configService.get<string>('APPLE_CLIENT_ID') || 'placeholder',
      teamID: configService.get<string>('APPLE_TEAM_ID') || 'placeholder',
      keyID: configService.get<string>('APPLE_KEY_ID') || 'placeholder',
      key:
        configService.get<string>('APPLE_PRIVATE_KEY')?.replace(/\\n/g, '\n') ??
        '',
      callbackURL:
        configService.get<string>('APPLE_CALLBACK_URL') ||
        'http://localhost:3001/auth/apple/callback',
      scope: ['email', 'name'],
    });
  }

  async validate(
    accessToken: string,
    refreshToken: string,
    profile: any,
    done: Function,
  ): Promise<any> {
    // If Apple OAuth is not configured, return early
    const clientID = this.configService.get<string>('APPLE_CLIENT_ID');
    if (!clientID || clientID === 'placeholder') {
      done(new Error('Apple OAuth not configured'), null);
      return;
    }

    const { id, name, email } = profile;

    // Check if user already exists with this Apple ID
    let user = await this.authService.findUserByOAuthProvider('apple', id);

    if (!user) {
      // Check if user exists with this email
      user = await this.authService.findUserByEmail(email);

      if (!user) {
        // Create new user
        user = await this.authService.createOAuthUser({
          email: email,
          name: name
            ? `${name.firstName} ${name.lastName}`
            : email.split('@')[0],
          provider: 'apple',
          providerId: id,
          accessToken,
          refreshToken,
        });
      } else {
        // Link existing user to Apple account
        await this.authService.linkOAuthAccount(
          user.id,
          'apple',
          id,
          accessToken,
          refreshToken,
        );
      }
    } else {
      // Update tokens
      await this.authService.updateOAuthTokens(
        user.id,
        'apple',
        accessToken,
        refreshToken,
      );
    }

    // Check if user exists before accessing properties
    if (!user) {
      done(new Error('Failed to create or find user'), null);
      return;
    }

    const payload = {
      userId: user.id,
      email: user.email,
      role: user.role,
    };

    done(null, payload);
  }
}
