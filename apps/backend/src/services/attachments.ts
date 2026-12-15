import { createHash } from 'node:crypto';
import type { PrismaClient, Prisma } from '@prisma/client';
import { prisma } from '../db.js';
import { DeliveryFailure } from './deliveryErrors.js';

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_ATTACHMENTS = 5;
export const MAX_TOTAL_BYTES = 10 * 1024 * 1024;
export const UPLOAD_TTL_MS = 24 * 60 * 60 * 1000;
export const attachmentFields = { id: true, filename: true, contentType: true, size: true, createdAt: true } as const;
const bad = (message: string, statusCode = 400) => Object.assign(new Error(message), { statusCode });
export function inspectAttachment(filename: string, data: Buffer) {
  if (!filename || filename.length > 200 || /[\x00-\x1f\x7f/\\]/.test(filename) || filename === '.' || filename === '..') throw bad('Invalid attachment filename');
  if (!data.length || data.length > MAX_FILE_BYTES) throw bad('Attachments must be 1 byte to 5 MB', 413);
  const extension = filename.split('.').pop()?.toLowerCase();
  const types: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', pdf: 'application/pdf', txt: 'text/plain', csv: 'text/csv' };
  const contentType = types[extension || ''];
  if (!contentType) throw bad('Supported attachments: PNG, JPEG, GIF, PDF, TXT and CSV', 415);
  const hex = data.subarray(0, 8).toString('hex');
  const valid = contentType === 'image/png' ? hex === '89504e470d0a1a0a'
    : contentType === 'image/jpeg' ? hex.startsWith('ffd8ff')
    : contentType === 'image/gif' ? /^GIF8[79]a/.test(data.subarray(0, 6).toString('ascii'))
    : contentType === 'application/pdf' ? data.subarray(0, 5).toString('ascii') === '%PDF-'
    : (() => { try { new TextDecoder('utf-8', { fatal: true }).decode(data); return !data.includes(0); } catch { return false; } })();
  if (!valid) throw bad('File contents do not match a supported attachment type', 415);
  return { filename, contentType, size: data.length, sha256: createHash('sha256').update(data).digest('hex') };
}
export async function uploadAttachment(ownerId: string, filename: string, data: Buffer, db: PrismaClient = prisma) {
  const metadata = inspectAttachment(filename, data);
  return db.$transaction(async (tx) => {
    // Serialize per-owner quota checks so parallel uploads cannot exceed the orphan quota.
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${ownerId} FOR UPDATE`;
    await tx.attachment.deleteMany({ where: { ownerId, schedules: { none: {} }, createdAt: { lt: new Date(Date.now() - UPLOAD_TTL_MS) } } });
    const count = await tx.attachment.count({ where: { ownerId, schedules: { none: {} } } });
    if (count >= 50) throw bad('Unused upload count limit reached; remove uploads or wait for the 24-hour expiry', 413);
    const orphan = await tx.attachment.aggregate({ where: { ownerId, schedules: { none: {} } }, _sum: { size: true } });
    if ((orphan._sum.size || 0) + data.length > 25 * 1024 * 1024) throw bad('Unscheduled attachment storage limit reached; remove unused uploads', 413);
    return tx.attachment.create({ data: { ...metadata, ownerId, data: new Uint8Array(data) }, select: attachmentFields });
  });
}
export async function bindAttachments(tx: Prisma.TransactionClient, ownerId: string, scheduleId: string, ids: string[]) {
  if (!ids.length) return;
  const rows = await tx.attachment.findMany({ where: { id: { in: ids }, ownerId }, select: { id: true, size: true, createdAt: true, schedules: { take: 1, select: { scheduleId: true } } } });
  if (rows.length !== ids.length) throw bad('Attachment not found', 404);
  if (rows.some((r) => !r.schedules.length && r.createdAt.getTime() < Date.now() - UPLOAD_TTL_MS)) throw bad('Unscheduled attachment expired; upload it again');
  if (rows.reduce((sum, row) => sum + row.size, 0) > MAX_TOTAL_BYTES) throw bad('Combined attachment size must not exceed 10 MB', 413);
  await tx.scheduleAttachment.createMany({ data: ids.map((attachmentId) => ({ scheduleId, attachmentId })) });
}
export async function deliveryAttachments(scheduleId: string, ownerId: string, db: PrismaClient = prisma) {
  const links = await db.scheduleAttachment.findMany({ where: { scheduleId }, include: { attachment: true } });
  if (links.length > MAX_ATTACHMENTS || links.reduce((sum, row) => sum + row.attachment.size, 0) > MAX_TOTAL_BYTES) throw new DeliveryFailure('permanent', 'ATTACHMENT_UNAVAILABLE');
  return links.map(({ attachment: a }) => {
    const content = Buffer.from(a.data);
    if (a.ownerId !== ownerId || content.length !== a.size || createHash('sha256').update(content).digest('hex') !== a.sha256) throw new DeliveryFailure('permanent', 'ATTACHMENT_UNAVAILABLE');
    return { filename: a.filename, contentType: a.contentType, content };
  });
}
