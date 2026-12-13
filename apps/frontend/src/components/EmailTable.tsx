import type { Email } from '../types';
import { EmptyState, Spinner, StatusBadge } from './ui';
import { Icon } from './Icon';
export function formatTime(value?: string | null) { return value ? new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(value)) : '-'; }
export function EmailTable({ items, loading, error, searching = false, folder = 'scheduled', onOpen, onRetry }: { items: Email[]; loading: boolean; error: string | null; searching?: boolean; folder?: string; onOpen?: (email: Email) => void; onRetry?: () => void }) {
  if (loading && !items.length) return <div className="page-state" aria-live="polite"><Spinner/><p>Loading emails...</p></div>;
  if (error) return <div className="page-state"><p role="alert">{error}</p><button className="ghost" onClick={onRetry}>Try again</button></div>;
  if (!items.length) return <EmptyState title={searching ? 'No matching emails' : folder === 'scheduled' ? 'Nothing scheduled yet' : 'No delivery history yet'} detail={searching ? 'Try a different recipient, subject, sender or message. Recent changes can take a moment to appear in search.' : folder === 'scheduled' ? 'Compose an email and choose when to send it. Your scheduled outreach will appear here.' : 'Sent, failed and uncertain deliveries will appear here with their actual outcomes.'}/>;
  return <div className="mail-list" aria-busy={loading}><table><colgroup><col className="recipient-column"/><col className="time-column"/><col/><col className="action-column"/></colgroup><thead className="sr-only"><tr><th>Recipient and sender</th><th>Execution time and status</th><th>Subject and body preview</th><th>Open email</th></tr></thead><tbody>{items.map((email) => {
    const deferred = email.status === 'scheduled' && !!email.nextAttemptAt && new Date(email.nextAttemptAt) > new Date(email.scheduledTime);
    const time = email.status === 'sent' ? email.sentTime : email.nextAttemptAt || email.scheduledTime;
    return <tr key={email.id}><td className="recipient-cell"><span><span className="to-label">To:</span> {email.recipientEmail}</span>{email.sender && <small>From {email.sender.name}</small>}</td>
      <td className="time-cell"><StatusBadge status={deferred ? 'deferred' : email.status}/><time title={`Original: ${new Date(email.scheduledTime).toLocaleString()} · ${Intl.DateTimeFormat().resolvedOptions().timeZone}`} dateTime={time || undefined}>{formatTime(time)}</time></td>
      <td className="subject-cell"><button className="email-subject" onClick={() => onOpen?.(email)}>{email.subject}</button>{email.body && <span className="body-preview"> - {email.body.slice(0, 220).replace(/\s+/g, ' ')}</span>}</td>
      <td><button className="icon-button" aria-label={`Open email to ${email.recipientEmail}`} onClick={() => onOpen?.(email)}><Icon name="chevron" size={16} style={{ transform: 'rotate(-90deg)' }}/></button></td>
    </tr>;
  })}</tbody></table></div>;
}
