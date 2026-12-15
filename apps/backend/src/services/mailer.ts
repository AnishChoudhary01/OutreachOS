import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { DeliveryFailure } from './deliveryErrors.js';
import { smtpAccountSchema, type SmtpAccount } from './smtpAccounts.js';
export type DeliveryResult = { messageId: string; previewUrl?: string };
export type EmailMessage = { from: string; to: string; subject: string; text: string; attachments?: { filename: string; contentType: string; content: Buffer }[] };
export function createMailer(account?: SmtpAccount) {
  let smtp: SmtpAccount;
  try { smtp = smtpAccountSchema.parse(account || { host: env.ETHEREAL_HOST, port: env.ETHEREAL_PORT, secure: env.ETHEREAL_SECURE, username: env.ETHEREAL_USER, password: env.ETHEREAL_PASSWORD }); }
  catch { throw new DeliveryFailure('permanent', 'SMTP_NOT_CONFIGURED'); }
  return nodemailer.createTransport({ host: smtp.host, port: smtp.port, secure: smtp.secure, requireTLS: true, connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 30000, auth: { user: smtp.username, pass: smtp.password } });
}
export async function sendEmail(input: EmailMessage, account?: SmtpAccount): Promise<DeliveryResult> {
  if (env.NODE_ENV === 'test') throw new DeliveryFailure('permanent', 'EXTERNAL_SMTP_DISABLED_IN_TESTS');
  const transport = createMailer(account);
  try { const info = await transport.sendMail({ ...input, disableFileAccess: true, disableUrlAccess: true }); return { messageId: info.messageId, previewUrl: nodemailer.getTestMessageUrl(info) || undefined }; }
  finally { transport.close(); }
}
