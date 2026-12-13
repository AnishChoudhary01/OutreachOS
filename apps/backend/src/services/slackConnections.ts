import type { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { prisma } from '../db.js';
import { encryptSecret, decryptSecret, hashToken } from './crypto.js';
import { env } from '../config/env.js';
export const channelSchema = z.string().regex(/^[CG][A-Z0-9]{8,}$/);
export const publicSlackFields = { id: true, teamId: true, teamName: true, active: true, channelId: true, lastError: true, createdAt: true, updatedAt: true } as const;
function encryptionKey() {
  if (!env.TOKEN_ENCRYPTION_KEY || env.TOKEN_ENCRYPTION_KEY.length < 32 || /placeholder|replace-with/i.test(env.TOKEN_ENCRYPTION_KEY)) throw Object.assign(new Error('Slack token encryption is not configured'), { statusCode: 503 });
}
export function encryptSlackToken(token: string, owner: string, team: string) { encryptionKey(); return encryptSecret(JSON.stringify({ token, owner, team })); }
export function decryptSlackToken(value: string, owner: string, team: string) {
  encryptionKey(); const raw = decryptSecret(value);
  // Read-only compatibility for old encrypted bot tokens using the same explicit key.
  if (/^xox[bp]-/.test(raw)) return raw;
  const parsed = JSON.parse(raw);
  if (parsed.owner !== owner || parsed.team !== team || typeof parsed.token !== 'string') throw new Error('SLACK_TOKEN_UNAVAILABLE');
  return parsed.token as string;
}
export async function consumeSlackState(raw: string, cookie: string | undefined, owner: string, db: PrismaClient = prisma) {
  if (!raw || cookie !== raw) return false;
  const result = await db.oAuthState.deleteMany({ where: { stateHash: hashToken(raw), provider: 'slack', userId: owner, expiresAt: { gt: new Date() } } });
  return result.count === 1;
}
export async function saveSlackConnection(owner: string, data: { teamId: string; teamName?: string; token: string; botUserId?: string }, db: PrismaClient = prisma) {
  const encryptedAccessToken = encryptSlackToken(data.token, owner, data.teamId);
  return db.$transaction(async (tx) => {
    // Serialize OAuth replacements for one owner, including concurrent callbacks.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${owner}))`;
    await tx.slackConnection.updateMany({ where: { userId: owner, active: true }, data: { active: false, revision: { increment: 1 } } });
    return tx.slackConnection.upsert({ where: { userId_teamId: { userId: owner, teamId: data.teamId } },
      create: { userId: owner, teamId: data.teamId, teamName: data.teamName, botUserId: data.botUserId, encryptedAccessToken },
      update: { encryptedAccessToken, teamName: data.teamName, botUserId: data.botUserId, active: true, revision: { increment: 1 }, lastError: null }, select: publicSlackFields });
  });
}
export async function changeSlackConnection(owner: string, id: string, channelId: string | null, db: PrismaClient = prisma) {
  if (channelId !== null) channelSchema.parse(channelId);
  const result = await db.slackConnection.updateMany({ where: { id, userId: owner }, data: channelId === null ? { active: false, revision: { increment: 1 } } : { channelId, revision: { increment: 1 }, lastError: null } });
  if (!result.count) throw Object.assign(new Error('Slack connection not found'), { statusCode: 404 });
}
export async function exchangeSlackCode(code: string, provider: typeof fetch = fetch) {
  if (env.NODE_ENV === 'test' && provider === fetch) throw new Error('EXTERNAL_SLACK_DISABLED_IN_TESTS');
  const response = await provider('https://slack.com/api/oauth.v2.access', { method: 'POST', signal: AbortSignal.timeout(5000), headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: env.SLACK_CLIENT_ID!, client_secret: env.SLACK_CLIENT_SECRET!, code, redirect_uri: env.SLACK_REDIRECT_URI }) });
  const data = await response.json() as { ok?: boolean; access_token?: string; team?: { id: string; name?: string }; bot_user_id?: string; scope?: string };
  if (!response.ok || !data.ok || !data.access_token || !data.team?.id || !data.scope?.split(',').includes('chat:write')) throw Object.assign(new Error('Slack authorization failed'), { statusCode: 401 });
  return { teamId: data.team.id, teamName: data.team.name, token: data.access_token, botUserId: data.bot_user_id };
}
