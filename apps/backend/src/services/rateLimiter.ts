import { EventEmitter } from 'node:events';
import { Redis } from 'ioredis';
import { env } from '../config/env.js';
import { producerRedis } from '../queues/redis.js';

export const hourlyLimitEvents = new EventEmitter();
export type RateReason = 'allowed' | 'sender_hourly' | 'global_hourly' | 'campaign_hourly' | 'already_used' | 'redis_unavailable' | 'minimum_spacing' | 'sender_busy' | 'sender_review' | 'ordering';
export type RateDecision = { allowed: boolean; episodeId?: string; reason: RateReason; retryAt: number; now: number; quota: { global: number; sender: number; campaign: number }; limits: { global: number; sender: number; campaign: number } };
export type RateRequest = { senderId: string; campaignId: string; token: string; senderLimit: number; campaignLimit: number; globalLimit?: number };
export interface RateController {
  namespace: string;
  check(request: RateRequest): Promise<RateDecision>;
  reserve(request: RateRequest): Promise<RateDecision>;
  inspectAlert?(request: Pick<RateRequest, 'senderId' | 'campaignId' | 'token'>): Promise<RateDecision | null>;
  acknowledgeAlert?(request: Pick<RateRequest, 'senderId' | 'campaignId' | 'token'>): Promise<void>;
  finish(request: Pick<RateRequest, 'senderId' | 'campaignId' | 'token'>): Promise<void>;
}
const reserveScript = `
local t=redis.call('TIME'); local now=math.floor(tonumber(t[1])*1000+tonumber(t[2])/1000)
if ARGV[7]~='' then now=tonumber(ARGV[7]) end
local window=tonumber(ARGV[1]); local caps={tonumber(ARGV[2]),tonumber(ARGV[3]),tonumber(ARGV[4])}; local counts={}; local retry=now; local reason=0
for i=1,3 do
 local d=KEYS[(i-1)*2+1]; local p=KEYS[(i-1)*2+2]
 local capKey=KEYS[7+i]; local saved=tonumber(redis.call('GET',capKey)); if saved then caps[i]=math.min(caps[i],saved) end
 redis.call('SET',capKey,caps[i]); if redis.call('SCARD',p)==0 then redis.call('EXPIRE',capKey,math.ceil(window/1000)+60) end
 redis.call('ZREMRANGEBYSCORE',d,'-inf',now-window)
 counts[i]=redis.call('ZCARD',d)+redis.call('SCARD',p)
 if counts[i]>=caps[i] then
  if reason==0 then reason=i end
  local expiry=redis.call('ZRANGE',d,counts[i]-caps[i],counts[i]-caps[i],'WITHSCORES')
  local eligible=now+window; if #expiry>0 then eligible=tonumber(expiry[2])+window end
  retry=math.max(retry,eligible)
 end
end
local episode=redis.call('GET',KEYS[11]); if counts[2]<caps[2] then redis.call('DEL',KEYS[11]); episode=false end
if counts[2]>=caps[2] and not episode then episode=ARGV[5]; redis.call('SET',KEYS[11],episode) end
if episode and redis.call('SCARD',KEYS[4])==0 then redis.call('EXPIRE',KEYS[11],math.ceil(window/1000)+60) end
local state=redis.call('HGET',KEYS[7],'state')
if state=='pending' then return {1,0,now,counts[1],counts[2],counts[3],now,caps[1],caps[2],caps[3],episode or ''} end
if state=='done' then return {0,4,now+window,counts[1],counts[2],counts[3],now,caps[1],caps[2],caps[3],episode or ''} end
if reason~=0 then return {0,reason,retry,counts[1],counts[2],counts[3],now,caps[1],caps[2],caps[3],episode or ''} end
if ARGV[6]=='1' then
 for i=1,3 do redis.call('SADD',KEYS[(i-1)*2+2],ARGV[5]); redis.call('PERSIST',KEYS[7+i]); counts[i]=counts[i]+1 end
 if counts[2]>=caps[2] then
  if not episode then episode=ARGV[5]; redis.call('SET',KEYS[11],episode) end
  redis.call('HSET',KEYS[7],'alert',episode,'alertNow',now,'alertRetry',now+window,'alertCount',counts[2],'alertLimit',caps[2])
 end
 redis.call('HSET',KEYS[7],'state','pending','window',window)
end
return {1,0,now,counts[1],counts[2],counts[3],now,caps[1],caps[2],caps[3],episode or ''}`;
const finishScript = `
if redis.call('HGET',KEYS[7],'state')~='pending' then return 0 end
local t=redis.call('TIME'); local now=math.floor(tonumber(t[1])*1000+tonumber(t[2])/1000)
if ARGV[2]~='' then now=tonumber(ARGV[2]) end
local window=tonumber(redis.call('HGET',KEYS[7],'window')); local ttl=math.ceil(window/1000)+60
for i=1,3 do
 redis.call('SREM',KEYS[(i-1)*2+2],ARGV[1]); redis.call('ZADD',KEYS[(i-1)*2+1],now,ARGV[1]); redis.call('EXPIRE',KEYS[(i-1)*2+1],ttl)
 if redis.call('SCARD',KEYS[(i-1)*2+2])==0 then redis.call('EXPIRE',KEYS[7+i],ttl) end
end
redis.call('HSET',KEYS[7],'state','done'); if not redis.call('HGET',KEYS[7],'alert') then redis.call('EXPIRE',KEYS[7],ttl) end
if redis.call('SCARD',KEYS[4])==0 then redis.call('EXPIRE',KEYS[11],ttl) end
return 1`;
export function effectiveLimits(sender: { maxEmailsPerHour: number | null; minDelayMs: number }, campaign: { maxEmailsPerHour: number; delayBetweenEmailsMs: number }) {
  const senderLimit = Math.min(sender.maxEmailsPerHour ?? env.MAX_EMAILS_PER_HOUR_PER_SENDER, env.MAX_EMAILS_PER_HOUR_PER_SENDER);
  return { senderLimit, campaignLimit: Math.min(campaign.maxEmailsPerHour, senderLimit), globalLimit: env.MAX_EMAILS_PER_HOUR_GLOBAL, minDelayMs: Math.max(env.MIN_DELAY_BETWEEN_EMAILS_MS, sender.minDelayMs, campaign.delayBetweenEmailsMs) };
}
export function createRateLimiter({ redis = producerRedis, namespace = env.RATE_LIMIT_NAMESPACE, windowMs = 3600000, clock }: { redis?: Redis; namespace?: string; windowMs?: number; clock?: () => number } = {}): RateController {
  if (!Number.isInteger(windowMs) || windowMs < 1) throw new Error('Rate window must be a positive integer');
  const base = `{${namespace}}`;
  const keys = (r: Pick<RateRequest, 'senderId' | 'campaignId' | 'token'>) => [`${base}:global:done`, `${base}:global:pending`, `${base}:sender:${r.senderId}:done`, `${base}:sender:${r.senderId}:pending`, `${base}:campaign:${r.campaignId}:done`, `${base}:campaign:${r.campaignId}:pending`, `${base}:permit:${r.token}`, `${base}:global:ceiling`, `${base}:sender:${r.senderId}:ceiling`, `${base}:campaign:${r.campaignId}:ceiling`, `${base}:sender:${r.senderId}:episode`];
  const evaluate = async (r: RateRequest, reserve: boolean): Promise<RateDecision> => {
    const limits = { global: r.globalLimit ?? env.MAX_EMAILS_PER_HOUR_GLOBAL, sender: r.senderLimit, campaign: r.campaignLimit };
    if (Object.values(limits).some((limit) => !Number.isInteger(limit) || limit < 1)) throw new Error('Rate limits must be positive integers');
    try {
      const values = await redis.eval(reserveScript, 11, ...keys(r), windowMs, limits.global, limits.sender, limits.campaign, r.token, reserve ? '1' : '0', clock ? clock() : '') as (number | string)[];
      const reasons: RateReason[] = ['allowed', 'global_hourly', 'sender_hourly', 'campaign_hourly', 'already_used'];
      return { allowed: values[0] === 1, episodeId: String(values[10] || '') || undefined, reason: reasons[Number(values[1])], retryAt: Number(values[2]), now: Number(values[6]), quota: { global: Number(values[3]), sender: Number(values[4]), campaign: Number(values[5]) }, limits: { global: Number(values[7]), sender: Number(values[8]), campaign: Number(values[9]) } };
    } catch { return { allowed: false, reason: 'redis_unavailable', retryAt: Date.now() + 1000, now: Date.now(), quota: { global: 0, sender: 0, campaign: 0 }, limits }; }
  };
  return { namespace, inspectAlert: async (r) => {
    const data = await redis.hgetall(keys(r)[6]); if (!data.alert) return null;
    return { allowed: true, reason: 'sender_hourly', episodeId: data.alert, now: Number(data.alertNow), retryAt: Number(data.alertRetry), quota: { sender: Number(data.alertCount), global: 0, campaign: 0 }, limits: { sender: Number(data.alertLimit), global: 0, campaign: 0 } };
  }, acknowledgeAlert: async (r) => { await redis.eval("redis.call('HDEL',KEYS[1],'alert'); if redis.call('HGET',KEYS[1],'state')=='done' then redis.call('EXPIRE',KEYS[1],3660) end; return 1", 1, keys(r)[6]); }, check: (r) => evaluate(r, false), reserve: (r) => evaluate(r, true), finish: async (r) => { await redis.eval(finishScript, 11, ...keys(r), r.token, clock ? clock() : ''); } };
}
export const rateLimiter = createRateLimiter();
// Compatibility type for controlled delivery-reliability test transports; production uses the full controller.
export type LegacyReserve = (senderId: string, minDelayMs: number, hourlyLimit: number) => Promise<{ allowed: boolean; retryAt: number; reason?: RateReason }>;
