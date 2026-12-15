import { describe, expect, it } from 'vitest';
import { inspectAttachment, MAX_FILE_BYTES } from '../src/services/attachments.js';

describe('Attachment validation', () => {
  it('derives MIME type from bytes and a supported filename', () => {
    expect(inspectAttachment('notes.txt', Buffer.from('Safe attachment'))).toMatchObject({ filename: 'notes.txt', contentType: 'text/plain', size: 15 });
    expect(inspectAttachment('photo.png', Buffer.from('89504e470d0a1a0a', 'hex')).contentType).toBe('image/png');
    expect(inspectAttachment('report.pdf', Buffer.from('%PDF-1.7\n'))).toHaveProperty('sha256');
  });
  it('rejects unsafe paths, control characters and unsupported active formats', () => {
    for (const name of ['../secret.txt','a\\b.txt','evil\r\n.txt','vector.svg','page.html','app.exe']) expect(() => inspectAttachment(name, Buffer.from('x'))).toThrow();
  });
  it('rejects empty, oversized, mismatched and binary text contents', () => {
    for (const [name, data] of [['empty.txt',Buffer.alloc(0)],['large.txt',Buffer.alloc(MAX_FILE_BYTES+1)],['fake.png',Buffer.from('not an image')],['binary.txt',Buffer.from([0xff,0x00])]] as const) expect(() => inspectAttachment(name,data)).toThrow();
  });
});
