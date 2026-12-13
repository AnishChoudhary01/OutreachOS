import { describe, expect, it, vi } from 'vitest';
vi.mock('../src/config/env.js', () => ({ env: { SMTP_ENCRYPTION_KEY: 'independent-unit-test-key-012345678901234567890', ETHEREAL_HOST: 'smtp.ethereal.email', ETHEREAL_PORT: 587, ETHEREAL_SECURE: false, ETHEREAL_USER: 'environment-user', ETHEREAL_PASSWORD: 'environment-test-password' } }));
import { smtpAccountSchema, encryptSmtpAccount, decryptSmtpAccount, resolveSenderSmtp } from '../src/services/smtpAccounts.js';
const account = { host: 'smtp.ethereal.email' as const, port: 587 as const, secure: false as const, username: 'test-account', password: 'test-only-password' };
describe('independent SMTP account security', () => {
  it('authenticated encryption round-trips without plaintext storage', () => {
    const encrypted = encryptSmtpAccount('owner', 'sender', account);
    expect(encrypted).not.toContain(account.password); expect(encrypted).not.toContain(account.username);
    expect(decryptSmtpAccount('owner', 'sender', encrypted)).toEqual(account);
    expect(encryptSmtpAccount('owner', 'sender', account)).not.toBe(encrypted);
  });
  it('binds ciphertext to both owner and sender and rejects tampering', () => {
    const encrypted = encryptSmtpAccount('owner', 'sender', account);
    expect(() => decryptSmtpAccount('other', 'sender', encrypted)).toThrow('SMTP_CREDENTIALS_UNAVAILABLE');
    expect(() => decryptSmtpAccount('owner', 'other', encrypted)).toThrow('SMTP_CREDENTIALS_UNAVAILABLE');
    const parts = encrypted.split('.'); parts[2] = Buffer.from('tampered').toString('base64url');
    expect(() => decryptSmtpAccount('owner', 'sender', parts.join('.'))).toThrow('SMTP_CREDENTIALS_UNAVAILABLE');
  });
  it.each([{ host: '127.0.0.1' }, { host: 'smtp.ethereal.email.attacker.com' }, { host: 'smtp.gmail.com' }, { port: 465, secure: true }, { password: '' }, { ownerId: 'injection' }])('rejects unapproved configuration %j', (change) => expect(() => smtpAccountSchema.parse({ ...account, ...change })).toThrow());
  it('selects independent credentials and retains explicit legacy compatibility', () => {
    const encryptedSmtpConfig = encryptSmtpAccount('owner', 'sender', account);
    expect(resolveSenderSmtp({ id: 'sender', ownerId: 'owner', smtpMode: 'account', encryptedSmtpConfig }).username).toBe('test-account');
    expect(resolveSenderSmtp({ id: 'sender', ownerId: 'owner', smtpMode: 'environment', encryptedSmtpConfig: null }).username).toBe('environment-user');
    expect(() => resolveSenderSmtp({ id: 'sender', ownerId: 'owner', smtpMode: 'account', encryptedSmtpConfig: null })).toThrow();
  });
});
