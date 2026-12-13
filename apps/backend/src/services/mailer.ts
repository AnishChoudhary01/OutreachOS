import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { DeliveryFailure } from './deliveryErrors.js';
export type DeliveryResult = { messageId: string; previewUrl?: string };
export type EmailMessage = { from: string; to: string; subject: string; text: string };
export function createMailer() {
  if (!env.ETHEREAL_USER || !env.ETHEREAL_PASSWORD) throw new DeliveryFailure('permanent', 'SMTP_NOT_CONFIGURED');
  return nodemailer.createTransport({ host: env.ETHEREAL_HOST, port: env.ETHEREAL_PORT, secure: env.ETHEREAL_SECURE, requireTLS: !env.ETHEREAL_SECURE, connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 30000, auth: { user: env.ETHEREAL_USER, pass: env.ETHEREAL_PASSWORD } });
}
export async function sendEmail(input: EmailMessage): Promise<DeliveryResult> {
  const transport = createMailer();
  try {
    const info = await transport.sendMail(input);
    return { messageId: info.messageId, previewUrl: nodemailer.getTestMessageUrl(info) || undefined };
  } finally { transport.close(); }
}
