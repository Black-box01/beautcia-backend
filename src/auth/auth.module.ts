import { Module } from '@nestjs/common';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtStrategy } from './strategies/jwt.strategy';
import { GoogleStrategy } from './strategies/google.strategy';
import { AppleStrategy } from './strategies/apple.strategy';
import { RolesGuard } from './guards/roles.guard';
import { BusinessOwnerGuard } from './guards/business-owner.guard';
import { StaffGuard } from './guards/staff.guard';
import { EmailModule } from '../email/email.module';
import { DatabaseModule } from '../database/database.module';

@Module({
  imports: [
    DatabaseModule,
    EmailModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: async (configService: ConfigService) => {
        // Get JWT secret from environment variables with a fallback
        const jwtSecret =
          configService.get<string>('JWT_SECRET') ||
          'fallback_secret_key_for_development';

        // Log a warning if we're using the fallback secret
        if (!configService.get<string>('JWT_SECRET')) {
          console.warn(
            'WARNING: Using fallback JWT secret in JwtModule. Please set JWT_SECRET environment variable in production.',
          );
        }

        return {
          secret: jwtSecret,
          signOptions: { expiresIn: '1d' }, // 1 day
        };
      },
      inject: [ConfigService],
    }),
  ],
  providers: [
    AuthService,
    JwtStrategy,
    GoogleStrategy,
    AppleStrategy,
    RolesGuard,
    BusinessOwnerGuard,
    StaffGuard,
  ],
  controllers: [AuthController],
  exports: [
    AuthService,
    JwtStrategy,
    GoogleStrategy,
    AppleStrategy,
    RolesGuard,
    BusinessOwnerGuard,
    StaffGuard,
  ],
})
export class AuthModule {}
