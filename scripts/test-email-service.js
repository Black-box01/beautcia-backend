// Test script to verify email service functionality
require('dotenv').config(); // Load environment variables from .env file
const nodemailer = require('nodemailer');

async function testEmailService() {
  try {
    // Get email configuration from environment variables
    const emailHost = process.env.EMAIL_HOST || 'smtp.gmail.com';
    const emailPort = parseInt(process.env.EMAIL_PORT || '465');
    const emailSecure = process.env.EMAIL_SECURE === 'true';
    const emailUser = process.env.EMAIL_USER || 'onyevid@gmail.com';
    const emailPass = process.env.EMAIL_PASS;
    const emailFrom = process.env.EMAIL_FROM || 'enquires@beautcia.com';
    
    console.log('Email configuration:', {
      host: emailHost,
      port: emailPort,
      secure: emailSecure,
      user: emailUser ? '***' : 'NOT_SET',
      pass: emailPass ? '***' : 'NOT_SET',
      from: emailFrom
    });
    
    // Check if required config is present
    if (!emailUser || !emailPass) {
      console.log('⚠️  Email configuration incomplete - email sending will be disabled');
      console.log('Please set EMAIL_USER and EMAIL_PASS environment variables');
      return;
    }
    
    // Create transporter
    const transporter = nodemailer.createTransport({
      host: emailHost,
      port: emailPort,
      secure: emailSecure,
      auth: {
        user: emailUser,
        pass: emailPass,
      },
      tls: {
        rejectUnauthorized: false
      }
    });
    
    // Verify the connection configuration
    console.log('Verifying email transporter...');
    await transporter.verify();
    console.log('✅ Email transporter is ready to send emails');
    
    // Test sending an email
    const testEmail = 'blackboxinfo01@gmail.com';
    console.log(`Testing email send to: ${testEmail}`);
    
    const mailOptions = {
      from: emailFrom,
      to: testEmail,
      subject: 'Beautcia Password Reset Test',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h1>Password Reset Test</h1>
          <p>This is a test email to verify that the email service is working correctly.</p>
          <p>If you received this email, it means the email service is functioning properly.</p>
          <br>
          <p>Best regards,<br>The Beautcia Team</p>
        </div>
      `,
    };
    
    console.log('Sending test email...');
    const info = await transporter.sendMail(mailOptions);
    console.log('✅ Email sent successfully:', info.messageId);
    
  } catch (error) {
    console.error('❌ Email test failed:', error.message);
    console.error('Error details:', error);
  }
}

testEmailService();