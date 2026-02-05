import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy, VerifyCallback } from 'passport-google-oauth20';
import { ConfigService } from '@nestjs/config';
import { AuthService } from '../auth.service';

@Injectable()
export class GoogleStrategy extends PassportStrategy(Strategy, 'google') {
  constructor(
    private readonly configService: ConfigService,
    private readonly authService: AuthService,
  ) {
    super({
      clientID: configService.get<string>('GOOGLE_CLIENT_ID') || 'placeholder',
      clientSecret:
        configService.get<string>('GOOGLE_CLIENT_SECRET') || 'placeholder',
      callbackURL:
        configService.get<string>('GOOGLE_CALLBACK_URL') ||
        'http://localhost:3001/auth/google/callback',
      scope: ['email', 'profile'],
    });
  }

  async validate(
    accessToken: string,
    refreshToken: string,
    profile: any,
    done: VerifyCallback,
  ): Promise<any> {
    // If Google OAuth is not configured, return early
    const clientID = this.configService.get<string>('GOOGLE_CLIENT_ID');
    if (!clientID || clientID === 'placeholder') {
      return done(new Error('Google OAuth not configured'), null);
    }

    const { id, name, emails } = profile;

    // Check if user already exists with this Google ID
    let user = await this.authService.findUserByOAuthProvider('google', id);

    if (!user) {
      // Check if user exists with this email
      user = await this.authService.findUserByEmail(emails[0].value);

      if (!user) {
        // Create new user
        user = await this.authService.createOAuthUser({
          email: emails[0].value,
          name: `${name.givenName} ${name.familyName}`,
          provider: 'google',
          providerId: id,
          accessToken,
          refreshToken,
        });
      } else {
        // Link existing user to Google account
        await this.authService.linkOAuthAccount(
          user.id,
          'google',
          id,
          accessToken,
          refreshToken,
        );
      }
    } else {
      // Update tokens
      await this.authService.updateOAuthTokens(
        user.id,
        'google',
        accessToken,
        refreshToken,
      );
    }

    // Check if user exists before accessing properties
    if (!user) {
      return done(new Error('Failed to create or find user'), null);
    }

    const payload = {
      userId: user.id,
      email: user.email,
      role: user.role,
    };

    done(null, payload);
  }
}
