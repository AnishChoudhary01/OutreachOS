import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaClientKnownRequestError } from '@prisma/client/runtime/library';
import express from 'express';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

const db = vi.hoisted(() => ({ findMany: vi.fn(), create: vi.fn(), findFirst: vi.fn() }));
vi.mock('../src/db.js', () => ({ prisma: { sender: db } }));
import { createSender, listSenders, senderSchema } from '../src/services/senders.js';
import { senderRouter } from '../src/routes/senders.js';

const duplicate = () => new PrismaClientKnownRequestError('Unique constraint violation', { code: 'P2002', clientVersion: 'unit-test' });
beforeEach(() => { vi.resetAllMocks(); });

describe('sender validation and ownership', () => {
  it('normalizes names and addresses', () => {
    expect(senderSchema.parse({ name: ' Example ', email: ' A@EXAMPLE.COM ' })).toEqual({ name: 'Example', email: 'a@example.com' });
  });
  it.each([{ name: '', email: 'a@example.com' }, { name: 'A', email: 'invalid' }, { name: 'A\r\nB', email: 'a@example.com' }, { name: 'A'.repeat(101), email: 'a@example.com' }, { name: 'A', email: 'a@example.com', ownerId: 'victim' }])('rejects invalid or owner-injecting input', (input) => {
    expect(() => senderSchema.parse(input)).toThrow();
  });
  it('creates a logical sender owned by the authenticated user', async () => {
    db.create.mockResolvedValue({ id: 'sender', name: 'A', email: 'a@example.com' });
    expect(await createSender('owner', { name: 'A', email: 'A@example.com' })).toMatchObject({ created: true });
    expect(db.create).toHaveBeenCalledWith({ data: { name: 'A', email: 'a@example.com', ownerId: 'owner' }, select: { id: true, name: true, email: true } });
  });
  it('returns an existing active owned sender after a duplicate/race', async () => {
    db.create.mockRejectedValue(duplicate());
    db.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 'existing', name: 'A', email: 'a@example.com', ownerId: 'owner', active: true });
    expect(await createSender('owner', { name: 'A', email: 'a@example.com' })).toMatchObject({ created: false, sender: { id: 'existing' } });
    expect(db.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { email: { equals: 'a@example.com', mode: 'insensitive' } } }));
  });
  it('reuses a legacy mixed-case owned address without changing the record', async () => {
    db.findFirst.mockResolvedValue({ id: 'legacy', name: 'A', email: 'A@example.com', ownerId: 'owner', active: true });
    expect(await createSender('owner', { name: 'New name', email: 'a@example.com' })).toEqual({ sender: { id: 'legacy', name: 'A', email: 'A@example.com' }, created: false });
    expect(db.create).not.toHaveBeenCalled();
  });
  it.each([{ ownerId: 'victim', active: true }, { ownerId: 'owner', active: false }])('refuses unavailable historical addresses without disclosing their fields', async (record) => {
    db.findFirst.mockResolvedValue({ id: 'private-id', name: 'Private name', email: 'A@example.com', ...record });
    await expect(createSender('owner', { name: 'A', email: 'a@example.com' })).rejects.toMatchObject({ statusCode: 409 });
    expect(db.create).not.toHaveBeenCalled();
  });
  it.each(['other owner', 'inactive sender'])('does not expose or reactivate a duplicate belonging to %s', async () => {
    db.create.mockRejectedValue(duplicate());
    db.findFirst.mockResolvedValue(null);
    await expect(createSender('owner', { name: 'A', email: 'a@example.com' })).rejects.toMatchObject({ statusCode: 409 });
  });
  it('lists only active senders belonging to the current owner', async () => {
    db.findMany.mockResolvedValue([]);
    expect(await listSenders('owner')).toEqual([]);
    expect(db.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { ownerId: 'owner', active: true } }));
  });
});

describe('sender HTTP routes with an isolated database stub', () => {
  let server: Server;
  let origin: string;
  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    // Test-only identity injection; production always uses the real session middleware.
    app.use((req, _res, next) => { if (req.headers['x-test-user']) req.user = { id: String(req.headers['x-test-user']) } as never; next(); });
    app.use('/api/senders', senderRouter);
    app.use((error: { name?: string; statusCode?: number; message?: string }, _req: express.Request, res: express.Response, _next: express.NextFunction) => res.status(error.name === 'ZodError' ? 400 : error.statusCode || 500).json({ error: error.message }));
    server = createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(async () => { if (server) await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())); });
  it.each(['GET', 'POST'])('rejects unauthenticated %s without querying the database', async (method) => {
    expect((await fetch(`${origin}/api/senders`, { method })).status).toBe(401);
    expect(db.create).not.toHaveBeenCalled(); expect(db.findMany).not.toHaveBeenCalled();
  });
  it('creates and lists using the session owner', async () => {
    const sender = { id: 'sender', name: 'A', email: 'a@example.com' };
    db.create.mockResolvedValue(sender); db.findMany.mockResolvedValue([sender]);
    const response = await fetch(`${origin}/api/senders`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-test-user': 'owner' }, body: JSON.stringify({ name: 'A', email: 'a@example.com' }) });
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ sender, created: true });
    const list = await fetch(`${origin}/api/senders`, { headers: { 'x-test-user': 'owner' } });
    expect(await list.json()).toEqual({ senders: [sender] });
    expect(db.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { ownerId: 'owner', active: true } }));
  });
  it('rejects ownership injection and reports unavailable duplicates', async () => {
    const headers = { 'content-type': 'application/json', 'x-test-user': 'owner' };
    expect((await fetch(`${origin}/api/senders`, { method: 'POST', headers, body: JSON.stringify({ name: 'A', email: 'a@example.com', ownerId: 'victim' }) })).status).toBe(400);
    expect(db.create).not.toHaveBeenCalled();
    db.create.mockRejectedValue(duplicate()); db.findFirst.mockResolvedValue(null);
    expect((await fetch(`${origin}/api/senders`, { method: 'POST', headers, body: JSON.stringify({ name: 'A', email: 'a@example.com' }) })).status).toBe(409);
  });
});
