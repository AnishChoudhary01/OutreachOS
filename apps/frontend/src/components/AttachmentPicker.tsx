import { useEffect, useRef, useState } from 'react';
import { apiBase, attachmentMetadata, attachmentPreview, isCancelled, removeAttachment, uploadAttachment } from '../services/api';
import type { Attachment } from '../types';
import { Icon } from './Icon';
import { Notice } from './ui';

export function AttachmentPicker({ value, onChange, disabled, onBusyChange }: { value: string[]; onChange: (ids: string[]) => void; disabled: boolean; onBusyChange: (busy: boolean) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<Attachment[]>([]);
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const [error, setError] = useState('');
  const key = value.join(',');
  useEffect(() => {
    const controller = new AbortController(); const urls: string[] = [];
    setItems([]); setPreviews({});
    void Promise.all(value.map(async (id) => {
      const item = await attachmentMetadata(id, controller.signal);
      let preview: string | undefined;
      if (['image/png','image/jpeg','image/gif'].includes(item.contentType)) {
        const blob = await attachmentPreview(id, controller.signal);
        if (!controller.signal.aborted) { preview = URL.createObjectURL(blob); urls.push(preview); }
      }
      return { item, preview };
    })).then((rows) => {
      if (controller.signal.aborted) return;
      setItems(rows.map((r) => r.item));
      setPreviews(Object.fromEntries(rows.filter((r) => r.preview).map((r) => [r.item.id, r.preview!])));
    }).catch((e) => { if (!isCancelled(e) && !controller.signal.aborted) setError('Unable to load attachments. Reopen Compose or remove and upload them again.'); });
    return () => { controller.abort(); urls.forEach((url) => URL.revokeObjectURL(url)); };
  }, [key]);
  const choose = async (files: File[]) => {
    if (inFlight.current || disabled) return;
    setError('');
    if (files.length + value.length > 5 || files.some((f) => f.size < 1 || f.size > 5 * 1024 * 1024) || files.reduce((sum, f) => sum + f.size, items.reduce((sum, a) => sum + a.size, 0)) > 10 * 1024 * 1024) { setError('Choose up to 5 files: 5 MB each and 10 MB combined. Empty files are not supported.'); return; }
    inFlight.current = true; setBusy(true); onBusyChange(true);
    const uploaded: string[] = [];
    try { for (const file of files) uploaded.push((await uploadAttachment(file)).id); }
    catch (e: any) { setError(e?.response?.data?.error || 'Attachment upload failed. Successfully uploaded files are retained below.'); }
    finally { if (uploaded.length) onChange([...value, ...uploaded]); inFlight.current = false; setBusy(false); onBusyChange(false); }
  };
  const remove = async (id: string) => {
    if (disabled || inFlight.current) return;
    onChange(value.filter((entry) => entry !== id));
    try { await removeAttachment(id); }
    catch (e: any) { if (e?.response?.status !== 409) setError('Removed from this draft; the stored upload could not be removed.'); }
  };
  return <section className="compose-attachments" aria-label="Attachments">
    <input id="compose-attachments" ref={input} type="file" aria-label="Choose attachments" accept=".png,.jpg,.jpeg,.gif,.pdf,.txt,.csv" multiple hidden disabled={disabled || busy} onChange={(event) => { const files = Array.from(event.target.files || []); event.target.value = ''; void choose(files); }}/>
    <button type="button" className="attach-button" disabled={disabled || busy || value.length >= 5} onClick={() => input.current?.click()}><Icon name="attach" size={17}/>{busy ? 'Uploading…' : 'Attach files'}{value.length > 0 && <span>({value.length}/5)</span>}</button>
    <span className="attachment-help">PNG, JPG, GIF, PDF, TXT or CSV · 5 MB/file · 10 MB total · unused uploads expire after 24h</span>
    {error && <Notice>{error}</Notice>}
    <div className="attachment-list">{value.map((id) => {
      const item = items.find((a) => a.id === id);
      return <article className="attachment-card" key={id}>
        {previews[id] && <img src={previews[id]} alt={item?.filename || 'Attachment preview'}/>}
        <div><a href={apiBase + '/api/attachments/' + encodeURIComponent(id)} download>{item?.filename || 'Loading attachment…'}</a><small>{item ? (item.size / 1024).toFixed(1) + ' KB' : 'Stored securely'}</small></div>
        <button type="button" className="icon-button" disabled={disabled || busy} onClick={() => void remove(id)} aria-label={'Remove attachment ' + (item?.filename || id)}><Icon name="close" size={14}/></button>
      </article>;
    })}</div>
  </section>;
}
