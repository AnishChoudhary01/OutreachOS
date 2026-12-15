export interface User { id: string; name: string; email: string; avatarUrl?: string | null; isAdmin?: boolean }
export interface Sender { id: string; name: string; email: string; smtpMode?: string; maxEmailsPerHour?: number | null; minDelayMs?: number }
export interface Email { attachments?: Attachment[]; id: string; recipientEmail: string; subject: string; body?: string; scheduledTime: string; sentTime?: string | null; nextAttemptAt?: string | null; status: 'scheduled' | 'processing' | 'sent' | 'failed' | 'retry_wait' | 'uncertain'; lastError?: string | null; sender?: Sender }
export interface Page<T> { items: T[]; page: number; limit: number; total: number }
export interface SlackConnection { id: string; teamId: string; teamName?: string | null; active: boolean; channelId?: string | null; lastError?: string | null }

export interface Attachment { id: string; filename: string; contentType: string; size: number; createdAt: string }
