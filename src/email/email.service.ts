import { Injectable } from '@nestjs/common';
import * as nodemailer from 'nodemailer';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class EmailService {
  private transporter: nodemailer.Transporter;

  constructor(private readonly configService: ConfigService) {
    this.transporter = nodemailer.createTransporter({
      host: this.configService.get('EMAIL_HOST'),
      port: this.configService.get('EMAIL_PORT'),
      secure: this.configService.get('EMAIL_SECURE') === 'true', // true for 465, false for other ports
      auth: {
        user: this.configService.get('EMAIL_USER'),
        pass: this.configService.get('EMAIL_PASS'),
      },
    });
  }

  async sendEmail(to: string, subject: string, html: string) {
    const mailOptions = {
      from: this.configService.get('EMAIL_FROM'),
      to,
      subject,
      html,
    };

    return this.transporter.sendMail(mailOptions);
  }

  async sendWelcomeEmail(to: string, name: string) {
    const html = `
      <h1>Welcome to Beautcia!</h1>
      <p>Hello ${name},</p>
      <p>Thank you for registering with Beautcia. We're excited to have you on board!</p>
      <p>Best regards,<br>The Beautcia Team</p>
    `;

    return this.sendEmail(to, 'Welcome to Beautcia!', html);
  }

  async sendBookingConfirmation(to: string, name: string, bookingDetails: any) {
    const html = `
      <h1>Booking Confirmation</h1>
      <p>Hello ${name},</p>
      <p>Your booking has been confirmed with the following details:</p>
      <ul>
        <li>Service: ${bookingDetails.serviceName}</li>
        <li>Date: ${bookingDetails.date}</li>
        <li>Time: ${bookingDetails.time}</li>
      </ul>
      <p>We look forward to seeing you!</p>
      <p>Best regards,<br>The Beautcia Team</p>
    `;

    return this.sendEmail(to, 'Booking Confirmation', html);
  }

  async sendPasswordReset(to: string, name: string, resetToken: string) {
    const resetUrl = `${this.configService.get('FRONTEND_URL')}/reset-password?token=${resetToken}`;
    
    const html = `
      <h1>Password Reset</h1>
      <p>Hello ${name},</p>
      <p>You have requested to reset your password. Click the link below to reset your password:</p>
      <p><a href="${resetUrl}">Reset Password</a></p>
      <p>This link will expire in 1 hour.</p>
      <p>If you did not request this, please ignore this email.</p>
      <p>Best regards,<br>The Beautcia Team</p>
    `;

    return this.sendEmail(to, 'Password Reset Request', html);
  }
}