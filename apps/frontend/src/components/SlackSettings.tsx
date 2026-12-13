import { useEffect, useState } from 'react';
import { apiBase, slackConnections, disconnectSlack, configureSlackChannel, isCancelled } from '../services/api';
import type { SlackConnection } from '../types';
export function SlackSettings() {
  const [connections, setConnections] = useState<SlackConnection[]>([]);
  const [error, setError] = useState(''); const [loading, setLoading] = useState(true);
  const [channels, setChannels] = useState<Record<string, string>>({}); const [busy, setBusy] = useState(false);
  const reload = async (signal?: AbortSignal) => { const rows = await slackConnections(signal); setConnections(rows); setChannels(Object.fromEntries(rows.map((r) => [r.id, r.channelId || '']))); };
  useEffect(() => { const controller = new AbortController(); const result = new URLSearchParams(window.location.search).get('slack'); if (result === 'unavailable') setError('Slack OAuth is not configured yet. Contact your workspace administrator.'); if (result === 'failed' || result === 'denied') setError('Slack authorization was not completed. Reconnect to try again.'); void reload(controller.signal).catch((failure) => { if (!isCancelled(failure)) setError('Unable to load Slack connection status.'); }).finally(() => { if (!controller.signal.aborted) setLoading(false); }); return () => controller.abort(); }, []);
  const change = async (row: SlackConnection, disconnect = false) => {
    setBusy(true); setError('');
    try { if (disconnect) await disconnectSlack(row.id); else await configureSlackChannel(row.id, channels[row.id]); await reload(); }
    catch { setError(disconnect ? 'Unable to disconnect Slack.' : 'Unable to save channel. Enter a Slack channel ID beginning with C or G and invite the app to that channel.'); }
    finally { setBusy(false); }
  };
  return <div className="surface p-5"><p className="text-xs uppercase tracking-widest text-slate-500">Slack alerts</p><h2 className="mt-1 font-medium">Sending limits</h2>
    {loading && <p className="mt-3 text-sm text-muted">Loading connections…</p>}
    {!loading && !connections.length && <p className="mt-3 text-sm text-muted">Connect a workspace and choose a channel for sender hourly-limit alerts.</p>}
    {connections.map((row) => <div key={row.id} className="mt-4 space-y-2 rounded-xl bg-slate-50 p-3 text-sm">
      <p>{row.teamName || row.teamId} · {row.active ? row.channelId ? 'Connected' : 'Channel required' : 'Disconnected'}</p>
      {row.lastError && <p className="text-xs text-red-700">Reconnect or check channel permissions ({row.lastError}).</p>}
      {row.active && <><input className="field w-full" aria-label={`Slack channel for ${row.teamName || row.teamId}`} placeholder="Channel ID, e.g. C0123456789" value={channels[row.id] || ''} onChange={(e) => setChannels((old) => ({ ...old, [row.id]: e.target.value.trim() }))}/>
        <div className="flex justify-between"><button disabled={busy} className="text-aqua" onClick={() => void change(row)}>Save channel</button><button disabled={busy} className="text-red-700" onClick={() => void change(row, true)}>Disconnect</button></div></>}
    </div>)}
    {error && <p role="alert" className="mt-3 text-xs text-red-700">{error}</p>}
    <a href={`${apiBase}/api/auth/slack`} className="mt-4 block text-center text-sm font-medium text-aqua hover:underline">{connections.length ? 'Reconnect Slack' : 'Connect Slack →'}</a>
    <p className="mt-2 text-xs text-muted">Use a channel in the connected workspace and invite the app. New connections replace the active workspace.</p>
  </div>;
}
