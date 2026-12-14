import { Navigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { apiBase } from '../services/api';
import { Notice, Spinner } from '../components/ui';
export function Login() {
  const { user, loading, error, reload } = useAuth(); const [params] = useSearchParams();
  if (user) return <Navigate to="/dashboard" replace/>;
  const messages: Record<string, string> = { unavailable: 'Google sign-in is not configured yet. Contact your workspace administrator.', invalid_state: 'This sign-in link expired or has already been used. Please try again.', denied: 'Google sign-in was cancelled. You can try again when ready.', failed: 'Google sign-in could not be completed. Please try again.', expired: 'Please sign in to access your workspace.' };
  return <main className="login-page"><section className="login-card" aria-labelledby="login-title"><a className="login-brand" href="/login">OutreachOS</a><h1 id="login-title">Login</h1><p className="login-caption">Your outreach, thoughtfully scheduled.</p>
    {loading ? <div className="login-loading"><Spinner/>Checking your session...</div> : <a className="google-button" href={`${apiBase}/api/auth/google`}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24"><path fill="#4285f4" d="M21.6 12.2c0-.7-.1-1.5-.2-2.2H12v4h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.8 3-4.3 3-7.3Z"/><path fill="#34a853" d="M12 22c2.7 0 5-.9 6.6-2.5L15.4 17c-.9.6-2 .9-3.4.9-2.6 0-4.8-1.8-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22Z"/><path fill="#fbbc05" d="M6.4 13.8a6 6 0 0 1 0-3.6V7.6H3.1a10 10 0 0 0 0 8.8l3.3-2.6Z"/><path fill="#ea4335" d="M12 6.1c1.5 0 2.8.5 3.8 1.5l2.9-2.8A9.6 9.6 0 0 0 12 2a10 10 0 0 0-8.9 5.6l3.3 2.6A6 6 0 0 1 12 6.1Z"/></svg>Login with Google</a>}
    {messages[params.get('auth') || ''] && <Notice tone="info">{messages[params.get('auth')!]}</Notice>}
    {error && <><Notice>{error}</Notice><button className="ghost" onClick={reload}>Retry connection</button></>}
    <div className="login-divider"><span>or sign in through email</span></div>
    <div className="login-email-preview" role="group" aria-label="Email login preview" aria-describedby="email-login-note">
      <input type="email" placeholder="Email ID" aria-label="Email ID" disabled/>
      <input type="password" placeholder="Password" aria-label="Password" disabled/>
      <button className="login-email-button" type="button" disabled>Login</button>
    </div>
    <p className="login-note" id="email-login-note">Email/password login coming soon.<br/>Use Google to sign in.</p>
  </section></main>;
}
