import type { ReactNode } from 'react';
import { Icon } from './Icon';
export function Spinner() { return <span className="spinner" role="status" aria-label="Loading"/>; }
export function Notice({ tone = 'error', children }: { tone?: 'error' | 'success' | 'info'; children: ReactNode }) { return <div className={`notice notice-${tone}`} role={tone === 'error' ? 'alert' : 'status'}>{children}</div>; }
export function StatusBadge({ status }: { status: string }) { const labels: Record<string, string> = { sent: 'Sent', failed: 'Failed', uncertain: 'Uncertain - review required', processing: 'Sending', retry_wait: 'Retrying', scheduled: 'Scheduled', deferred: 'Deferred' }; return <span className={`status-badge status-${status}`}>{labels[status] || status}</span>; }
export function EmptyState({ title, detail }: { title: string; detail: string }) { return <div className="empty-state"><Icon name="inbox" size={30}/><h2>{title}</h2><p>{detail}</p></div>; }
