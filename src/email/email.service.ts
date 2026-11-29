import { Injectable } from '@nestjs/common';
import { Resend } from 'resend';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class EmailService {
  private resend: Resend;

  constructor(private readonly configService: ConfigService) {
    const resendApiKey = this.configService.get('RESEND_API_KEY');
    const emailFrom = this.configService.get('EMAIL_FROM');

    console.log('Resend configuration:', {
      apiKey: resendApiKey ? '***' + resendApiKey.slice(-4) : 'NOT_SET',
      from: emailFrom || 'NOT_SET',
    });

    if (resendApiKey) {
      this.resend = new Resend(resendApiKey);
      console.log('Resend email service initialized successfully');
    } else {
      console.warn(
        'RESEND_API_KEY not configured - email sending will be disabled',
      );
    }
  }

  async sendEmail(to: string, subject: string, html: string) {
    if (!this.resend) {
      console.warn('Resend not initialized - skipping email send');
      return { id: 'email_not_configured' };
    }

    const emailFrom =
      this.configService.get('EMAIL_FROM') || 'onboarding@resend.dev';

    try {
      const { data, error } = await this.resend.emails.send({
        from: emailFrom,
        to,
        subject,
        html,
      });

      if (error) {
        console.error('Failed to send email via Resend:', error);
        return { id: 'email_send_failed' };
      }

      console.log('Email sent successfully via Resend:', data.id);
      return { id: data.id };
    } catch (error) {
      console.error('Failed to send email via Resend:', error);
      return { id: 'email_send_failed' };
    }
  }

  async sendEmailWithAttachment(
    to: string,
    subject: string,
    html: string,
    attachments: Array<{
      filename: string;
      content: Buffer;
      contentType: string;
    }>,
  ) {
    if (!this.resend) {
      console.warn('Resend not initialized - skipping email send');
      return { id: 'email_not_configured' };
    }

    const emailFrom =
      this.configService.get('EMAIL_FROM') || 'onboarding@resend.dev';

    try {
      // Convert attachments to Resend format
      const resendAttachments = attachments.map((attachment) => ({
        filename: attachment.filename,
        content: attachment.content.toString('base64'),
      }));

      const { data, error } = await this.resend.emails.send({
        from: emailFrom,
        to,
        subject,
        html,
        attachments: resendAttachments,
      });

      if (error) {
        console.error(
          'Failed to send email with attachment via Resend:',
          error,
        );
        return { id: 'email_send_failed' };
      }

      console.log(
        'Email with attachment sent successfully via Resend:',
        data.id,
      );
      return { id: data.id };
    } catch (error) {
      console.error('Failed to send email with attachment via Resend:', error);
      return { id: 'email_send_failed' };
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
    const resetUrl = frontendUrl
      ? `${frontendUrl.replace(/\/$/, '')}/reset-password?token=${resetToken}`
      : null;

    const webLink = frontendUrl
      ? `${frontendUrl.replace(/\/$/, '')}/reset-password?token=${resetToken}`
      : null;

    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h1>Password Reset</h1>
        <p>Hello ${name},</p>
        <p>You have requested to reset your password. Use the link below to reset your password (link expires in 1 hour):</p>
        ${webLink ? `<p><strong>Web:</strong> <a href="${webLink}">${webLink}</a></p>` : '<p>Please use the Beautcia app to reset your password.</p>'}
        <p>If you did not request this, please ignore this email.</p>
        <br>
        <p>Best regards,<br>The Beautcia Team</p>
      </div>
    `;

    return this.sendEmail(to, 'Password Reset Request', html);
  }

  async sendPasswordResetOtp(to: string, name: string, otp: string) {
    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h1>Password Reset</h1>
        <p>Hello ${name},</p>
        <p>You have requested to reset your password. Please use the following verification code to reset your password:</p>
        <div style="background-color: #f5f5f5; padding: 15px; text-align: center; font-size: 24px; letter-spacing: 5px; font-weight: bold; margin: 20px 0;">
          ${otp}
        </div>
        <p>This code will expire in 10 minutes.</p>
        <p>If you did not request this, please ignore this email.</p>
        <br>
        <p>Best regards,<br>The Beautcia Team</p>
      </div>
    `;

    return this.sendEmail(to, 'Password Reset Verification Code', html);
  }

  async sendRescheduleNotification(
    to: string,
    name: string,
    bookingDetails: any,
  ) {
    const { serviceName, businessName, oldDate, newDate, reason } =
      bookingDetails;

    const reasonText = reason
      ? `
      <p><strong>Reason for rescheduling:</strong> ${reason}</p>
    `
      : '';

    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h1 style="color: #B28B53;">Appointment Rescheduled</h1>
        <p>Hello ${name},</p>
        <p>Your appointment has been rescheduled. Please review the updated details below:</p>
        
        <div style="background-color: #f9f9f9; padding: 20px; border-left: 4px solid #B28B53; margin: 20px 0;">
          <h2 style="margin-top: 0; color: #333;">Appointment Details</h2>
          <p><strong>Service:</strong> ${serviceName}</p>
          <p><strong>Business:</strong> ${businessName}</p>
          
          <div style="background-color: #fff3cd; padding: 10px; margin: 10px 0; border-radius: 4px;">
            <p style="margin: 5px 0;"><strong>Original Date & Time:</strong></p>
            <p style="margin: 5px 0; color: #856404;">${oldDate}</p>
          </div>
          
          <div style="background-color: #d4edda; padding: 10px; margin: 10px 0; border-radius: 4px;">
            <p style="margin: 5px 0;"><strong>New Date & Time:</strong></p>
            <p style="margin: 5px 0; color: #155724;">${newDate}</p>
          </div>
          
          ${reasonText}
        </div>
        
        <p>If you have any questions or concerns about this change, please contact us.</p>
        <br>
        <p>Best regards,<br>The Beautcia Team</p>
      </div>
    `;

    return this.sendEmail(
      to,
      'Appointment Rescheduled - Updated Details',
      html,
    );
  }
}
