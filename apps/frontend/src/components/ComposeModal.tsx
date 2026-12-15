import { AttachmentPicker } from './AttachmentPicker';
import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { scheduleEmail } from '../services/api';
import type { Sender } from '../types';
import { SenderPicker } from './SenderPicker';
import { Dialog } from './Dialog';
import { Icon } from './Icon';
import { Notice, Spinner } from './ui';
import { parseRecipients } from '../utils/recipients';
type Payload = Parameters<typeof scheduleEmail>[0];
export function localDateValue(date: Date) { return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16); }
export function ComposeModal({ senders, selectedSenderId, onSenderChange, onSendersChanged, onClose, onScheduled, requestRef }: { senders: Sender[]; selectedSenderId: string; onSenderChange: (id: string) => void; onSendersChanged: (senders: Sender[]) => void; onClose: () => void; onScheduled: (message: string) => void; requestRef?: MutableRefObject<Payload | null> }) {
  const [subject, setSubject] = useState(requestRef?.current?.subject || ''); const [body, setBody] = useState(requestRef?.current?.body || ''); const senderId = requestRef?.current?.senderId || selectedSenderId;
  const [recipients, setRecipients] = useState(requestRef?.current?.recipients.join('\n') || ''); const [fileName, setFileName] = useState('');
  const [startTime, setStartTime] = useState(() => localDateValue(new Date(requestRef?.current?.startTime || Date.now() + 5 * 60000)));
  const [delay, setDelay] = useState(String(requestRef?.current?.delayBetweenEmailsMs ?? 2000)); const [hourly, setHourly] = useState(String(requestRef?.current?.maxEmailsPerHour ?? senders[0]?.maxEmailsPerHour ?? 100));
  const [busy, setBusy] = useState(false); const [message, setMessage] = useState<string | null>(null); const [conflict, setConflict] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null); const localSubmission = useRef<Payload | null>(null); const submission = requestRef || localSubmission; const inFlight = useRef(false);
  const [frozen, setFrozen] = useState(!!requestRef?.current); const [accepted, setAccepted] = useState(false); const parsed = parseRecipients(recipients);
  const [attachmentIds, setAttachmentIds] = useState<string[]>(requestRef?.current?.attachmentIds || []);
  const [attachmentsBusy, setAttachmentsBusy] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [draftTime, setDraftTime] = useState(startTime);
  const [recipientEditing, setRecipientEditing] = useState(false);
  const scheduleAnchor = useRef<HTMLDivElement>(null);
  const scheduleToggle = useRef<HTMLButtonElement>(null);
  const closePicker = () => { setScheduleOpen(false); scheduleToggle.current?.focus(); };
  useEffect(() => {
    if (!scheduleOpen) return;
    const outside = (event: PointerEvent) => { if (!scheduleAnchor.current?.contains(event.target as Node)) setScheduleOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); closePicker(); } };
    document.addEventListener('pointerdown', outside); document.addEventListener('keydown', escape, true);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape, true); };
  }, [scheduleOpen]);
  const changeSender = (id: string) => { onSenderChange(id); const selected = senders.find((entry) => entry.id === id); if (selected?.maxEmailsPerHour) setHourly(String(selected.maxEmailsPerHour)); if (selected?.minDelayMs) setDelay(String(selected.minDelayMs)); };
  const readFile = async (file: File) => {
    setMessage(null);
    if (!/\.(csv|txt)$/i.test(file.name) || file.size > 2 * 1024 * 1024) { setMessage('Choose a CSV or text file smaller than 2 MB.'); return; }
    try { const text = await file.text(); setFileName(file.name); setRecipients(text); } catch { setMessage('The file could not be read. Try another CSV or text file.'); }
  };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); if (inFlight.current || accepted || attachmentsBusy) return;
    if (!submission.current) {
      const date = new Date(startTime); const delayMs = Number(delay); const maxEmails = Number(hourly);
      if (!senderId || !subject.trim() || !body.trim() || !parsed.valid.length) { setMessage('Add a sender, subject, message and at least one valid recipient.'); return; }
      if (parsed.malformed || parsed.invalid.length) { setMessage('Fix invalid addresses or malformed CSV before scheduling. Duplicate valid addresses are removed automatically.'); return; }
      if (parsed.valid.length > 10000) { setMessage('A campaign can contain at most 10,000 unique recipients.'); return; }
      if (!Number.isFinite(date.getTime()) || date.getTime() <= Date.now()) { setMessage('Choose a valid start date and time in the future.'); return; }
      if (!delay.trim() || !hourly.trim() || !Number.isInteger(delayMs) || delayMs < 0 || delayMs > 86400000 || !Number.isInteger(maxEmails) || maxEmails < 1 || maxEmails > 100000) { setMessage('Delay must be 0–86,400,000 ms and hourly limit must be 1–100,000 whole emails.'); return; }
      submission.current = { ...(attachmentIds.length ? { attachmentIds: [...attachmentIds] } : {}), senderId, subject: subject.trim(), body, recipients: parsed.valid, startTime: date.toISOString(), delayBetweenEmailsMs: delayMs, maxEmailsPerHour: maxEmails, idempotencyKey: crypto.randomUUID() };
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
  const preset = (hour: number) => { const date = new Date(); date.setDate(date.getDate() + 1); date.setHours(hour, 0, 0, 0); setDraftTime(localDateValue(date)); };
  const submitButton = <button type="submit" form="compose-email-form" className="primary" disabled={busy || attachmentsBusy || accepted || !senderId}>{busy && <Spinner/>}{busy ? 'Scheduling…' : frozen ? 'Retry saved request' : 'Schedule emails'}</button>;
  const selectedDate = new Date(startTime);
  const timeSummary = Number.isFinite(selectedDate.getTime()) ? new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(selectedDate) : 'Choose time';
  const headerActions = <div className="compose-header-actions"><button type="button" className="icon-button" aria-label="Add attachments" title="Attach files" disabled={busy || attachmentsBusy || frozen || accepted || attachmentIds.length >= 5} onClick={() => document.getElementById('compose-attachments')?.click()}><Icon name="attach" size={17}/>{attachmentIds.length > 0 && <small>{attachmentIds.length}</small>}</button><div className="schedule-anchor" ref={scheduleAnchor}><button type="button" className="icon-button schedule-toggle" ref={scheduleToggle} aria-label="Send later" aria-expanded={scheduleOpen} disabled={busy || frozen} onClick={() => { setDraftTime(startTime); setScheduleOpen(!scheduleOpen); }}><Icon name="clock" size={17}/></button>{scheduleOpen && <section className="schedule-popover" onKeyDown={(event) => { if(event.key === 'Enter') { event.preventDefault(); setStartTime(draftTime); closePicker(); } }} aria-label="Send later"><strong>Send Later</strong><label htmlFor="compose-start">Pick date &amp; time</label><input id="compose-start" type="datetime-local" className="field" value={draftTime} onChange={(event) => setDraftTime(event.target.value)}/><div className="schedule-presets"><button type="button" onClick={() => preset(9)}>Tomorrow</button><button type="button" onClick={() => preset(10)}>Tomorrow, 10:00 AM</button><button type="button" onClick={() => preset(11)}>Tomorrow, 11:00 AM</button><button type="button" onClick={() => preset(15)}>Tomorrow, 3:00 PM</button></div><footer><button type="button" className="text-button" onClick={closePicker}>Cancel</button><button type="button" className="ghost schedule-done" onClick={() => { setStartTime(draftTime); closePicker(); }}>Done</button></footer></section>}</div><span className="sr-only">Scheduled for {timeSummary}</span>{submitButton}</div>;
  return <Dialog title="Compose New Email" onClose={onClose} locked={busy || attachmentsBusy} full actions={headerActions}>
    <form id="compose-email-form" className="compose-form" onSubmit={submit} noValidate>
      {message && <Notice>{message}</Notice>}
      {frozen && !busy && <Notice tone="info">This request is preserved for a safe retry. {conflict ? 'Review its conflicting schedule before creating another campaign.' : 'Fields are locked so a retry cannot accidentally change the accepted request.'}</Notice>}
      {conflict && <button type="button" className="ghost" onClick={() => { submission.current = null; setFrozen(false); setConflict(false); setMessage(null); }}>Create a new request after review</button>}
      <fieldset disabled={busy || attachmentsBusy || frozen || accepted} className="compose-fields" style={{ border: 0, padding: 0, margin: 0 }}>
        <div className="sender-section"><SenderPicker compact senders={senders} value={senderId} onChange={changeSender} onSendersChanged={onSendersChanged} disabled={busy || frozen}/></div>
        <div className="compose-row"><label htmlFor="compose-recipients">To</label><div className="recipient-entry"><div className={`recipient-input-line ${parsed.valid.length && !recipientEditing && !parsed.invalid.length && !parsed.malformed ? 'recipients-collapsed' : ''}`}><button type="button" className="recipient-chips" aria-label="Edit recipients" onClick={() => { setRecipientEditing(true); requestAnimationFrame(() => document.getElementById('compose-recipients')?.focus()); }}>{parsed.valid.slice(0, 3).map((email) => <span className="recipient-chip" key={email}>{email}</span>)}{parsed.valid.length > 3 && <span className="recipient-chip">+{parsed.valid.length - 3}</span>}</button><textarea rows={1} onFocus={() => setRecipientEditing(true)} onBlur={() => setRecipientEditing(false)} id="compose-recipients" className="line-input" value={recipients} onChange={(event) => { setRecipients(event.target.value); setFileName(''); }} placeholder="recipient@example.com" aria-describedby="recipient-count"/></div>
          <input ref={fileRef} type="file" accept=".csv,.txt,text/csv,text/plain" hidden onChange={(event) => { const file = event.target.files?.[0]; if (file) void readFile(file); event.target.value = ''; }}/>
          <button type="button" className="upload-button" onClick={() => fileRef.current?.click()}><Icon name="upload" size={14}/>Upload List</button>
          <div className={`recipient-summary ${!recipients && !fileName ? 'recipient-summary-empty' : ''}`} id="recipient-count" aria-live="polite"><span>{parsed.valid.length} valid recipient{parsed.valid.length === 1 ? '' : 's'}</span>{parsed.duplicates > 0 && <span>{parsed.duplicates} duplicate{parsed.duplicates === 1 ? '' : 's'} removed</span>}{parsed.invalid.length > 0 && <span className="error-text">{parsed.invalid.length} invalid: {parsed.invalid.slice(0, 3).join(', ')}</span>}{parsed.malformed && <span className="error-text">Malformed CSV: check closing quotes.</span>}{fileName && <span>{fileName}</span>}</div>
        </div></div>
        <div className="compose-row"><label htmlFor="compose-subject">Subject</label><input id="compose-subject" className="line-input" maxLength={998} value={subject} onChange={(event) => setSubject(event.target.value)} placeholder="Subject"/></div>
        <div className="compose-options"><label htmlFor="compose-delay">Delay between emails <input id="compose-delay" type="number" min="0" max="86400000" className="field" value={delay} onChange={(event) => setDelay(event.target.value)}/>ms</label><label htmlFor="compose-hourly">Hourly limit <input id="compose-hourly" type="number" min="1" max="100000" className="field" value={hourly} onChange={(event) => setHourly(event.target.value)}/></label></div>
        <label htmlFor="compose-body" className="sr-only">Email body</label><textarea id="compose-body" className="compose-body" maxLength={100000} value={body} onChange={(event) => setBody(event.target.value)} placeholder="Type Your Reply..."/>
        <AttachmentPicker value={attachmentIds} onChange={setAttachmentIds} disabled={busy || frozen || accepted} onBusyChange={setAttachmentsBusy}/>
        <p className="compose-hint compose-time-hint">Your local time · {Intl.DateTimeFormat().resolvedOptions().timeZone}. Sender and deployment limits can defer later sends.</p>
      </fieldset>
      <div className="compose-actions"><button type="button" className="ghost" onClick={onClose} disabled={busy || attachmentsBusy}>Cancel</button></div>
    </form>
  </Dialog>;
}
