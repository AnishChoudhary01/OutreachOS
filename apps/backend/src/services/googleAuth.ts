import { z } from 'zod';
import type { PrismaClient } from '@prisma/client';
import { prisma } from '../db.js';
import { env } from '../config/env.js';
import { hashToken } from './crypto.js';
export async function consumeGoogleState(raw: string, cookie: string | undefined, db: PrismaClient = prisma) {
  if (!raw || raw !== cookie) return false;
  return (await db.oAuthState.deleteMany({ where: { stateHash: hashToken(raw), provider: 'google', expiresAt: { gt: new Date() } } })).count === 1;
}
const profileSchema = z.object({ sub: z.string().min(1), email: z.email(), email_verified: z.literal(true), name: z.string().optional(), picture: z.url().optional() });
export async function authenticateGoogle(code: string, db: PrismaClient = prisma, provider: typeof fetch = fetch) {
  if (env.NODE_ENV === 'test' && provider === fetch) throw new Error('EXTERNAL_GOOGLE_DISABLED_IN_TESTS');
  const response = await provider('https://oauth2.googleapis.com/token', { method: 'POST', signal: AbortSignal.timeout(5000), headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ code, client_id: env.GOOGLE_CLIENT_ID!, client_secret: env.GOOGLE_CLIENT_SECRET!, redirect_uri: env.GOOGLE_REDIRECT_URI, grant_type: 'authorization_code' }) });
  const token = await response.json() as { access_token?: string };
  if (!response.ok || typeof token.access_token !== 'string' || !token.access_token) throw new Error('GOOGLE_AUTHENTICATION_FAILED');
  const profileResponse = await provider('https://openidconnect.googleapis.com/v1/userinfo', { signal: AbortSignal.timeout(5000), headers: { authorization: `Bearer ${token.access_token}` } });
  if (!profileResponse.ok) throw new Error('GOOGLE_PROFILE_UNAVAILABLE');
  const profile = profileSchema.parse(await profileResponse.json());
  return db.$transaction(async (tx) => {
    const email = profile.email.toLowerCase();
    const subjectOwner = await tx.user.findUnique({ where: { googleId: profile.sub } });
    const emailOwner = await tx.user.findUnique({ where: { email } });
    if ((subjectOwner && emailOwner && subjectOwner.id !== emailOwner.id) || (emailOwner?.googleId && emailOwner.googleId !== profile.sub)) throw new Error('GOOGLE_IDENTITY_CONFLICT');
    const existing = subjectOwner || emailOwner;
    if (existing) {
      const changed = await tx.user.updateMany({ where: { id: existing.id, OR: [{ googleId: null }, { googleId: profile.sub }] }, data: { email, googleId: profile.sub, name: profile.name || email, avatarUrl: profile.picture } });
      if (!changed.count) throw new Error('GOOGLE_IDENTITY_CONFLICT');
      return tx.user.findUniqueOrThrow({ where: { id: existing.id } });
    }
    return tx.user.create({ data: { googleId: profile.sub, email: profile.email.toLowerCase(), name: profile.name || profile.email, avatarUrl: profile.picture } });
  });
}
