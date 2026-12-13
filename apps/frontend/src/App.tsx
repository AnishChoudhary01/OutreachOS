import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import { Login } from './pages/Login';
import { Spinner } from './components/ui';
const Dashboard = lazy(() => import('./pages/Dashboard').then((module) => ({ default: module.Dashboard })));
function Protected() {
  const { user, loading, error, reload } = useAuth();
  if (loading) return <div className="page-state"><Spinner/><p>Checking your session…</p></div>;
  if (error) return <div className="page-state"><h1>Unable to connect</h1><p>{error}</p><button className="primary" onClick={reload}>Try again</button></div>;
  return user ? <Suspense fallback={<div className="page-state"><Spinner/></div>}><Dashboard/></Suspense> : <Navigate to="/login?auth=expired" replace/>;
}
export function App() { return <Routes><Route path="/login" element={<Login/>}/><Route path="/dashboard" element={<Protected/>}/><Route path="*" element={<Navigate to="/dashboard" replace/>}/></Routes>; }
