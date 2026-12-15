import { Router, raw } from 'express';
import { prisma } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { MAX_FILE_BYTES, attachmentFields, uploadAttachment } from '../services/attachments.js';

export const attachmentRouter = Router();
attachmentRouter.use(requireAuth);
attachmentRouter.post('/', raw({ type: 'application/octet-stream', limit: MAX_FILE_BYTES }), async (req, res, next) => {
  try {
    if (!Buffer.isBuffer(req.body)) return res.status(415).json({ error: 'Upload a binary file using application/octet-stream' });
    let name: string;
    try { name = decodeURIComponent(String(req.headers['x-filename'] || '')); } catch { return res.status(400).json({ error: 'Invalid attachment filename' }); }
    return res.status(201).json({ attachment: await uploadAttachment(req.user!.id, name, req.body) });
  } catch (e) { next(e); }
});
attachmentRouter.get('/:id/metadata', async (req, res, next) => {
  try {
    const attachment = await prisma.attachment.findFirst({ where: { id: req.params.id, ownerId: req.user!.id }, select: attachmentFields });
    return attachment ? res.json({ attachment }) : res.status(404).json({ error: 'Attachment not found' });
  } catch (e) { next(e); }
});
attachmentRouter.get('/:id', async (req, res, next) => {
  try {
    const item = await prisma.attachment.findFirst({ where: { id: req.params.id, ownerId: req.user!.id } });
    if (!item) return res.status(404).json({ error: 'Attachment not found' });
    res.set({ 'Content-Type': item.contentType, 'Content-Length': String(item.size), 'Content-Disposition': "attachment; filename*=UTF-8''" + encodeURIComponent(item.filename), 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store', 'Content-Security-Policy': "default-src 'none'; sandbox" });
    return res.send(Buffer.from(item.data));
  } catch (e) { next(e); }
});
attachmentRouter.delete('/:id', async (req, res, next) => {
  try {
    const row = await prisma.attachment.findFirst({ where: { id: req.params.id, ownerId: req.user!.id }, select: { ...attachmentFields, schedules: { take: 1 } } });
    if (!row) return res.status(404).json({ error: 'Attachment not found' });
    if (row.schedules.length) return res.status(409).json({ error: 'Scheduled attachments cannot be deleted' });
    await prisma.attachment.delete({ where: { id: row.id } });
    return res.status(204).end();
  } catch (e) {
    if ((e as { code?: string }).code === 'P2003') return res.status(409).json({ error: 'Scheduled attachments cannot be deleted' });
    next(e);
  }
});
