import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({
  config: { ETHEREAL_HOST: 'smtp.ethereal.email', ETHEREAL_PORT: 587, ETHEREAL_SECURE: false, ETHEREAL_USER: 'unit-user', ETHEREAL_PASSWORD: 'unit-password' },
  createTransport: vi.fn(),
}));
vi.mock('../src/config/env.js', () => ({ env: mocks.config }));
vi.mock('nodemailer', () => ({ default: { createTransport: mocks.createTransport } }));
import { createMailer } from '../src/services/mailer.js';

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(mocks.config, { ETHEREAL_PORT: 587, ETHEREAL_SECURE: false, ETHEREAL_USER: 'unit-user', ETHEREAL_PASSWORD: 'unit-password' });
});
describe('SMTP transport configuration without network access', () => {
  it('requires STARTTLS with the default port 587 transport', () => {
    createMailer();
    expect(mocks.createTransport).toHaveBeenCalledWith(expect.objectContaining({ port: 587, secure: false, requireTLS: true }));
  });
  it('uses implicit TLS when configured for port 465', () => {
    Object.assign(mocks.config, { ETHEREAL_PORT: 465, ETHEREAL_SECURE: true });
    createMailer();
    expect(mocks.createTransport).toHaveBeenCalledWith(expect.objectContaining({ port: 465, secure: true, requireTLS: false }));
  });
  it('rejects missing SMTP credentials without creating a transport', () => {
    mocks.config.ETHEREAL_PASSWORD = '';
    expect(createMailer).toThrow('SMTP_NOT_CONFIGURED');
    expect(mocks.createTransport).not.toHaveBeenCalled();
  });
});
