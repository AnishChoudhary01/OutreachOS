import { Router } from 'express';
import { randomBytes } from 'node:crypto';
import { prisma } from '../db.js';
import { env } from '../config/env.js';
import { hashToken } from '../services/crypto.js';
import { consumeSlackState, exchangeSlackCode, saveSlackConnection, changeSlackConnection, publicSlackFields } from '../services/slackConnections.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router(); const cookie = (token: string, maxAge: number) => `outreachos_session=${token}; Max-Age=${maxAge}; Path=/; HttpOnly; SameSite=${env.COOKIE_SECURE ? 'None' : 'Lax'}${env.COOKIE_SECURE ? '; Secure' : ''}`; const oauthCookie = (token: string) => `outreachos_oauth_state=${token}; Max-Age=${token ? 600 : 0}; Path=/api/auth; HttpOnly; SameSite=${env.COOKIE_SECURE ? 'None' : 'Lax'}${env.COOKIE_SECURE ? '; Secure' : ''}`;
const requestCookie = (req: { headers: { cookie?: string } }, name: string) => req.headers.cookie?.split(';').map((x) => x.trim()).find((x) => x.startsWith(`${name}=`))?.split('=')[1];
function configuredGoogle() { if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) throw Object.assign(new Error('Google OAuth is not configured'), { statusCode: 503 }); }
function configuredSlack() { if (!env.SLACK_CLIENT_ID || !env.SLACK_CLIENT_SECRET || !env.TOKEN_ENCRYPTION_KEY) throw Object.assign(new Error('Slack OAuth or token encryption is not configured'), { statusCode: 503 }); }
async function createOAuthState(provider: 'google' | 'slack', userId?: string) { const raw = randomBytes(32).toString('base64url'); await prisma.oAuthState.create({ data: { stateHash: hashToken(raw), provider, userId, expiresAt: new Date(Date.now() + 10 * 60_000) } }); return raw; }
router.get('/google', async (_req, res, next) => { try { configuredGoogle(); const state = await createOAuthState('google'); const params = new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID!, redirect_uri: env.GOOGLE_REDIRECT_URI, response_type: 'code', scope: 'openid email profile', state, access_type: 'offline', prompt: 'select_account' }); res.setHeader('Set-Cookie', oauthCookie(state)); return res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`); } catch (e) { next(e); } });
router.get('/google/callback', async (req, res, next) => { try { configuredGoogle(); const code = String(req.query.code || ''); const state = String(req.query.state || ''); const record = await prisma.oAuthState.findFirst({ where: { stateHash: hashToken(state), provider: 'google', expiresAt: { gt: new Date() } } }); if (!code || !record || requestCookie(req, 'outreachos_oauth_state') !== state) return res.status(400).json({ error: 'Invalid or expired OAuth state' }); await prisma.oAuthState.delete({ where: { id: record.id } }); const tokenResponse = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ code, client_id: env.GOOGLE_CLIENT_ID!, client_secret: env.GOOGLE_CLIENT_SECRET!, redirect_uri: env.GOOGLE_REDIRECT_URI, grant_type: 'authorization_code' }) }); if (!tokenResponse.ok) return res.status(401).json({ error: 'Google authentication failed' }); const token = await tokenResponse.json() as { access_token?: string }; if (!token.access_token) return res.status(401).json({ error: 'Google authentication failed' }); const profileResponse = await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { authorization: `Bearer ${token.access_token}` } }); if (!profileResponse.ok) return res.status(401).json({ error: 'Google profile lookup failed' }); const profile = await profileResponse.json() as { sub: string; email: string; name?: string; picture?: string }; const user = await prisma.user.upsert({ where: { email: profile.email.toLowerCase() }, update: { googleId: profile.sub, name: profile.name || profile.email, avatarUrl: profile.picture }, create: { googleId: profile.sub, email: profile.email.toLowerCase(), name: profile.name || profile.email, avatarUrl: profile.picture } }); const raw = randomBytes(32).toString('base64url'); await prisma.session.create({ data: { tokenHash: hashToken(raw), userId: user.id, expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60_000) } }); res.setHeader('Set-Cookie', [cookie(raw, 7 * 24 * 60 * 60), oauthCookie('')]); return res.redirect(env.FRONTEND_ORIGIN); } catch (e) { next(e); } });
router.get('/me', requireAuth, (req, res) => res.json({ user: req.user }));
router.post('/logout', async (req, res, next) => { try { if (req.sessionId) await prisma.session.delete({ where: { id: req.sessionId } }); res.setHeader('Set-Cookie', cookie('', 0)); return res.status(204).send(); } catch (e) { next(e); } });
router.get('/slack', requireAuth, async (req, res, next) => { try { configuredSlack(); const state = await createOAuthState('slack', req.user!.id); const params = new URLSearchParams({ client_id: env.SLACK_CLIENT_ID!, redirect_uri: env.SLACK_REDIRECT_URI, scope: 'chat:write', state }); res.setHeader('Set-Cookie', oauthCookie(state)); return res.redirect(`https://slack.com/oauth/v2/authorize?${params}`); } catch (e) { next(e); } });
router.get('/slack/callback', requireAuth, async (req, res, next) => {
  try {
    configuredSlack(); const state = String(req.query.state || ''); const code = String(req.query.code || '');
    const valid = await consumeSlackState(state, requestCookie(req, 'outreachos_oauth_state'), req.user!.id);
    res.setHeader('Set-Cookie', oauthCookie(''));
    if (!valid) return res.status(400).json({ error: 'Invalid or expired OAuth state' });
    if (!code || req.query.error) return res.redirect(`${env.FRONTEND_ORIGIN}/dashboard?slack=denied`);
    await saveSlackConnection(req.user!.id, await exchangeSlackCode(code));
    return res.redirect(`${env.FRONTEND_ORIGIN}/dashboard?slack=connected`);
  } catch { return res.redirect(`${env.FRONTEND_ORIGIN}/dashboard?slack=failed`); }
});
router.get('/slack/connection', requireAuth, async (req, res, next) => { try {
  const connections = await prisma.slackConnection.findMany({ where: { userId: req.user!.id }, select: publicSlackFields, orderBy: { updatedAt: 'desc' } });
  return res.json({ connections });
} catch (e) { next(e); } });
router.patch('/slack/:id/channel', requireAuth, async (req, res, next) => { try {
  await changeSlackConnection(req.user!.id, String(req.params.id), req.body.channelId);
  return res.status(204).send();
} catch (e) { next(e); } });
router.delete('/slack/:id', requireAuth, async (req, res, next) => { try {
  await changeSlackConnection(req.user!.id, String(req.params.id), null);
  return res.status(204).send();
} catch (e) { next(e); } });
export { router as authRouter };
