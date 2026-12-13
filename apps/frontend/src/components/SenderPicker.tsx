import { useState } from 'react';
import { createSender, listSenders } from '../services/api';
import type { Sender } from '../types';
import { Notice } from './ui';

export function SenderPicker({ senders, value, onChange, onSendersChanged, disabled = false }: {
  senders: Sender[];
  value: string;
  onChange: (id: string) => void;
  onSendersChanged: (senders: Sender[]) => void;
  disabled?: boolean;
}) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    if (!name.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter a sender name and valid email address.');
      return;
    }
    setBusy(true);
    setError(null);
    let created: Sender | undefined;
    try {
      created = await createSender({ name: name.trim(), email: email.trim() });
      // Keep the successful creation usable even if the refresh request fails.
      const merged = [...senders.filter((sender) => sender.id !== created!.id), created];
      onSendersChanged(merged);
      onChange(created.id);
      const refreshed = await listSenders();
      onSendersChanged(refreshed);
      setAdding(false);
      setName('');
      setEmail('');
    } catch (failure: unknown) {
      const apiError = failure as { response?: { data?: { error?: string } } };
      setError(created ? 'Sender saved, but the list could not refresh. It is available for this email; retry to refresh.' : apiError.response?.data?.error || 'Could not save sender. Please try again.');
    } finally { setBusy(false); }
  };

  return <div className="space-y-3">
    <label htmlFor="compose-sender" className="mb-2 block text-sm text-slate-300">Sender</label>
    {!senders.length && <p className="text-sm text-muted" role="status">No senders yet. Add your first sender to schedule emails.</p>}
    <select id="compose-sender" className="field" value={value} disabled={disabled || busy} onChange={(event) => onChange(event.target.value)}>
      <option value="">Select a sender</option>
      {senders.map((sender) => <option key={sender.id} value={sender.id}>{sender.name} · {sender.email}</option>)}
    </select>
    <button type="button" className="text-xs font-medium text-aqua hover:underline" disabled={disabled || busy} onClick={() => setAdding((current) => !current)}>{adding ? 'Hide sender form' : '＋ Add sender'}</button>
    {(adding || !senders.length) && <fieldset disabled={disabled || busy} className="space-y-3 rounded-xl border border-line p-3">
      <legend className="px-1 text-sm">Add sender</legend>
      <p className="text-xs text-muted">Sender identities share the configured Ethereal test SMTP account.</p>
      <div><label htmlFor="sender-name" className="mb-1 block text-xs text-muted">Sender name</label><input id="sender-name" className="field" maxLength={100} value={name} onChange={(event) => setName(event.target.value)} /></div>
      <div><label htmlFor="sender-email" className="mb-1 block text-xs text-muted">Sender email</label><input id="sender-email" className="field" type="email" maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} /></div>
      <button type="button" className="ghost" onClick={() => void save()}>{busy ? 'Saving sender…' : 'Save sender'}</button>
    </fieldset>}
    {error && <Notice>{error}</Notice>}
  </div>;
}
