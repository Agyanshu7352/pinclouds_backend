import nodemailer from 'nodemailer';
import { env } from '../config/env';

function htmlText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

interface EmailPayload {
  to: string;
  subject: string;
  html: string;
}

let transporter: any = null;

function getTransporter(): any {
  if (transporter) return transporter;

  if (env.EMAIL_PROVIDER === 'smtp') {
    if (!env.SMTP_HOST || !env.SMTP_USER || !env.SMTP_PASS) {
      console.warn('⚠️ SMTP credentials not fully provided in .env');
      return null;
    }

    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT || 587,
      secure: env.SMTP_PORT === 465,
      auth: {
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
      },
    });
    return transporter;
  }

  return null;
}

/**
 * Send an email. In development (`EMAIL_PROVIDER=console`), logs to stdout.
 * In production, replace with SMTP / Resend / SendGrid integration.
 * When `EMAIL_PROVIDER=smtp`, sends via configured SMTP server (e.g. Gmail).
 */
export async function sendEmail(payload: EmailPayload): Promise<void> {
  if (env.EMAIL_PROVIDER === 'console') {
    console.info('Development email prepared. Configure SMTP for delivery.');
    return;
  }

  // TODO: Implement SMTP / Resend / SendGrid transport when ready
  if (env.EMAIL_PROVIDER === 'smtp') {
    const transport = getTransporter();
    if (!transport) {
      throw new Error('SMTP transport could not be initialized. Check SMTP_HOST, SMTP_USER, SMTP_PASS in .env');
    }

    const fromAddress = env.EMAIL_FROM && !env.EMAIL_FROM.includes('pinclouds.com')
      ? env.EMAIL_FROM
      : env.SMTP_USER ? `"Pinclouds" <${env.SMTP_USER}>` : env.EMAIL_FROM;

    await transport.sendMail({
      from: fromAddress,
      to: payload.to,
      subject: payload.subject,
      html: payload.html,
    });
    console.log(`📧 Email sent successfully to ${payload.to} via SMTP`);
    return;
  }

  throw new Error(`Email provider "${env.EMAIL_PROVIDER}" not implemented yet`);
}

// ---------------------------------------------------------------------------
// Pre-built email templates
// ---------------------------------------------------------------------------

export async function sendVerificationEmail(
  to: string,
  token: string
): Promise<void> {
  const link = `${env.APP_URL}/verify-email?token=${token}`;
  await sendEmail({
    to,
    subject: 'Verify your Pinclouds account',
    html: `
      <h2>Welcome to Pinclouds!</h2>
      <p>Click the link below to verify your email address:</p>
      <p><a href="${link}">${link}</a></p>
      <p>This link expires in 24 hours.</p>
    `,
  });
}

export async function sendPasswordResetEmail(
  to: string,
  token: string
): Promise<void> {
  const link = `${env.APP_URL}/reset-password?token=${token}`;
  await sendEmail({
    to,
    subject: 'Reset your Pinclouds password',
    html: `
      <h2>Password Reset</h2>
      <p>Click the link below to reset your password:</p>
      <p><a href="${link}">${link}</a></p>
      <p>This link expires in 1 hour. If you didn't request this, ignore this email.</p>
    `,
  });
}

export async function sendInvitationEmail(
  to: string,
  token: string,
  organizationName: string,
  inviterName: string
): Promise<void> {
  const link = `${env.APP_URL}/invitations/${token}`;
  await sendEmail({
    to,
    subject: `You've been invited to join ${organizationName} on Pinclouds`,
    html: `
      <h2>Organization Invitation</h2>
      <p><strong>${htmlText(inviterName)}</strong> has invited you to join <strong>${htmlText(organizationName)}</strong> on Pinclouds.</p>
      <p>Click the link below to accept:</p>
      <p><a href="${link}">${link}</a></p>
      <p>This invitation expires in 7 days.</p>
    `,
  });
}
