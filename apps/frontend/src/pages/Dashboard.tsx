import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { EmailTable, formatTime } from '../components/EmailTable';
import { Dialog } from '../components/Dialog';
import { Icon } from '../components/Icon';
import { Notice, Spinner, StatusBadge } from '../components/ui';
import { getEmail, isCancelled, listEmails, listSenders, searchEmails } from '../services/api';
import type { Email, Sender } from '../types';
import type { scheduleEmail } from '../services/api';
const ComposeModal = lazy(() => import('../components/ComposeModal').then((m) => ({ default: m.ComposeModal })));
const SenderPicker = lazy(() => import('../components/SenderPicker').then((m) => ({ default: m.SenderPicker })));
const SlackSettings = lazy(() => import('../components/SlackSettings').then((m) => ({ default: m.SlackSettings })));
export function Dashboard() {
  const [params, setParams] = useSearchParams(); const tab = params.get('folder') === 'sent' ? 'sent' : 'scheduled';
  const [emails, setEmails] = useState<Email[]>([]); const [senders, setSenders] = useState<Sender[]>([]);
  const [page, setPage] = useState(1); const [total, setTotal] = useState(0); const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true); const [refreshing, setRefreshing] = useState(false); const [error, setError] = useState<string | null>(null);
  const [compose, setCompose] = useState(false); const [settings, setSettings] = useState(() => ['connected', 'denied', 'failed', 'unavailable'].includes(params.get('slack') || '')); const [revision, setRevision] = useState(0);
  const [counts, setCounts] = useState<{ scheduled?: number; sent?: number }>({}); const [feedback, setFeedback] = useState('');
  const [senderId, setSenderId] = useState(''); const [senderError, setSenderError] = useState(''); const [detail, setDetail] = useState<Email | null>(null); const [detailError, setDetailError] = useState('');
  const [detailLoading, setDetailLoading] = useState(false); const detailSequence = useRef(0); const detailAbort = useRef<AbortController | null>(null);
  useEffect(() => () => { detailAbort.current?.abort(); }, []);
  const draft = useRef<Parameters<typeof scheduleEmail>[0] | null>(null);
  const changeTab = (folder: 'scheduled' | 'sent') => { setParams((old) => { old.set('folder', folder); return old; }); setPage(1); setEmails([]); setLoading(true); };
  useEffect(() => {
    const controller = new AbortController(); setSenderError('');
    listSenders(controller.signal).then((rows) => { setSenders(rows); setSenderId((old) => old || rows[0]?.id || ''); }).catch((failure) => { if (!isCancelled(failure)) setSenderError('Unable to load senders. Retry in workspace settings.'); });
    return () => controller.abort();
  }, []);
  useEffect(() => {
    const controller = new AbortController(); let timer: ReturnType<typeof setTimeout> | undefined; let stopped = false;
    const load = async (initial = false) => {
      if (document.hidden && !initial) { timer = setTimeout(() => void load(), 5000); return; }
      if (initial) { setLoading(true); setError(null); } else setRefreshing(true);
      try {
        const result = query.trim() ? await searchEmails(query.trim(), `${tab}_group`, page, 20, controller.signal) : await listEmails(tab, page, 20, controller.signal);
        if (stopped) return; setEmails(result.items); setTotal(result.total); setError(null);
        if (!query.trim()) setCounts((old) => ({ ...old, [tab]: result.total }));
        const other = tab === 'scheduled' ? 'sent' : 'scheduled';
        const count = await listEmails(other, 1, 1, controller.signal).catch(() => null); if (!stopped && count) setCounts((old) => ({ ...old, [other]: count.total }));
      } catch (failure: any) {
        if (!stopped && !isCancelled(failure)) setError(failure?.response?.status === 503 && query.trim() ? 'Search is temporarily unavailable. Try again shortly.' : 'Unable to load emails. Check your connection and try again.');
      } finally { if (!stopped) { setLoading(false); setRefreshing(false); timer = setTimeout(() => void load(), 5000); } }
    };
    timer = setTimeout(() => void load(true), query.trim() ? 300 : 0);
    return () => { stopped = true; clearTimeout(timer); controller.abort(); };
  }, [tab, page, query, revision]);
  const openEmail = async (email: Email) => {
    detailAbort.current?.abort(); const controller = new AbortController(); detailAbort.current = controller; const sequence = ++detailSequence.current; setDetail(email); setDetailLoading(true); setDetailError('');
    try { const record = await getEmail(email.id, controller.signal); if (sequence === detailSequence.current) setDetail(record); }
    catch { if (sequence === detailSequence.current) setDetailError('Unable to load the full email. Close and try again.'); }
    finally { if (sequence === detailSequence.current) setDetailLoading(false); }
  };
  const pages = Math.max(1, Math.ceil(total / 20));
  return <Layout tab={tab} onTab={changeTab} onCompose={() => setCompose(true)} onSettings={() => setSettings(true)} counts={counts}>
    <div className="mail-toolbar"><div className="mail-toolbar-inner"><div className="search-box"><Icon name="search" size={16}/><input type="search" aria-label="Search emails" placeholder="Search" value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); setEmails([]); setLoading(true); }}/>{query && <button className="icon-button" onClick={() => { setQuery(''); setPage(1); setEmails([]); setLoading(true); }} aria-label="Clear search"><Icon name="close" size={14}/></button>}</div><button className="icon-button filter-control" aria-label="Search filters" title="Search filters"><Icon name="filter" size={16}/></button><button className="icon-button" aria-label="Refresh emails" title="Refresh emails" disabled={loading || refreshing} onClick={() => setRevision((old) => old + 1)}>{refreshing ? <Spinner/> : <Icon name="refresh" size={16}/>}</button></div></div>
    <div className="folder-heading"><h1>{query.trim() ? `Search in ${tab === 'sent' ? 'Sent' : 'Scheduled'}` : tab === 'sent' ? 'Sent emails' : 'Scheduled emails'}</h1><span>{Intl.DateTimeFormat().resolvedOptions().timeZone} · Auto refresh</span></div>
    {feedback && <Notice tone="success">{feedback}</Notice>}{senderError && <Notice>{senderError}</Notice>}
    {query.trim() && <p className="compose-hint">Search updates asynchronously. A newly scheduled email may take a moment to appear.</p>}
    <EmailTable items={emails} loading={loading} error={error} searching={!!query.trim()} folder={tab} onOpen={(email) => void openEmail(email)} onRetry={() => setRevision((old) => old + 1)}/>
    {!loading && !error && total > 0 && <div className="pagination"><span>{total.toLocaleString()} email{total === 1 ? '' : 's'}</span><div><button disabled={page <= 1} onClick={() => setPage((old) => old - 1)}>Previous</button><span>{page} / {pages}</span><button disabled={page >= pages || (!!query && page * 20 >= 10000)} onClick={() => setPage((old) => old + 1)}>Next</button></div></div>}
    <Suspense fallback={<div className="page-state"><Spinner/></div>}>
      {compose && <ComposeModal senders={senders} selectedSenderId={senderId} onSenderChange={setSenderId} onSendersChanged={setSenders} requestRef={draft} onClose={() => setCompose(false)} onScheduled={(message) => { draft.current = null; setCompose(false); changeTab('scheduled'); setQuery(''); setPage(1); setFeedback(message); setRevision((old) => old + 1); }}/>}
      {settings && <Dialog title="Workspace settings" onClose={() => setSettings(false)}><div className="dialog-content settings-sections"><section><h3>Sender accounts</h3>{senderError && <Notice>{senderError}</Notice>}<button className="ghost" onClick={() => { void listSenders().then((rows) => { setSenders(rows); setSenderId(rows[0]?.id || ''); setSenderError(''); }).catch(() => setSenderError('Unable to load senders. Try again.')); }}>Refresh senders</button><div className="sender-section" style={{ marginTop: 16 }}><SenderPicker senders={senders} value={senderId} onChange={setSenderId} onSendersChanged={setSenders}/></div></section><SlackSettings/></div></Dialog>}
    </Suspense>
    {detail && <Dialog title={detail.subject} onClose={() => { detailSequence.current++; detailAbort.current?.abort(); setDetail(null); }} full><div className="message-detail-body">{detailError && <Notice>{detailError}</Notice>}{detailLoading && <Spinner/>}<header className="message-sender"><div className="avatar">{detail.sender?.name?.[0]?.toUpperCase() || '·'}</div><div><strong>{detail.sender?.name || 'Loading sender…'}</strong><span>{detail.sender?.email || ''}</span><small>to {detail.recipientEmail}</small></div><time>{formatTime(detail.sentTime || detail.scheduledTime)}</time></header><div className="message-metadata"><span><StatusBadge status={detail.status}/></span><span>Requested {formatTime(detail.scheduledTime)}</span><span>Effective {formatTime(detail.nextAttemptAt || detail.scheduledTime)}</span>{detail.sentTime && <span>Sent {formatTime(detail.sentTime)}</span>}</div>{detail.lastError && <Notice tone="info">{detail.lastError}</Notice>}<div className="email-detail">{detail.body}</div><p className="compose-hint">Times shown in {Intl.DateTimeFormat().resolvedOptions().timeZone}. Uncertain deliveries require review and are not marked successful.</p></div></Dialog>}
  </Layout>;
}
