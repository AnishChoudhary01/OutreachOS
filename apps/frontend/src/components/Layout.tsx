import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { apiBase } from '../services/api';
import { Icon } from './Icon';
export function Layout({ children, tab, onTab, onCompose, onSettings, counts }: { children: ReactNode; tab: 'scheduled' | 'sent'; onTab: (tab: 'scheduled' | 'sent') => void; onCompose: () => void; onSettings: () => void; counts: { scheduled?: number; sent?: number } }) {
  const { user, logout } = useAuth(); const navigate = useNavigate(); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const leave = async () => { setBusy(true); try { await logout(); navigate('/login', { replace: true }); } catch { setError('Unable to sign out. Try again.'); } finally { setBusy(false); } };
  return <div className="workspace"><aside className="sidebar"><a href="/dashboard" className="wordmark" aria-label="OutreachOS home">OUTREACH<span>OS</span></a>
    <div className="profile"><div className="avatar">{user?.avatarUrl ? <img src={user.avatarUrl} alt="" referrerPolicy="no-referrer"/> : user?.name?.[0]?.toUpperCase()}</div><div className="profile-text"><strong>{user?.name}</strong><span title={user?.email}>{user?.email}</span></div><Icon name="chevron" size={14}/></div>
    <button className="compose-button" onClick={onCompose}>Compose</button>
    <p className="nav-label">CORE</p><nav aria-label="Email folders">{(['scheduled', 'sent'] as const).map((folder) => <FolderNavigation key={folder} folder={folder} selected={tab === folder} count={counts[folder]} onSelect={() => onTab(folder)}/>)}</nav>
    <div className="sidebar-bottom"><button className="nav-item" onClick={onSettings}><Icon name="settings" size={16}/><span>Workspace settings</span></button>
      {user?.isAdmin && <a className="nav-item" href={`${apiBase}/admin/queues`} target="_blank" rel="noreferrer"><Icon name="monitor" size={16}/><span>Queue monitor</span></a>}
      <button className="nav-item" disabled={busy} onClick={() => void leave()}><Icon name="logout" size={16}/><span>{busy ? 'Signing out...' : 'Log out'}</span></button>{error && <p role="alert" className="error-text">{error}</p>}
    </div></aside><main className="mail-main">{children}</main></div>;
}

function FolderNavigation({ folder, selected, count, onSelect }: { folder: 'scheduled' | 'sent'; selected: boolean; count?: number; onSelect: () => void }) {
  return <button className={`nav-item folder-navigation ${selected ? 'selected' : ''}`} aria-current={selected ? 'page' : undefined} onClick={onSelect}><span className="folder-label"><Icon name={folder === 'scheduled' ? 'clock' : 'send'} size={17}/><span>{folder === 'scheduled' ? 'Scheduled' : 'Sent'}</span></span><span className="nav-count">{count?.toLocaleString() ?? '-'}</span></button>;
}
