import { useRef, useState, type MutableRefObject } from 'react';
import { scheduleEmail } from '../services/api';
import type { Sender } from '../types';
import { SenderPicker } from './SenderPicker';
import { Dialog } from './Dialog';
import { Icon } from './Icon';
import { Notice, Spinner } from './ui';
import { parseRecipients } from '../utils/recipients';
type Payload = Parameters<typeof scheduleEmail>[0];
export function localDateValue(date: Date) { return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16); }
export function ComposeModal({ senders, onSendersChanged, onClose, onScheduled, requestRef }: { senders: Sender[]; onSendersChanged: (senders: Sender[]) => void; onClose: () => void; onScheduled: (message: string) => void; requestRef?: MutableRefObject<Payload | null> }) {
  const [subject, setSubject] = useState(requestRef?.current?.subject || ''); const [body, setBody] = useState(requestRef?.current?.body || ''); const [senderId, setSenderId] = useState(requestRef?.current?.senderId || senders[0]?.id || '');
  const [recipients, setRecipients] = useState(requestRef?.current?.recipients.join('\n') || ''); const [fileName, setFileName] = useState('');
  const [startTime, setStartTime] = useState(() => localDateValue(new Date(requestRef?.current?.startTime || Date.now() + 5 * 60000)));
  const [delay, setDelay] = useState(String(requestRef?.current?.delayBetweenEmailsMs ?? 2000)); const [hourly, setHourly] = useState(String(requestRef?.current?.maxEmailsPerHour ?? senders[0]?.maxEmailsPerHour ?? 100));
  const [busy, setBusy] = useState(false); const [message, setMessage] = useState<string | null>(null); const [conflict, setConflict] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null); const localSubmission = useRef<Payload | null>(null); const submission = requestRef || localSubmission; const inFlight = useRef(false);
  const [frozen, setFrozen] = useState(!!requestRef?.current); const [accepted, setAccepted] = useState(false); const parsed = parseRecipients(recipients);
  const changeSender = (id: string) => { setSenderId(id); const selected = senders.find((entry) => entry.id === id); if (selected?.maxEmailsPerHour) setHourly(String(selected.maxEmailsPerHour)); if (selected?.minDelayMs) setDelay(String(selected.minDelayMs)); };
  const readFile = async (file: File) => {
    setMessage(null);
    if (!/\.(csv|txt)$/i.test(file.name) || file.size > 2 * 1024 * 1024) { setMessage('Choose a CSV or text file smaller than 2 MB.'); return; }
    try { const text = await file.text(); setFileName(file.name); setRecipients(text); } catch { setMessage('The file could not be read. Try another CSV or text file.'); }
  };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); if (inFlight.current || accepted) return;
    if (!submission.current) {
      const date = new Date(startTime); const delayMs = Number(delay); const maxEmails = Number(hourly);
      if (!senderId || !subject.trim() || !body.trim() || !parsed.valid.length) { setMessage('Add a sender, subject, message and at least one valid recipient.'); return; }
      if (parsed.malformed || parsed.invalid.length) { setMessage('Fix invalid addresses or malformed CSV before scheduling. Duplicate valid addresses are removed automatically.'); return; }
      if (parsed.valid.length > 10000) { setMessage('A campaign can contain at most 10,000 unique recipients.'); return; }
      if (!Number.isFinite(date.getTime()) || date.getTime() <= Date.now()) { setMessage('Choose a valid start date and time in the future.'); return; }
      if (!delay.trim() || !hourly.trim() || !Number.isInteger(delayMs) || delayMs < 0 || delayMs > 86400000 || !Number.isInteger(maxEmails) || maxEmails < 1 || maxEmails > 100000) { setMessage('Delay must be 0–86,400,000 ms and hourly limit must be 1–100,000 whole emails.'); return; }
      submission.current = { senderId, subject: subject.trim(), body, recipients: parsed.valid, startTime: date.toISOString(), delayBetweenEmailsMs: delayMs, maxEmailsPerHour: maxEmails, idempotencyKey: crypto.randomUUID() };
    }
    inFlight.current = true; setBusy(true); setMessage(null); setFrozen(true);
    try {
      const result = await scheduleEmail(submission.current); setAccepted(true);
      onScheduled(result.message || 'Schedule saved. Your emails will appear in Scheduled.');
    } catch (error: any) {
      const status = error?.response?.status; setConflict(status === 409);
      if (status === 400 || status === 404) { submission.current = null; setFrozen(false); }
      setMessage(status === 409 ? 'This request key belongs to different campaign details. Review the existing schedule before starting a new request.' : error?.response?.data?.error || 'The response was interrupted. Retry this saved request safely; its details and request key have been preserved.');
    } finally { inFlight.current = false; setBusy(false); }
  };
  const preset = (hour: number) => { const date = new Date(); date.setDate(date.getDate() + 1); date.setHours(hour, 0, 0, 0); setStartTime(localDateValue(date)); };
  const submitButton = <button type="submit" form="compose-email-form" className="primary" disabled={busy || accepted || !senderId}>{busy && <Spinner/>}{busy ? 'Scheduling…' : frozen ? 'Retry saved request' : 'Schedule emails'}</button>;
  const selectedDate = new Date(startTime);
  const timeSummary = Number.isFinite(selectedDate.getTime()) ? new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(selectedDate) : 'Choose time';
  const headerActions = <div className="compose-header-actions"><button type="button" className="ghost schedule-summary" disabled={busy || frozen} aria-label={`Choose send time: ${timeSummary}`} onClick={() => { document.getElementById('compose-start')?.scrollIntoView({ block: 'center' }); document.getElementById('compose-start')?.focus(); }}><Icon name="clock" size={15}/><span>{timeSummary}</span></button>{submitButton}</div>;
  return <Dialog title="Compose New Email" onClose={onClose} locked={busy} full actions={headerActions}>
    <form id="compose-email-form" className="compose-form" onSubmit={submit} noValidate>
      {message && <Notice>{message}</Notice>}
      {frozen && !busy && <Notice tone="info">This request is preserved for a safe retry. {conflict ? 'Review its conflicting schedule before creating another campaign.' : 'Fields are locked so a retry cannot accidentally change the accepted request.'}</Notice>}
      {conflict && <button type="button" className="ghost" onClick={() => { submission.current = null; setFrozen(false); setConflict(false); setMessage(null); }}>Create a new request after review</button>}
      <fieldset disabled={busy || frozen || accepted} className="compose-fields" style={{ border: 0, padding: 0, margin: 0 }}>
        <div className="sender-section"><SenderPicker senders={senders} value={senderId} onChange={changeSender} onSendersChanged={onSendersChanged} disabled={busy || frozen}/></div>
        <div className="compose-row"><label htmlFor="compose-recipients">To</label><div className="recipient-entry"><textarea id="compose-recipients" className="line-input" value={recipients} onChange={(event) => { setRecipients(event.target.value); setFileName(''); }} placeholder="recipient@example.com" aria-describedby="recipient-count"/>
          <input ref={fileRef} type="file" accept=".csv,.txt,text/csv,text/plain" hidden onChange={(event) => { const file = event.target.files?.[0]; if (file) void readFile(file); event.target.value = ''; }}/>
          <button type="button" className="upload-button" onClick={() => fileRef.current?.click()}><Icon name="upload" size={14}/>Upload List</button>
          <div className="recipient-summary" id="recipient-count" aria-live="polite"><span>{parsed.valid.length} valid recipient{parsed.valid.length === 1 ? '' : 's'}</span>{parsed.duplicates > 0 && <span>{parsed.duplicates} duplicate{parsed.duplicates === 1 ? '' : 's'} removed</span>}{parsed.invalid.length > 0 && <span className="error-text">{parsed.invalid.length} invalid: {parsed.invalid.slice(0, 3).join(', ')}</span>}{parsed.malformed && <span className="error-text">Malformed CSV: check closing quotes.</span>}{fileName && <span>{fileName}</span>}</div>
          <div className="recipient-summary">{parsed.valid.slice(0, 3).map((email) => <span className="recipient-chip" key={email}>{email}</span>)}{parsed.valid.length > 3 && <span className="recipient-chip">+{parsed.valid.length - 3}</span>}</div>
        </div></div>
        <div className="compose-row"><label htmlFor="compose-subject">Subject</label><input id="compose-subject" className="line-input" maxLength={998} value={subject} onChange={(event) => setSubject(event.target.value)} placeholder="Subject"/></div>
        <div className="compose-options"><label htmlFor="compose-delay">Delay between emails <input id="compose-delay" type="number" min="0" max="86400000" className="field" value={delay} onChange={(event) => setDelay(event.target.value)}/>ms</label><label htmlFor="compose-hourly">Hourly limit <input id="compose-hourly" type="number" min="1" max="100000" className="field" value={hourly} onChange={(event) => setHourly(event.target.value)}/></label></div>
        <label htmlFor="compose-body" className="sr-only">Email body</label><textarea id="compose-body" className="compose-body" maxLength={100000} value={body} onChange={(event) => setBody(event.target.value)} placeholder="Type your message…"/>
        <div className="schedule-picker"><label htmlFor="compose-start"><Icon name="clock" size={15}/> Send later</label><div className="schedule-presets"><button type="button" onClick={() => preset(10)}>Tomorrow, 10:00 AM</button><button type="button" onClick={() => preset(15)}>Tomorrow, 3:00 PM</button></div><input id="compose-start" type="datetime-local" className="field" value={startTime} onChange={(event) => setStartTime(event.target.value)}/><p className="compose-hint">Your local time · {Intl.DateTimeFormat().resolvedOptions().timeZone}. Sender and deployment limits can defer later sends.</p></div>
      </fieldset>
      <div className="compose-actions"><button type="button" className="ghost" onClick={onClose} disabled={busy}>Cancel</button></div>
    </form>
  </Dialog>;
}
