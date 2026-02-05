import {
  Controller,
  Post,
  Body,
  UsePipes,
  ValidationPipe,
  HttpCode,
  HttpStatus,
  Req,
  Res,
  Get,
  UseGuards,
  Query,
  ConflictException,
} from '@nestjs/common';
import { AuthService } from './auth.service';
import { RegisterDto } from './dtos/register.dto';
import { LoginDto } from './dtos/login.dto';
import { ForgotPasswordDto } from './dtos/forgot-password.dto';
import { ResetPasswordDto } from './dtos/reset-password.dto';
import { SendOtpDto } from './dtos/send-otp.dto';
import { ConfirmOtpDto } from './dtos/confirm-otp.dto';
import { VerifyResetOtpDto } from './dtos/verify-reset-otp.dto';
import { AuthGuard } from '@nestjs/passport';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  @UsePipes(new ValidationPipe())
  async register(@Body() registerDto: RegisterDto) {
    try {
      return await this.authService.register(registerDto);
    } catch (error) {
      if (error instanceof ConflictException) {
        throw error;
      }
      console.error('Register controller error:', error);
      // Return a consistent error response
      return {
        success: false,
        message: 'Registration failed. Please try again later.',
      };
    }
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ValidationPipe())
  async login(@Body() loginDto: LoginDto) {
    return this.authService.login(loginDto);
  }

  @Post('send-otp')
  @UsePipes(new ValidationPipe())
  async sendOtp(@Body() dto: SendOtpDto) {
    return this.authService.sendEmailVerificationOtp(dto.email);
  }

  @Post('confirm-otp')
  @UsePipes(new ValidationPipe())
  async confirmOtp(@Body() dto: ConfirmOtpDto) {
    return this.authService.confirmEmailOtp(dto.email, dto.token);
  }

  @Get('check-otp')
  async checkOtp(@Query('email') email: string) {
    return this.authService.checkPendingVerification(email);
  }

  @Post('forgot-password')
  @UsePipes(new ValidationPipe())
  async forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.authService.forgotPassword(dto.email);
  }

  @Post('verify-reset-otp')
  @UsePipes(new ValidationPipe())
  async verifyResetOtp(@Body() dto: VerifyResetOtpDto) {
    return this.authService.verifyPasswordResetOtp(dto.email, dto.token);
  }

  @Post('reset-password')
  @UsePipes(new ValidationPipe())
  async resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(
      dto.email,
      dto.token,
      dto.newPassword,
    );
  }

  @Get('oauth/callback')
  async handleOAuthCallbackGet(@Req() req, @Res() res) {
    try {
      // This endpoint handles OAuth callbacks from providers
      // It receives token and provider as query parameters and redirects to the frontend
      const { token, provider } = req.query;

      if (!token || !provider) {
        return res.status(400).json({
          success: false,
          message: 'Missing token or provider',
        });
      }

      // Decode the JWT token to get user role and email
      let userRole = 'client';
      let userEmail = '';
      try {
        // Use the AuthService to decode the token
        const decodedToken = await this.authService.decodeToken(
          token as string,
        );
        userRole = decodedToken?.role || 'client';
        userEmail = decodedToken?.email || '';
      } catch (error) {
        console.error('Error decoding JWT token:', error);
        // If we can't decode the token, default to client role
        userRole = 'client';
      }

      // Redirect to appropriate home screen based on user role
      const frontendUrl = process.env.FRONTEND_URL || 'beautcia://';
      const redirectParam = userRole === 'business' ? '/business' : '/client';
      const redirectUrl = `${frontendUrl}/oauth/callback?token=${encodeURIComponent(token as string)}&provider=${encodeURIComponent(provider as string)}&redirect=${redirectParam}&email=${encodeURIComponent(userEmail)}`;

      return res.redirect(redirectUrl);
    } catch (error) {
      console.error('OAuth callback GET error:', error);
      return res.status(500).json({
        success: false,
        message: 'Failed to process OAuth callback',
      });
    }
  }

  @Post('oauth/callback')
  async handleOAuthCallback(
    @Body()
    body: {
      token: string;
      provider: string;
      email?: string;
      name?: string;
    },
  ) {
    try {
      // Validate and process the OAuth token
      // This should verify the token with the provider and get user info

      // For now, we'll create or find the user based on the provider and token
      // In a production implementation, you should verify the OAuth token with the provider

      let user;

      if (body.provider === 'google') {
        // For Google OAuth, we would verify the ID token with Google's API
        // For simplicity, we'll trust the token and create/find user
        user = await this.authService.findUserByOAuthProvider(
          'google',
          body.token,
        );

        if (!user && body.email) {
          // Try to find user by email
          user = await this.authService.findUserByEmail(body.email);

          if (!user) {
            // Create new user for Google OAuth
            user = await this.authService.createOAuthUser({
              email: body.email,
              name: body.name || 'Google User', // Will be updated when user completes profile
              provider: 'google',
              providerId: body.token,
              accessToken: body.token,
              refreshToken: '',
            });
          } else {
            // Link existing user to Google account
            await this.authService.linkOAuthAccount(
              user.id,
              'google',
              body.token,
              body.token,
              '',
            );
          }
        }
      } else if (body.provider === 'apple') {
        // For Apple OAuth, we would verify the identity token with Apple's API
        // For simplicity, we'll trust the token and create/find user
        user = await this.authService.findUserByOAuthProvider(
          'apple',
          body.token,
        );

        if (!user && body.email) {
          // Try to find user by email
          user = await this.authService.findUserByEmail(body.email);

          if (!user) {
            // Create new user for Apple OAuth
            user = await this.authService.createOAuthUser({
              email: body.email,
              name: body.name || 'Apple User', // Will be updated when user completes profile
              provider: 'apple',
              providerId: body.token,
              accessToken: body.token,
              refreshToken: '',
            });
          } else {
            // Link existing user to Apple account
            await this.authService.linkOAuthAccount(
              user.id,
              'apple',
              body.token,
              body.token,
              '',
            );
          }
        }
      } else {
        throw new Error('Unsupported OAuth provider');
      }

      if (!user) {
        throw new Error('Failed to create or find user');
      }

      const token = await this.authService.generateJwtToken(user);

      return {
        success: true,
        token,
        user,
      };
    } catch (error) {
      console.error('OAuth callback error:', error);
      return {
        success: false,
        message:
          'Failed to process OAuth callback: ' +
          (error.message || 'Unknown error'),
      };
    }
  }

  // Google OAuth endpoints
  @Get('google')
  @UseGuards(AuthGuard('google'))
  async googleAuth(@Req() req) {
    // Guard redirects to Google
  }

  @Get('google/callback')
  @UseGuards(AuthGuard('google'))
  async googleAuthRedirect(@Req() req, @Res() res) {
    const user = req.user;
    const token = await this.authService.generateJwtToken(user);

    // Redirect to frontend with token and include user role for proper redirection
    const frontendUrl = process.env.FRONTEND_URL || 'beautcia://';
    const redirectParam = user.role === 'business' ? '/business' : '/client';
    const redirectUrl = `${frontendUrl}/oauth/callback?token=${encodeURIComponent(token)}&provider=google&redirect=${redirectParam}&email=${encodeURIComponent(user.email)}`;

    return res.redirect(redirectUrl);
  }

  // Apple OAuth endpoints
  @Get('apple')
  @UseGuards(AuthGuard('apple'))
  async appleAuth(@Req() req) {
    // Guard redirects to Apple
  }

  @Get('apple/callback')
  @UseGuards(AuthGuard('apple'))
  async appleAuthRedirect(@Req() req, @Res() res) {
    const user = req.user;
    const token = await this.authService.generateJwtToken(user);

    // Redirect to frontend with token and include user role for proper redirection
    const frontendUrl = process.env.FRONTEND_URL || 'beautcia://';
    const redirectParam = user.role === 'business' ? '/business' : '/client';
    const redirectUrl = `${frontendUrl}/oauth/callback?token=${encodeURIComponent(token)}&provider=apple&redirect=${redirectParam}&email=${encodeURIComponent(user.email)}`;

    return res.redirect(redirectUrl);
  }
}
