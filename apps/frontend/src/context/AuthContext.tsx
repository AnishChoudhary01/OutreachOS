import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { getMe, logout as apiLogout, isCancelled } from '../services/api';
import type { User } from '../types';
type AuthValue = { user: User | null; loading: boolean; error: string | null; reload: () => void; logout: () => Promise<void> };
const AuthContext = createContext<AuthValue | undefined>(undefined);
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null); const [loading, setLoading] = useState(true); const [error, setError] = useState<string | null>(null); const [revision, setRevision] = useState(0);
  useEffect(() => { const controller = new AbortController(); setLoading(true); setError(null);
    getMe(controller.signal).then(setUser).catch((failure) => { if (isCancelled(failure)) return; setUser(null); if (failure?.response?.status !== 401) setError('The server is unavailable. Check your connection and try again.'); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [revision]);
  useEffect(() => { const expired = () => { setUser(null); setError(null); }; window.addEventListener('outreachos:unauthorized', expired); return () => window.removeEventListener('outreachos:unauthorized', expired); }, []);
  const logout = async () => { await apiLogout(); setUser(null); };
  return <AuthContext.Provider value={{ user, loading, error, reload: () => setRevision((value) => value + 1), logout }}>{children}</AuthContext.Provider>;
}
export function useAuth() { const value = useContext(AuthContext); if (!value) throw new Error('useAuth must be used inside AuthProvider'); return value; }
