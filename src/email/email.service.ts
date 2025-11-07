import { Injectable } from '@nestjs/common';
import * as nodemailer from 'nodemailer';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class EmailService {
  private transporter: nodemailer.Transporter;

  constructor(private readonly configService: ConfigService) {
    this.transporter = nodemailer.createTransport({
      host: this.configService.get('EMAIL_HOST'),
      port: parseInt(this.configService.get('EMAIL_PORT') || '465'),
      secure: this.configService.get('EMAIL_SECURE') === 'true', // true for 465, false for other ports
      auth: {
        user: this.configService.get('EMAIL_USER'),
        pass: this.configService.get('EMAIL_PASS'),
      },
      tls: {
        rejectUnauthorized: false
      }
    });
    
    // Verify the connection configuration
    this.transporter.verify((error, success) => {
      if (error) {
        console.error('Email transporter verification failed:', error);
      } else {
        console.log('Email transporter is ready to send emails');
      }
    });
  }

  async sendEmail(to: string, subject: string, html: string) {
    const mailOptions = {
      from: this.configService.get('EMAIL_FROM'),
      to,
      subject,
      html,
    };

    try {
      const info = await this.transporter.sendMail(mailOptions);
      console.log('Email sent successfully:', info.messageId);
      return info;
    } catch (error) {
      console.error('Failed to send email:', error);
      throw new Error(`Failed to send email: ${error.message}`);
    }
  }

  async sendWelcomeEmail(to: string, name: string) {
    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h1>Welcome to Beautcia!</h1>
        <p>Hello ${name},</p>
        <p>Thank you for registering with Beautcia. We're excited to have you on board!</p>
        <br>
        <p>Best regards,<br>The Beautcia Team</p>
      </div>
    `;

    return this.sendEmail(to, 'Welcome to Beautcia!', html);
  }

  async sendBookingConfirmation(to: string, name: string, bookingDetails: any) {
    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h1>Booking Confirmation</h1>
        <p>Hello ${name},</p>
        <p>Your booking has been confirmed with the following details:</p>
        <ul>
          <li><strong>Service:</strong> ${bookingDetails.serviceName}</li>
          <li><strong>Date:</strong> ${bookingDetails.date}</li>
          <li><strong>Time:</strong> ${bookingDetails.time}</li>
        </ul>
        <p>We look forward to seeing you!</p>
        <br>
        <p>Best regards,<br>The Beautcia Team</p>
      </div>
    `;

    return this.sendEmail(to, 'Booking Confirmation', html);
  }

  async sendPasswordReset(to: string, name: string, resetToken: string) {
    const frontendUrl = this.configService.get('FRONTEND_URL');
    // If FRONTEND_URL is set (web), use it. Otherwise fallback to deep link scheme for mobile apps.
    const resetUrl = frontendUrl
      ? `${frontendUrl.replace(/\/$/, '')}/reset-password?token=${resetToken}`
      : `beautcia://reset-password?token=${resetToken}`;
    
    const webLink = frontendUrl ? `${frontendUrl.replace(/\/$/, '')}/reset-password?token=${resetToken}` : null;
    const deepLink = `beautcia://reset-password?token=${resetToken}`;

    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h1>Password Reset</h1>
        <p>Hello ${name},</p>
        <p>You have requested to reset your password. Use one of the links below to reset your password (link expires in 1 hour):</p>
        ${webLink ? `<p><strong>Web:</strong> <a href="${webLink}">${webLink}</a></p>` : ''}
        <p><strong>Mobile (opens app):</strong> <a href="${deepLink}">${deepLink}</a></p>
        <p>If you did not request this, please ignore this email.</p>
        <br>
        <p>Best regards,<br>The Beautcia Team</p>
      </div>
    `;

    return this.sendEmail(to, 'Password Reset Request', html);
  }
}