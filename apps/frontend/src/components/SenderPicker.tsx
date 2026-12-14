import { useState } from 'react';
import { configureSenderLimits, configureSenderSmtp, createSender, listSenders } from '../services/api';
import type { Sender } from '../types';
import { Notice } from './ui';

export function SenderPicker({ senders, value, onChange, onSendersChanged, disabled = false, compact = false }: {
  senders: Sender[]; value: string; onChange: (id: string) => void; onSendersChanged: (senders: Sender[]) => void; disabled?: boolean; compact?: boolean;
}) {
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(''); const [email, setEmail] = useState('');
  const [independent, setIndependent] = useState(false);
  const [username, setUsername] = useState(''); const [password, setPassword] = useState('');
  const [hourly, setHourly] = useState('100'); const [delay, setDelay] = useState('0');
  const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  const selected = senders.find((sender) => sender.id === value);
  const openSettings = () => {
    setEditing(true); setAdding(false); setIndependent(selected?.smtpMode === 'account');
    setHourly(String(selected?.maxEmailsPerHour ?? 100)); setDelay(String(selected?.minDelayMs ?? 0)); setPassword(''); setUsername('');
  };
  const save = async () => {
    if (!editing && (!name.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))) { setError('Enter a sender name and valid email address.'); return; }
    if (independent && (!editing || selected?.smtpMode !== 'account' || password || username) && (!username.trim() || !password)) { setError('Enter both the Ethereal username and password.'); return; }
    const maxEmailsPerHour = Number(hourly); const minDelayMs = Number(delay);
    if (!Number.isInteger(maxEmailsPerHour) || maxEmailsPerHour < 1 || maxEmailsPerHour > 100000 || !Number.isInteger(minDelayMs) || minDelayMs < 0 || minDelayMs > 86400000) { setError('Enter a positive hourly limit and a nonnegative delay in milliseconds.'); return; }
    setBusy(true); setError(null);
    try {
      let sender = editing && selected ? selected : await createSender({ name: name.trim(), email: email.trim() });
      if (!editing) setAdding(true);
      onChange(sender.id); onSendersChanged([...senders.filter((entry) => entry.id !== sender.id), sender]);
      if (independent && password) sender = await configureSenderSmtp(sender.id, { username: username.trim(), password });
      sender = await configureSenderLimits(sender.id, { maxEmailsPerHour, minDelayMs });
      onSendersChanged([...senders.filter((entry) => entry.id !== sender.id), sender]);
      onSendersChanged(await listSenders());
      setAdding(false); setEditing(false); setName(''); setEmail(''); setUsername('');
    } catch (failure: unknown) {
      const apiError = failure as { response?: { data?: { error?: string } } };
      setError(apiError.response?.data?.error || 'Sender may have been saved, but configuration or refresh failed. Retry to finish setup.');
    } finally { setPassword(''); setBusy(false); }
  };
  return <div className={`sender-picker ${compact ? 'sender-picker-compact' : ''}`}>
    <label htmlFor="compose-sender" className="mb-2 block text-sm text-slate-700">{compact ? 'From' : 'Sender'}</label>
    {!senders.length && <p className="text-sm text-muted" role="status">No senders yet. Add your first sender to schedule emails.</p>}
    <select aria-label="Sender" id="compose-sender" className="field" value={value} disabled={disabled || busy} onChange={(event) => { onChange(event.target.value); setEditing(false); setPassword(''); }}>
      <option value="">Select a sender</option>
      {senders.map((sender) => <option key={sender.id} value={sender.id} aria-label={`${sender.name} · ${sender.email}`}>{compact ? sender.email : `${sender.name} · ${sender.email}`}</option>)}
    </select>
    {compact && <button type="button" className="sender-options-toggle" disabled={disabled || busy} aria-expanded={optionsOpen} onClick={() => setOptionsOpen(!optionsOpen)}>Sender options</button>}
    <div className="sender-management" hidden={compact && !optionsOpen && senders.length > 0}>
    {selected && <p className="text-xs text-muted">{selected.smtpMode === 'account' ? 'Independent Ethereal account' : 'Environment SMTP compatibility account'}</p>}
    <div className="flex gap-4">
      <button type="button" className="text-xs font-medium text-aqua hover:underline" disabled={disabled || busy} onClick={() => { setAdding((current) => !current); setEditing(false); }}>{adding ? 'Hide sender form' : '＋ Add sender'}</button>
      {value && <button type="button" className="text-xs font-medium text-aqua hover:underline" disabled={disabled || busy} onClick={openSettings}>SMTP &amp; limits</button>}
    </div>
    {(adding || editing || !senders.length) && <fieldset disabled={disabled || busy} className="space-y-3 rounded-xl border border-line p-3">
      <legend className="px-1 text-sm">{editing ? 'Sender settings' : 'Add sender'}</legend>
      {!editing && <><div><label htmlFor="sender-name" className="mb-1 block text-xs text-muted">Sender name</label><input id="sender-name" className="field" maxLength={100} value={name} onChange={(event) => setName(event.target.value)} /></div>
      <div><label htmlFor="sender-email" className="mb-1 block text-xs text-muted">Sender email</label><input id="sender-email" className="field" type="email" maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} /></div></>}
      <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={independent} disabled={editing && selected?.smtpMode === 'account'} onChange={(event) => setIndependent(event.target.checked)} />Use an independent Ethereal SMTP account</label>
      {independent ? <><p className="text-xs text-muted">Only smtp.ethereal.email:587 with STARTTLS is supported. Saved passwords are never displayed. {editing && 'Leave both credential fields blank to keep the existing account.'}</p>
      <div><label htmlFor="smtp-username" className="mb-1 block text-xs text-muted">Ethereal username</label><input id="smtp-username" className="field" autoComplete="off" value={username} onChange={(event) => setUsername(event.target.value)} /></div>
      <div><label htmlFor="smtp-password" className="mb-1 block text-xs text-muted">Ethereal password</label><input id="smtp-password" className="field" type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} /></div></> : <p className="text-xs text-muted">Legacy sender identities share the configured Ethereal test SMTP account.</p>}
      <p className="text-xs text-muted">Deployment ceilings and campaign limits may reduce these sending limits.</p>
      <div><label htmlFor="sender-hourly" className="mb-1 block text-xs text-muted">Sender emails / hour</label><input id="sender-hourly" className="field" type="number" min="1" value={hourly} onChange={(event) => setHourly(event.target.value)} /></div>
      <div><label htmlFor="sender-delay" className="mb-1 block text-xs text-muted">Sender minimum delay (ms)</label><input id="sender-delay" className="field" type="number" min="0" value={delay} onChange={(event) => setDelay(event.target.value)} /></div>
      <button type="button" className="ghost" onClick={() => void save()}>{busy ? 'Saving sender…' : editing ? 'Save settings' : 'Save sender'}</button>
    </fieldset>}
    {error && <Notice>{error}</Notice>}
    </div>
  </div>;
}
