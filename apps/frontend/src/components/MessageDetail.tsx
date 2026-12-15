import { useEffect, useState } from 'react';
import type { Attachment, Email } from '../types';
import { formatTime } from './EmailTable';
import { Icon } from './Icon';
import { Notice, Spinner, StatusBadge } from './ui';

export function MessageDetail({ email, loading, error, attachmentBase }: { email: Email; loading: boolean; error: string; attachmentBase: string }) {
  return <article className="message-detail-body" aria-busy={loading}>
    {error && <Notice>{error}</Notice>}
    {loading && <div className="message-detail-loading"><Spinner/><span>Loading full email…</span></div>}
    <header className="message-sender">
      <div className="avatar" aria-hidden="true">{email.sender?.name?.[0]?.toUpperCase() || '·'}</div>
      <div className="message-sender-info">
        <div className="message-sender-identity"><strong>{email.sender?.name || 'Loading sender…'}</strong>{email.sender?.email && <span>&lt;{email.sender.email}&gt;</span>}</div>
        <div className="message-recipient"><span>To</span> {email.recipientEmail}</div>
      </div>
      <time className="message-display-time" dateTime={email.sentTime || email.scheduledTime}>{formatTime(email.sentTime || email.scheduledTime)}</time>
    </header>
    <section className="message-delivery" aria-label="Delivery details">
      <StatusBadge status={email.status}/>
      <dl className="message-metadata">
        <div><dt>Requested</dt><dd><time dateTime={email.scheduledTime}>{formatTime(email.scheduledTime)}</time></dd></div>
        <div><dt>Effective schedule</dt><dd><time dateTime={email.nextAttemptAt || email.scheduledTime}>{formatTime(email.nextAttemptAt || email.scheduledTime)}</time></dd></div>
        {email.sentTime && <div><dt>Sent</dt><dd><time dateTime={email.sentTime}>{formatTime(email.sentTime)}</time></dd></div>}
      </dl>
    </section>
    {email.lastError && <Notice tone="info">{email.lastError}</Notice>}
    <div className="email-detail">{email.body}</div>
    {!!email.attachments?.length && <section className="message-attachments" aria-label="Email attachments">
      <h3>Attachments <span>({email.attachments.length})</span></h3>
      <div className="detail-attachments">{email.attachments.map((file) => <MessageAttachment key={file.id} file={file} attachmentBase={attachmentBase}/>)}</div>
    </section>}
  </article>;
}

function MessageAttachment({ file, attachmentBase }: { file: Attachment; attachmentBase: string }) {
  const [preview, setPreview] = useState('');
  const image = ['image/png', 'image/jpeg', 'image/gif'].includes(file.contentType);
  const href = attachmentBase + '/api/attachments/' + encodeURIComponent(file.id);
  useEffect(() => {
    setPreview('');
    if (!image) return;
    const controller = new AbortController(); let url = '';
    void fetch(href, { credentials: 'include', signal: controller.signal }).then(async (response) => {
      if (!response.ok) throw new Error('Preview unavailable');
      const blob = await response.blob();
      if (!controller.signal.aborted) { url = URL.createObjectURL(blob); setPreview(url); }
    }).catch(() => { /* Keep the authenticated download available if its thumbnail cannot load. */ });
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url); };
  }, [href, image]);
  return <a href={href} download title={'Download ' + file.filename}>
    {preview ? <img className="message-attachment-preview" src={preview} alt={file.filename} onError={() => setPreview('')}/> : <span className="message-attachment-icon"><Icon name="attach" size={24}/></span>}
    <span className="message-attachment-info"><strong>{file.filename}</strong><small>{(file.size / 1024).toFixed(1)} KB</small></span>
  </a>;
}
