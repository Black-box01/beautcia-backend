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
      console.error('Register controller error:', error);
      // Return a consistent error response
      return {
        success: false,
        message: 'Registration failed. Please try again later.'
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
    return this.authService.resetPassword(dto.email, dto.token, dto.newPassword);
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
    
    // Redirect to frontend with token
    return res.redirect(
      `${process.env.FRONTEND_URL}/oauth/callback?token=${token}&provider=google`,
    );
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
    
    // Redirect to frontend with token
    return res.redirect(
      `${process.env.FRONTEND_URL}/oauth/callback?token=${token}&provider=apple`,
    );
  }
}