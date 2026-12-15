import { attachmentFields } from '../services/attachments.js';
import { Router } from 'express';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { prisma } from '../db.js';
import { scheduleEmails } from '../services/scheduling.js';
import { publicSenderFields } from '../services/senders.js';
import { requireAuth } from '../middleware/auth.js';

export const scheduleSchema = z.object({ attachmentIds: z.array(z.uuid()).max(5).optional(), senderId: z.string().min(1), recipients: z.array(z.email()).min(1).max(10000), subject: z.string().trim().min(1).max(998), body: z.string().min(1).max(100000), startTime: z.coerce.date(), delayBetweenEmailsMs: z.number().int().min(0).max(86400000), maxEmailsPerHour: z.number().int().positive().max(100000), idempotencyKey: z.string().trim().min(8).max(200) });
const pagination = z.object({ page: z.coerce.number().int().positive().default(1), limit: z.coerce.number().int().positive().max(100).default(25) });
export const emailRouter = Router();
emailRouter.use(requireAuth);
emailRouter.post('/schedule', async (req, res, next) => {
  try {
    const input = scheduleSchema.parse(req.body);
    const result = await scheduleEmails({ ...input, ownerId: req.user!.id });
    return res.status(result.created ? 202 : 200).json({ scheduleId: result.id, emailIds: result.emails.map((email) => email.id), scheduledTimes: result.emails.map((email) => email.scheduledTime), created: result.created, replayed: !result.created, idempotent: !result.created, queueStatus: result.queueStatus, message: result.queueStatus === 'review_required' ? 'Schedule saved; queue identity requires operator review. Do not create a duplicate request.' : result.queueStatus === 'pending' ? 'Schedule accepted and saved. Queue handoff is pending and will recover automatically; do not submit a new request.' : 'Schedule already accepted.' });
  } catch (error) { next(error); }
});
async function list(status: 'scheduled' | 'sent', req: any, res: any, next: any) { try { const p = pagination.parse(req.query); const where: Prisma.EmailWhereInput = { ownerId: req.user.id, status: { in: status === 'scheduled' ? ['scheduled', 'retry_wait', 'processing'] : ['sent', 'failed', 'uncertain'] } }; const [items, total] = await prisma.$transaction([prisma.email.findMany({ where, orderBy: { scheduledTime: 'asc' }, skip: (p.page - 1) * p.limit, take: p.limit, include: { sender: { select: publicSenderFields } } }), prisma.email.count({ where })]); return res.json({ items, page: p.page, limit: p.limit, total }); } catch (e) { next(e); } }
emailRouter.get('/scheduled', (req, res, next) => list('scheduled', req, res, next)); emailRouter.get('/sent', (req, res, next) => list('sent', req, res, next));
emailRouter.get('/:id', async (req, res, next) => { try { const item = await prisma.email.findFirst({ where: { id: req.params.id, ownerId: req.user!.id }, include: { sender: { select: publicSenderFields }, schedule: { include: { attachments: { select: { attachment: { select: attachmentFields } } } } } } }); if (!item) return res.status(404).json({ error: 'Email not found' }); return res.json({ ...item, attachments: item.schedule.attachments.map((link) => link.attachment) }); } catch (e) { next(e); } });
