import { describe, expect, it, vi } from 'vitest';
vi.mock('../src/config/env.js', () => ({ env: { NODE_ENV: 'test', TOKEN_ENCRYPTION_KEY: 'independent-test-token-key-1234567890abcdef', SESSION_SECRET: 'test-session-secret-1234567890abcdef', ELASTICSEARCH_URL: 'http://127.0.0.1:1', ELASTICSEARCH_INDEX: 'outreachos-integration-unit', REDIS_HOST: '127.0.0.1', REDIS_PORT: 1, RATE_LIMIT_NAMESPACE: 'outreachos-integration-unit', MAX_EMAILS_PER_HOUR_GLOBAL: 100 } }));
import { assertTestIndex, emailDocument } from '../src/services/search.js';
import { encryptSlackToken, decryptSlackToken, channelSchema, consumeSlackState, exchangeSlackCode } from '../src/services/slackConnections.js';
import { limitMessage, persistHourlyNotification } from '../src/services/slack.js';
import { startBackgroundLoop } from '../src/services/backgroundLoop.js';
describe('Slack/search integration isolated policy and security', () => {
  it.each(['outreachos-emails', 'outreachos-emails-v2', '*', 'outreachos-integration-*'])('rejects unsafe index %s', (index) => expect(() => assertTestIndex(index)).toThrow());
  it('allows an exact guarded namespace', () => expect(() => assertTestIndex('outreachos-integration-unit-123')).not.toThrow());
  it('uses randomized authenticated ciphertext bound to Slack owner and workspace', () => {
    const a = encryptSlackToken('fake-secret', 'owner', 'team'); const b = encryptSlackToken('fake-secret', 'owner', 'team');
    expect(a).not.toBe(b); expect(a).not.toContain('fake-secret'); expect(decryptSlackToken(a, 'owner', 'team')).toBe('fake-secret');
    expect(() => decryptSlackToken(a, 'other', 'team')).toThrow(); expect(() => decryptSlackToken(a, 'owner', 'other')).toThrow();
    const parts = a.split('.'); parts[1] = Buffer.alloc(16).toString('base64url'); expect(() => decryptSlackToken(parts.join('.'), 'owner', 'team')).toThrow();
  });
  it('restricts channel configuration to Slack channel IDs', () => { expect(channelSchema.safeParse('C0123456789').success).toBe(true); expect(channelSchema.safeParse('G0123456789').success).toBe(true); expect(channelSchema.safeParse('https://host').success).toBe(false); expect(channelSchema.safeParse('@everyone').success).toBe(false); });
  it('does not consume state without a matching browser cookie', async () => { const db = { oAuthState: { deleteMany: vi.fn() } }; expect(await consumeSlackState('state', 'other', 'owner', db as any)).toBe(false); expect(db.oAuthState.deleteMany).not.toHaveBeenCalled(); });
  it('blocks default external Slack exchange in automated tests', async () => { await expect(exchangeSlackCode('code')).rejects.toThrow('EXTERNAL_SLACK_DISABLED_IN_TESTS'); });
  it('rejects OAuth responses missing required chat scope', async () => { const provider = async () => new Response(JSON.stringify({ ok: true, access_token: 'test-only', team: { id: 'T123' }, scope: 'users:read' })); await expect(exchangeSlackCode('code', provider)).rejects.toThrow('Slack authorization failed'); });
  it('formats conservative escaped limit messages without message contents', () => { const text = limitMessage({ senderName: '<!channel>', senderEmail: 'test@example.com', used: 2, limit: 2, at: 'now', retryAt: 'later' }); expect(text).toContain('&lt;!channel&gt;'); expect(text).toContain('estimate'); expect(text).toContain('deferred, not dropped'); });
  it('ignores spacing events even with incidental full quota metadata', async () => { const db = { sender: { findFirst: vi.fn() } }; await persistHourlyNotification({ ownerId: 'o', senderId: 's', campaignId: 'c', decision: { allowed: false, reason: 'minimum_spacing', episodeId: 'e', now: 1, retryAt: 2, quota: { sender: 2, global: 2, campaign: 2 }, limits: { sender: 2, global: 100, campaign: 100 } } }, db as any); expect(db.sender.findFirst).not.toHaveBeenCalled(); });
  it('projects only searchable data with effective execution time', () => { const scheduledTime = new Date(1000); const nextAttemptAt = new Date(2000); const document = emailDocument({ id: 'id', ownerId: 'o', senderId: 's', recipientEmail: 'r', subject: 'subject', body: 'body', status: 'retry_wait', scheduledTime, nextAttemptAt, sentTime: null, claimToken: 'private', sender: { name: 'Sender', email: 's@example.com', encryptedSmtpConfig: 'private' } } as any); expect(document.effectiveExecutionTime).toEqual(nextAttemptAt); expect(JSON.stringify(document)).not.toContain('private'); });
  it('does not overlap background batches and drains a requested shutdown', async () => {
    let release!: () => void; const gate = new Promise<void>((r) => { release = r; }); const batch = vi.fn(() => gate); const loop = startBackgroundLoop(batch, 5);
    await new Promise((r) => setTimeout(r, 20)); expect(batch).toHaveBeenCalledTimes(1); const closed = loop.close(); release(); await closed; await new Promise((r) => setTimeout(r, 15)); expect(batch).toHaveBeenCalledTimes(1);
  });
});
