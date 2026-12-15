import axios from 'axios';
export const isCancelled = axios.isCancel;
import type { Email, Page, Sender, SlackConnection, User, Attachment } from '../types';
export const apiBase = (import.meta.env.VITE_API_URL as string | undefined || 'http://localhost:4000').replace(/\/$/, '');
export const api = axios.create({ baseURL: `${apiBase}/api`, withCredentials: true, timeout: 15000 });
api.interceptors.response.use((response) => response, (error) => { if (error?.response?.status === 401 && !error.config?.url?.includes('/auth/me')) window.dispatchEvent(new Event('outreachos:unauthorized')); return Promise.reject(error); });
export async function getMe(signal?: AbortSignal) { return (await api.get<{ user: User }>('/auth/me', { signal })).data.user; }
export async function logout() { await api.post('/auth/logout'); }
export async function listEmails(status: 'scheduled' | 'sent', page = 1, limit = 20, signal?: AbortSignal) { return (await api.get<Page<Email>>(`/emails/${status}`, { params: { page, limit }, signal })).data; }
export async function searchEmails(q: string, status?: string, page = 1, limit = 20, signal?: AbortSignal) { return (await api.get<Page<Email>>('/search/emails', { params: { q, status: status || undefined, page, limit }, signal })).data; }
export async function listSenders(signal?: AbortSignal) { return (await api.get<{ senders: Sender[] }>('/senders', { signal })).data.senders; }
export async function createSender(input: { name: string; email: string }) { return (await api.post<{ sender: Sender; created: boolean }>('/senders', input)).data.sender; }
export async function scheduleEmail(payload: { attachmentIds?: string[]; senderId: string; recipients: string[]; subject: string; body: string; startTime: string; delayBetweenEmailsMs: number; maxEmailsPerHour: number; idempotencyKey: string }) { return (await api.post('/emails/schedule', payload)).data as { scheduleId: string; emailIds: string[]; scheduledTimes: string[]; created: boolean; replayed: boolean; queueStatus: 'pending' | 'queued' | 'review_required'; message: string }; }
export async function slackConnections(signal?: AbortSignal) { return (await api.get<{ connections: SlackConnection[] }>('/auth/slack/connection', { signal })).data.connections; }
export async function disconnectSlack(id: string) { await api.delete(`/auth/slack/${id}`); }

export async function configureSenderSmtp(id: string, input: { username: string; password: string }) { return (await api.put<{ sender: Sender }>(`/senders/${id}/smtp`, input)).data.sender; }
export async function configureSenderLimits(id: string, input: { maxEmailsPerHour: number; minDelayMs: number }) { return (await api.patch<{ sender: Sender }>(`/senders/${id}/limits`, input)).data.sender; }

export async function configureSlackChannel(id: string, channelId: string) { await api.patch(`/auth/slack/${id}/channel`, { channelId }); }

export async function getEmail(id: string, signal?: AbortSignal) { return (await api.get<Email>(`/emails/${id}`, { signal })).data; }

export async function uploadAttachment(file: File) { return (await api.post<{ attachment: Attachment }>('/attachments', file, { headers: { 'Content-Type': 'application/octet-stream', 'X-Filename': encodeURIComponent(file.name) }, timeout: 60000 })).data.attachment; }
export async function attachmentMetadata(id: string, signal?: AbortSignal) { return (await api.get<{ attachment: Attachment }>('/attachments/' + encodeURIComponent(id) + '/metadata', { signal })).data.attachment; }
export async function attachmentPreview(id: string, signal?: AbortSignal) { return (await api.get<Blob>('/attachments/' + encodeURIComponent(id), { responseType: 'blob', signal })).data; }
export async function removeAttachment(id: string) { await api.delete('/attachments/' + encodeURIComponent(id)); }
