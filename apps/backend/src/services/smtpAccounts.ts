import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import type { Sender } from '@prisma/client';
import { env } from '../config/env.js';
import { DeliveryFailure } from './deliveryErrors.js';

export const smtpAccountSchema = z.object({ host: z.literal('smtp.ethereal.email').default('smtp.ethereal.email'), port: z.literal(587).default(587), secure: z.literal(false).default(false), username: z.string().trim().min(1).max(254), password: z.string().min(1).max(1024) }).strict();
export type SmtpAccount = z.infer<typeof smtpAccountSchema>;
function encryptionKey() {
  if (!env.SMTP_ENCRYPTION_KEY || env.SMTP_ENCRYPTION_KEY.length < 32 || /replace-with|placeholder/i.test(env.SMTP_ENCRYPTION_KEY)) throw Object.assign(new Error('SMTP credential encryption is not configured with a strong key'), { statusCode: 503 });
  return createHash('sha256').update(env.SMTP_ENCRYPTION_KEY).digest();
}
export function encryptSmtpAccount(ownerId: string, senderId: string, input: unknown) {
  const account = smtpAccountSchema.parse(input); const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  cipher.setAAD(Buffer.from(`outreachos:smtp:v1:${ownerId}:${senderId}`));
  const data = Buffer.concat([cipher.update(JSON.stringify(account), 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((part) => part.toString('base64url')).join('.');
}
export function decryptSmtpAccount(ownerId: string, senderId: string, encrypted: string): SmtpAccount {
  try {
    const [iv, tag, data] = encrypted.split('.').map((part) => Buffer.from(part, 'base64url'));
    const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), iv); decipher.setAAD(Buffer.from(`outreachos:smtp:v1:${ownerId}:${senderId}`)); decipher.setAuthTag(tag);
    return smtpAccountSchema.parse(JSON.parse(Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8')));
  } catch { throw new DeliveryFailure('permanent', 'SMTP_CREDENTIALS_UNAVAILABLE'); }
}
export function resolveSenderSmtp(sender: Pick<Sender, 'id' | 'ownerId' | 'smtpMode' | 'encryptedSmtpConfig'>): SmtpAccount {
  if (sender.smtpMode === 'account') {
    if (!sender.encryptedSmtpConfig) throw new DeliveryFailure('permanent', 'SMTP_CREDENTIALS_MISSING');
    return decryptSmtpAccount(sender.ownerId, sender.id, sender.encryptedSmtpConfig);
  }
  if (sender.smtpMode !== 'environment') throw new DeliveryFailure('permanent', 'SMTP_MODE_UNAVAILABLE');
  try { return smtpAccountSchema.parse({ host: env.ETHEREAL_HOST, port: env.ETHEREAL_PORT, secure: env.ETHEREAL_SECURE, username: env.ETHEREAL_USER, password: env.ETHEREAL_PASSWORD }); }
  catch { throw new DeliveryFailure('permanent', 'SMTP_NOT_CONFIGURED'); }
}
