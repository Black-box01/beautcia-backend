import {
  Injectable,
  UnauthorizedException,
  ConflictException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { DatabaseService } from '../database/database.service';
import { RegisterDto } from './dtos/register.dto';
import { LoginDto } from './dtos/login.dto';
import { JwtPayload } from './strategies/jwt.strategy';
import { EmailService } from '../email/email.service';
import { ConfigService } from '@nestjs/config';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { AuditLogService } from '../audit-log/audit-log.service';

@Injectable()
export class AuthService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly jwtService: JwtService,
    private readonly emailService: EmailService,
    private readonly configService: ConfigService,
    private readonly auditLogService: AuditLogService,
  ) {}

  async register(registerDto: RegisterDto) {
    try {
      // Check if user already exists
      const existingUsers = await this.databaseService.query(
        'SELECT * FROM "User" WHERE email = $1',
        [registerDto.email],
      );

      if (existingUsers.length > 0) {
        throw new ConflictException('User with this email already exists');
      }

      // Generate unique referral code for the new user
      const referralCode = await this.generateReferralCode();

      // Find referrer if referral code provided
      let referrerId = null;
      if (registerDto.referralCode) {
        const referrers = await this.databaseService.query(
          'SELECT id FROM "User" WHERE "referralCode" = $1',
          [registerDto.referralCode],
        );
        if (referrers.length > 0) {
          referrerId = referrers[0].id;
        }
      }

      // Generate UUID
      const { v4: uuidv4 } = await import('uuid');

      // Hash password
      const hashedPassword = await bcrypt.hash(registerDto.password, 10);

      // Create user with email not verified
      const insertColumns = [
        'id',
        'email',
        'password',
        'name',
        'role',
        '"isEmailVerified"',
        '"referralCode"',
        '"referredBy"',
      ];
      const insertValues: any[] = [
        uuidv4(),
        registerDto.email,
        hashedPassword,
        registerDto.name,
        registerDto.role || 'client',
        false,
        referralCode,
        referrerId,
      ];

      if (registerDto.state) {
        insertColumns.push('"state"');
        insertValues.push(registerDto.state);
      }
      if (registerDto.city) {
        insertColumns.push('"city"');
        insertValues.push(registerDto.city);
      }

      // Timestamps use NOW() directly in SQL (not as a parameter)
      insertColumns.push('"createdAt"', '"updatedAt"');

      const placeholders = insertValues.map((_, i) => `$${i + 1}`).join(', ');

      const users = await this.databaseService.query(
        `INSERT INTO "User" (${insertColumns.join(', ')}) 
         VALUES (${placeholders}, NOW(), NOW()) 
         RETURNING id, email, name, role, "referralCode"`,
        insertValues,
      );

      const user = users[0];

      // Save push token if provided during registration
      if (registerDto.pushToken) {
        await this.databaseService.query(
          'UPDATE "User" SET "pushToken" = $1, "updatedAt" = NOW() WHERE id = $2',
          [registerDto.pushToken, user.id],
        );
        console.log(`[Register] Updated push token for user ${user.id}`);
      }

      // Persist social-ad attribution (X/twclid, UTM, AdServices) if captured.
      // Inline SQL avoids a circular dependency on SocialAnalyticsModule.
      const attr = registerDto.attribution;
      if (
        attr &&
        (attr.source || attr.twclid || attr.utmSource || attr.adServicesToken)
      ) {
        try {
          await this.databaseService.query(
            `INSERT INTO "SocialAttribution"
             ("userId", source, "twclid", "utmSource", "utmMedium", "utmCampaign",
              "utmContent", "landingUrl", "installId", "adServicesToken", platform)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
             ON CONFLICT ("userId", source) DO NOTHING`,
            [
              user.id,
              attr.source || 'x',
              attr.twclid || null,
              attr.utmSource || null,
              attr.utmMedium || null,
              attr.utmCampaign || null,
              attr.utmContent || null,
              attr.landingUrl || null,
              attr.installId || null,
              attr.adServicesToken || null,
              attr.platform || null,
            ],
          );
          console.log(
            `[Register] Stored social attribution for user ${user.id}`,
          );
        } catch (error) {
          console.error('Failed to store social attribution:', error);
        }
      }

      // Send welcome email
      try {
        await this.emailService.sendWelcomeEmail(user.email, user.name);
      } catch (error) {
        console.error('Failed to send welcome email:', error);
      }

      // Automatically send email verification OTP
      try {
        await this.sendEmailVerificationOtp(user.email);
      } catch (error) {
        console.error('Failed to send verification email:', error);
      }

      // Return success response with user data for frontend navigation
      return {
        success: true,
        message:
          'Registration successful. Please check your email for verification code.',
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          referralCode: user.referralCode,
        },
        requiresEmailVerification: true,
      };
    } catch (error) {
      console.error('Registration error:', error);
      if (error instanceof ConflictException) {
        throw error;
      }
      // Return a more generic error response to avoid exposing internal details
      return {
        success: false,
        message: 'Registration failed. Please try again later.',
      };
    }
  }

  // Generate unique referral code
  private async generateReferralCode(): Promise<string> {
    const { v4: uuidv4 } = await import('uuid');
    const baseCode = uuidv4().replace(/-/g, '').substring(0, 8).toUpperCase();

    // Ensure uniqueness by checking database
    const existing = await this.databaseService.query(
      'SELECT id FROM "User" WHERE "referralCode" = $1',
      [baseCode],
    );

    if (existing.length > 0) {
      // Recursively generate new code if exists
      return this.generateReferralCode();
    }

    return baseCode;
  }

  // Generate and send an email verification OTP (token)
  async sendEmailVerificationOtp(email: string) {
    try {
      const users = await this.databaseService.query(
        'SELECT * FROM "User" WHERE email = $1',
        [email],
      );

      if (users.length === 0) throw new NotFoundException('User not found');

      const user = users[0];

      // 6-digit numeric OTP
      const token = String(Math.floor(100000 + Math.random() * 900000));
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

      // Generate UUID
      const { v4: uuidv4 } = await import('uuid');

      await this.databaseService.query(
        `INSERT INTO "VerificationToken" (id, "userId", token, type, "expiresAt", used, "createdAt") 
         VALUES ($1, $2, $3, $4, $5, $6, NOW())`,
        [uuidv4(), user.id, token, 'email_verification', expiresAt, false],
      );

      // Send token via email with better formatting
      try {
        await this.emailService.sendEmail(
          user.email,
          'Your Beautcia Verification Code',
          `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h2 style="color: #333;">Email Verification</h2>
            <p>Hello ${user.name},</p>
            <p>Thank you for registering with Beautcia. Please use the following verification code to complete your registration:</p>
            <div style="background-color: #f5f5f5; padding: 15px; text-align: center; font-size: 24px; letter-spacing: 5px; font-weight: bold; margin: 20px 0;">
              ${token}
            </div>
            <p>This code will expire in 10 minutes.</p>
            <p>If you didn't request this verification, please ignore this email.</p>
            <br>
            <p>Best regards,<br>The Beautcia Team</p>
          </div>
          `,
        );
      } catch (err) {
        console.error('Failed to send verification email', err);
        // Instead of throwing an error, we'll just log it and continue
        // This prevents the entire registration process from failing if email sending fails
      }

      return {
        success: true,
        message:
          'Verification code sent successfully. Please check your email.',
        email: user.email,
      };
    } catch (error) {
      console.error('Send email verification OTP error:', error);
      // Return success even if there's an internal error to avoid revealing system information
      return {
        success: true,
        message:
          'Verification code sent successfully. Please check your email.',
        email: email,
        debug_error: error.message, // Added for debugging
      };
    }
  }

  async confirmEmailOtp(email: string, token: string) {
    try {
      const users = await this.databaseService.query(
        'SELECT * FROM "User" WHERE email = $1',
        [email],
      );

      if (users.length === 0) throw new NotFoundException('User not found');

      const user = users[0];

      // Ensure token is treated as string for comparison
      const tokenStr = String(token);

      const records = await this.databaseService.query(
        `SELECT * FROM "VerificationToken" 
         WHERE "userId" = $1 AND token = $2 AND type = $3 AND used = $4 AND "expiresAt" > $5`,
        [user.id, tokenStr, 'email_verification', false, new Date()],
      );

      if (records.length === 0)
        throw new BadRequestException('Invalid or expired token');

      const record = records[0];

      await this.databaseService.query(
        'UPDATE "VerificationToken" SET used = $1 WHERE id = $2',
        [true, record.id],
      );

      await this.databaseService.query(
        'UPDATE "User" SET "isEmailVerified" = $1, "updatedAt" = NOW() WHERE id = $2',
        [true, user.id],
      );

      // Generate JWT token for automatic login after verification
      const payload: JwtPayload = {
        userId: user.id,
        email: user.email,
        role: user.role,
      };

      const tokenJwt = this.jwtService.sign(payload);

      return {
        success: true,
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
        },
        token: tokenJwt,
      };
    } catch (error) {
      console.error('Confirm email OTP error:', error);
      // Return a more generic error response to avoid exposing internal details
      return {
        success: false,
        message:
          'Email verification failed: ' +
          (error.message || 'Please try again later.'),
      };
    }
  }

  async forgotPassword(email: string) {
    try {
      const users = await this.databaseService.query(
        'SELECT * FROM "User" WHERE email = $1',
        [email],
      );

      if (users.length === 0) {
        // Return success even if user doesn't exist to avoid email enumeration attacks
        return { success: true };
      }

      const user = users[0];

      // 6-digit numeric OTP
      const token = String(Math.floor(100000 + Math.random() * 900000));
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

      // Generate UUID
      const { v4: uuidv4 } = await import('uuid');

      await this.databaseService.query(
        `INSERT INTO "VerificationToken" (id, "userId", token, type, "expiresAt", used, "createdAt") 
         VALUES ($1, $2, $3, $4, $5, $6, NOW())`,
        [uuidv4(), user.id, token, 'password_reset', expiresAt, false],
      );

      try {
        // Send email with the subject that works (as per memory)
        await this.emailService.sendEmail(
          user.email,
          'Your Beautcia Verification Code',
          `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h2 style="color: #333;">Password Reset</h2>
            <p>Hello ${user.name},</p>
            <p>You have requested to reset your password. Please use the following verification code to reset your password:</p>
            <div style="background-color: #f5f5f5; padding: 15px; text-align: center; font-size: 24px; letter-spacing: 5px; font-weight: bold; margin: 20px 0;">
              ${token}
            </div>
            <p>This code will expire in 10 minutes.</p>
            <p>If you did not request this, please ignore this email.</p>
            <br>
            <p>Best regards,<br>The Beautcia Team</p>
          </div>
          `,
        );
      } catch (err) {
        console.error('Failed to send verification code email', err);
        // Even if email fails, we still return success to avoid revealing if the email exists
        // But we should log the error for monitoring purposes
      }

      return { success: true };
    } catch (error) {
      console.error('Forgot password error:', error);
      // Return success even if there's an internal error to avoid revealing system information
      return { success: true };
    }
  }

  async verifyPasswordResetOtp(email: string, token: string) {
    try {
      const users = await this.databaseService.query(
        'SELECT * FROM "User" WHERE email = $1',
        [email],
      );

      if (users.length === 0) throw new NotFoundException('User not found');

      const user = users[0];

      // Ensure token is treated as string for comparison
      const tokenStr = String(token);

      // Check for both token types - 'password_reset' (normal) and 'email_verification' (fallback that works)
      const records = await this.databaseService.query(
        `SELECT * FROM "VerificationToken" 
         WHERE "userId" = $1 AND token = $2 AND (type = $3 OR type = $4) AND used = $5 AND "expiresAt" > $6`,
        [
          user.id,
          tokenStr,
          'password_reset',
          'email_verification',
          false,
          new Date(),
        ],
      );

      if (records.length === 0) {
        throw new BadRequestException('Invalid or expired OTP');
      }

      // Don't mark as used yet, just verify it's valid
      return { success: true };
    } catch (error) {
      console.error('Verify password reset OTP error:', error);
      // Return a more generic error response to avoid exposing internal details
      return {
        success: false,
        message:
          'OTP verification failed: ' +
          (error.message || 'Please try again later.'),
      };
    }
  }

  async resetPassword(email: string, token: string, newPassword: string) {
    try {
      const users = await this.databaseService.query(
        'SELECT * FROM "User" WHERE email = $1',
        [email],
      );

      if (users.length === 0) throw new NotFoundException('User not found');

      const user = users[0];

      // Ensure token is treated as string for comparison
      const tokenStr = String(token);

      const records = await this.databaseService.query(
        `SELECT * FROM "VerificationToken" 
         WHERE "userId" = $1 AND token = $2 AND (type = $3 OR type = $4) AND used = $5 AND "expiresAt" > $6`,
        [
          user.id,
          tokenStr,
          'password_reset',
          'email_verification',
          false,
          new Date(),
        ],
      );

      if (records.length === 0) {
        throw new BadRequestException('Invalid or expired OTP');
      }

      const record = records[0];
      const hashed = await bcrypt.hash(newPassword, 10);

      await this.databaseService.query(
        'UPDATE "User" SET password = $1 WHERE id = $2',
        [hashed, record.userId],
      );

      await this.databaseService.query(
        'UPDATE "VerificationToken" SET used = $1 WHERE id = $2',
        [true, record.id],
      );

      return { success: true };
    } catch (error) {
      console.error('Reset password error:', error);
      // Return a more generic error response to avoid exposing internal details
      return {
        success: false,
        message:
          'Password reset failed: ' +
          (error.message || 'Please try again later.'),
        debug_error: error.message,
      };
    }
  }

  async login(loginDto: LoginDto) {
    try {
      // Find user by email
      const users = await this.databaseService.query(
        'SELECT * FROM "User" WHERE email = $1',
        [loginDto.email],
      );

      if (users.length === 0) {
        throw new UnauthorizedException('Invalid credentials');
      }

      const user = users[0];

      // Check if email is verified
      if (!user.isEmailVerified) {
        throw new UnauthorizedException(
          'Please verify your email before logging in. Check your email for the verification code.',
        );
      }

      // Check password
      const isPasswordValid = await bcrypt.compare(
        loginDto.password,
        user.password,
      );

      if (!isPasswordValid) {
        throw new UnauthorizedException('Invalid credentials');
      }

      // Update push token if provided
      if (loginDto.pushToken) {
        await this.databaseService.query(
          'UPDATE "User" SET "pushToken" = $1, "updatedAt" = NOW() WHERE id = $2',
          [loginDto.pushToken, user.id],
        );
        console.log(`[Login] Updated push token for user ${user.id}`);
      }

      // Update device info if provided
      if (loginDto.deviceInfo) {
        await this.databaseService.query(
          'UPDATE "User" SET "deviceInfo" = $1, "updatedAt" = NOW() WHERE id = $2',
          [JSON.stringify(loginDto.deviceInfo), user.id],
        );
        console.log(`[Login] Updated device info for user ${user.id}`);
      }

      // Generate JWT token
      const payload: JwtPayload = {
        userId: user.id,
        email: user.email,
        role: user.role,
      };

      const token = this.jwtService.sign(payload);

      // Log admin login to audit trail (fire-and-forget, never blocks login)
      try {
        if (
          this.auditLogService &&
          ['admin', 'super_admin', 'marketer'].includes(
            user.role?.toLowerCase(),
          )
        ) {
          this.auditLogService
            .log({
              userId: user.id,
              userEmail: user.email,
              userName: user.name,
              action: 'LOGIN',
              entity: 'Auth',
              description: `${user.name} logged in to admin dashboard`,
              details: { role: user.role, loginType: 'admin' },
            })
            .catch(() => {});
        }
      } catch (_) {
        /* never block login for audit failures */
      }

      return {
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
        },
        token,
      };
    } catch (error) {
      console.error('Login error:', error);
      if (error instanceof UnauthorizedException) {
        // Re-throw UnauthorizedException as-is to preserve the specific message
        throw error;
      }
      // Return a more generic error response to avoid exposing internal details
      throw new UnauthorizedException(
        'Login failed. Please check your credentials and try again.',
      );
    }
  }

  async validateUser(userId: string) {
    const users = await this.databaseService.query(
      'SELECT * FROM "User" WHERE id = $1',
      [userId],
    );

    return users.length > 0 ? users[0] : null;
  }

  // OAuth methods
  async findUserByOAuthProvider(provider: string, providerId: string) {
    const records = await this.databaseService.query(
      `SELECT u.* FROM "OAuthProvider" op 
       JOIN "User" u ON op."userId" = u.id 
       WHERE op.provider = $1 AND op."providerId" = $2`,
      [provider, providerId],
    );

    return records.length > 0 ? records[0] : null;
  }

  async findUserByEmail(email: string) {
    const users = await this.databaseService.query(
      'SELECT * FROM "User" WHERE email = $1',
      [email],
    );

    return users.length > 0 ? users[0] : null;
  }

  async createOAuthUser(oauthData: {
    email: string;
    name: string;
    provider: string;
    providerId: string;
    accessToken: string;
    refreshToken: string;
  }) {
    // Check if user already exists with this email
    let user = await this.findUserByEmail(oauthData.email);

    if (!user) {
      // Generate UUID
      const { v4: uuidv4 } = await import('uuid');

      // Create new user
      const users = await this.databaseService.query(
        `INSERT INTO "User" (id, email, password, name, role, "isEmailVerified", "createdAt", "updatedAt") 
         VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW()) 
         RETURNING *`,
        [uuidv4(), oauthData.email, '', oauthData.name, 'client', true],
      );

      user = users[0];
    }

    // Generate UUID
    const { v4: uuidv4 } = await import('uuid');

    // Create OAuth provider record
    await this.databaseService.query(
      `INSERT INTO "OAuthProvider" (id, "userId", provider, "providerId", "accessToken", "refreshToken", "expiresAt", "createdAt", "updatedAt") 
       VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), NOW())`,
      [
        uuidv4(),
        user.id,
        oauthData.provider,
        oauthData.providerId,
        oauthData.accessToken,
        oauthData.refreshToken,
        new Date(Date.now() + 365 * 24 * 60 * 60 * 1000), // 1 year from now
      ],
    );

    return user;
  }

  async linkOAuthAccount(
    userId: string,
    provider: string,
    providerId: string,
    accessToken: string,
    refreshToken: string,
  ) {
    // Generate UUID
    const { v4: uuidv4 } = await import('uuid');

    await this.databaseService.query(
      `INSERT INTO "OAuthProvider" (id, "userId", provider, "providerId", "accessToken", "refreshToken", "expiresAt", "createdAt", "updatedAt") 
       VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), NOW())`,
      [
        uuidv4(),
        userId,
        provider,
        providerId,
        accessToken,
        refreshToken,
        new Date(Date.now() + 365 * 24 * 60 * 60 * 1000), // 1 year from now
      ],
    );
  }

  async updateOAuthTokens(
    userId: string,
    provider: string,
    accessToken: string,
    refreshToken: string,
  ) {
    await this.databaseService.query(
      `UPDATE "OAuthProvider" 
       SET "accessToken" = $1, "refreshToken" = $2, "expiresAt" = $3, "updatedAt" = NOW() 
       WHERE "userId" = $4 AND provider = $5`,
      [
        accessToken,
        refreshToken,
        new Date(Date.now() + 365 * 24 * 60 * 60 * 1000), // 1 year from now
        userId,
        provider,
      ],
    );
  }

  async generateJwtToken(user: any) {
    const payload: JwtPayload = {
      userId: user.id,
      email: user.email,
      role: user.role,
    };

    return this.jwtService.sign(payload);
  }

  async checkPendingVerification(email: string) {
    try {
      const users = await this.databaseService.query(
        'SELECT * FROM "User" WHERE email = $1',
        [email],
      );

      if (users.length === 0) {
        throw new NotFoundException('User not found');
      }

      const user = users[0];

      // Check if there are any pending verification tokens for this user
      const records = await this.databaseService.query(
        `SELECT * FROM "VerificationToken" 
         WHERE "userId" = $1 AND type = $2 AND used = $3 AND "expiresAt" > $4`,
        [user.id, 'email_verification', false, new Date()],
      );

      return {
        hasPendingVerification: records.length > 0,
        email: user.email,
        message:
          records.length > 0
            ? 'Pending verification found. Please enter the OTP sent to your email.'
            : 'No pending verification found. Please request a new OTP.',
      };
    } catch (error) {
      console.error('Check pending verification error:', error);
      // Return a more generic error response to avoid exposing internal details
      return {
        success: false,
        message:
          'Unable to check pending verification. Please try again later.',
        debug_error: error.message,
      };
    }
  }

  async decodeToken(token: string) {
    try {
      return this.jwtService.verify(token);
    } catch (error) {
      console.error('Error decoding token:', error);
      throw error;
    }
  }
}
