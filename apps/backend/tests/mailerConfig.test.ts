import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({
  config: { NODE_ENV: 'test', ETHEREAL_HOST: 'smtp.ethereal.email', ETHEREAL_PORT: 587, ETHEREAL_SECURE: false, ETHEREAL_USER: 'unit-user', ETHEREAL_PASSWORD: 'unit-password' },
  createTransport: vi.fn(),
}));
vi.mock('../src/config/env.js', () => ({ env: mocks.config }));
vi.mock('nodemailer', () => ({ default: { createTransport: mocks.createTransport } }));
import { createMailer, sendEmail } from '../src/services/mailer.js';

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(mocks.config, { ETHEREAL_PORT: 587, ETHEREAL_SECURE: false, ETHEREAL_USER: 'unit-user', ETHEREAL_PASSWORD: 'unit-password' });
});
describe('SMTP transport configuration without network access', () => {
  it('blocks the external SMTP entry point in automated test mode', async () => {
    await expect(sendEmail({ from: 'a@example.com', to: 'b@example.com', subject: 'Test', text: 'Test' })).rejects.toThrow('EXTERNAL_SMTP_DISABLED_IN_TESTS');
    expect(mocks.createTransport).not.toHaveBeenCalled();
  });
  it('requires STARTTLS with the default port 587 transport', () => {
    createMailer();
    expect(mocks.createTransport).toHaveBeenCalledWith(expect.objectContaining({ port: 587, secure: false, requireTLS: true }));
  });
  it('rejects endpoints outside the approved Ethereal STARTTLS configuration', () => {
    Object.assign(mocks.config, { ETHEREAL_PORT: 465, ETHEREAL_SECURE: true });
    expect(createMailer).toThrow('SMTP_NOT_CONFIGURED');
    expect(mocks.createTransport).not.toHaveBeenCalled();
  });
  it('selects credentials from each independent account rather than the environment', () => {
    createMailer({ host: 'smtp.ethereal.email', port: 587, secure: false, username: 'account-a', password: 'test-a' });
    createMailer({ host: 'smtp.ethereal.email', port: 587, secure: false, username: 'account-b', password: 'test-b' });
    expect(mocks.createTransport.mock.calls[0][0].auth).toEqual({ user: 'account-a', pass: 'test-a' });
    expect(mocks.createTransport.mock.calls[1][0].auth).toEqual({ user: 'account-b', pass: 'test-b' });
  });
  it('rejects missing SMTP credentials without creating a transport', () => {
    mocks.config.ETHEREAL_PASSWORD = '';
    expect(createMailer).toThrow('SMTP_NOT_CONFIGURED');
    expect(mocks.createTransport).not.toHaveBeenCalled();
  });
});
