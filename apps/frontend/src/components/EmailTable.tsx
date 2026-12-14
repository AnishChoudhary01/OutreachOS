import type { Email } from '../types';
import { EmptyState, Spinner, StatusBadge } from './ui';
import { Icon } from './Icon';
export function formatTime(value?: string | null) { return value ? new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(value)) : '-'; }
export function EmailTable({ items, loading, error, searching = false, folder = 'scheduled', onOpen, onRetry }: { items: Email[]; loading: boolean; error: string | null; searching?: boolean; folder?: string; onOpen?: (email: Email) => void; onRetry?: () => void }) {
  if (loading && !items.length) return <div className="page-state" aria-live="polite"><Spinner/><p>Loading emails...</p></div>;
  if (error) return <div className="page-state"><p role="alert">{error}</p><button className="ghost" onClick={onRetry}>Try again</button></div>;
  if (!items.length) return <EmptyState title={searching ? 'No matching emails' : folder === 'scheduled' ? 'Nothing scheduled yet' : 'No delivery history yet'} detail={searching ? 'Try a different recipient, subject, sender or message. Recent changes can take a moment to appear in search.' : folder === 'scheduled' ? 'Compose an email and choose when to send it. Your scheduled outreach will appear here.' : 'Sent, failed and uncertain deliveries will appear here with their actual outcomes.'}/>;
  return <div className="mail-list" aria-busy={loading}><table><colgroup><col className="recipient-column"/><col/><col className="action-column"/></colgroup><thead className="sr-only"><tr><th>Recipient and sender</th><th>Execution status, subject and body preview</th><th>Open email</th></tr></thead><tbody>{items.map((email) => {
    const deferred = email.status === 'scheduled' && !!email.nextAttemptAt && new Date(email.nextAttemptAt) > new Date(email.scheduledTime);
    const time = email.status === 'sent' ? email.sentTime : email.nextAttemptAt || email.scheduledTime;
    return <tr key={email.id} className={`delivery-${email.status}`}><td className="recipient-cell"><span><span className="to-label">To:</span> {email.recipientEmail}</span></td>
      <td className="message-cell"><span className="time-cell">{email.status === 'sent' ? <StatusBadge status="sent"/> : <StatusBadge status={deferred ? 'deferred' : email.status}/>}<time title={`Original: ${new Date(email.scheduledTime).toLocaleString()} · ${Intl.DateTimeFormat().resolvedOptions().timeZone}`} dateTime={time || undefined}>{email.status === 'sent' ? formatTime(time) : <><Icon name="clock" size={12}/>{formatTime(time)}</>}</time></span>
      <span className="subject-cell"><button className="email-subject" onClick={() => onOpen?.(email)}>{email.subject}</button>{email.body && <span className="body-preview"> - {email.body.slice(0, 220).replace(/\s+/g, ' ')}</span>}{email.sender && <span className="sender-preview"> · {email.sender.name}</span>}</span></td>
      <td><button className="icon-button" aria-label={`Open email to ${email.recipientEmail}`} title="Open email details" onClick={() => onOpen?.(email)}><Icon name="star" size={15}/></button></td>
    </tr>;
  })}</tbody></table></div>;
}
