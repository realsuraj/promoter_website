import React, { useEffect, useState } from 'react';
import { Store, ShoppingCart, Package, Users, MapPin, Menu, LogOut, UserCircle, Lock, Eye, EyeOff, LayoutDashboard, Warehouse, ShieldCheck, ClipboardList } from 'lucide-react';
import { login, logout, restoreSession } from '../core/api.js';
import { modules } from '../features/modules.js';
import CrudPage from '../shared/CrudPage.jsx';
import SqlImport from '../features/SqlImport.jsx';
import AccessExport from '../features/AccessExport.jsx';
import AnalyticsDashboard from '../features/AnalyticsDashboard.jsx';
import InventoryPage from '../features/InventoryPage.jsx';
import AdminsPage from '../features/AdminsPage.jsx';
import PresencePage from '../features/PresencePage.jsx';
import EventManagementPage from '../features/EventManagementPage.jsx';

const icons = { locations: MapPin, sales: ShoppingCart, products: Package, promoters: Users, presence: MapPin };

function Login({ onLogin }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault(); setBusy(true); setError('');
    try { onLogin(await login(username, password)); } catch (failure) { setError(failure.message); } finally { setBusy(false); }
  }
  return <main className="login"><section className="loginbox"><div className="loginbrand"><Store size={32} /> Kiosk Admin</div><div className="loginbody"><h1>Administrator sign in</h1><p>Sign in to manage kiosk operations.</p><form onSubmit={submit}><label>Username<div className="inputicon"><UserCircle /><input autoComplete="username" required value={username} onChange={event => setUsername(event.target.value)} placeholder="Enter username" /></div></label><label>Password<div className="inputicon"><Lock /><input autoComplete="current-password" required type={show ? 'text' : 'password'} value={password} onChange={event => setPassword(event.target.value)} placeholder="Enter password" /><button type="button" aria-label="Toggle password visibility" onClick={() => setShow(!show)}>{show ? <EyeOff /> : <Eye />}</button></div></label>{error && <p role="alert" className="error">{error}</p>}<button className="blue signin" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button></form></div></section><small>Promoter Management System</small></main>;
}

export default function App() {
  const [user, setUser] = useState(null);
  const [sessionLoading, setSessionLoading] = useState(true);
  const [sessionError, setSessionError] = useState('');
  const [sessionAttempt, setSessionAttempt] = useState(0);
  const [active, setActive] = useState('dashboard');
  const [collapsed, setCollapsed] = useState(false);
  const [revision, setRevision] = useState(0);
  const [accessCandidate, setAccessCandidate] = useState(null);
  useEffect(() => {
    let active = true;
    setSessionLoading(true);
    setSessionError('');
    restoreSession().then(restored => { if (active) setUser(restored); })
      .catch(() => { if (active) setSessionError('Unable to reconnect to the server. Your session has been kept.'); })
      .finally(() => { if (active) setSessionLoading(false); });
    const sync = event => {
      setUser(event.detail);
      setSessionError('');
      setAccessCandidate(null);
    };
    window.addEventListener('kiosk-session-changed', sync);
    return () => { active = false; window.removeEventListener('kiosk-session-changed', sync); };
  }, [sessionAttempt]);
  useEffect(() => {
    const sync = () => { const key = location.hash.slice(1); setActive(['inventory', 'admins', 'events'].includes(key) || Object.hasOwn(modules, key) ? key : 'dashboard'); };
    sync(); window.addEventListener('hashchange', sync); return () => window.removeEventListener('hashchange', sync);
  }, []);
  if (sessionLoading || (sessionError && !user)) return <main className="login"><section className="loginbox"><div className="loginbody">
    <h1>{sessionLoading ? 'Restoring your session…' : 'Connection unavailable'}</h1>
    {sessionError && <><p role="alert">{sessionError}</p><button className="blue" onClick={() => setSessionAttempt(value => value + 1)}>Retry connection</button></>}
  </div></section></main>;
  if (!user) return <Login onLogin={setUser} />;
  const isSuperAdmin = user.role === 'SUPER_ADMIN';
  const page = ['admins', 'events'].includes(active) && !isSuperAdmin ? 'dashboard' : active;
  const imported = () => setRevision(value => value + 1);
  return <div className={`shell ${collapsed ? 'collapsed' : ''}`}><aside><div className="brand"><Store /><span>Kiosk <strong>Admin</strong></span></div><div className="navlabel">MANAGEMENT</div><nav>{isSuperAdmin && <>
    <a href="#admins" className={page === 'admins' ? 'active' : ''} title="Admins"><ShieldCheck /><span>Admins</span></a>
    <a href="#events" className={page === 'events' ? 'active' : ''} title="Event Management"><ClipboardList /><span>Event Management</span></a>
  </>}<a href="#dashboard" className={page === 'dashboard' ? 'active' : ''} title="Dashboard"><LayoutDashboard /><span>Dashboard</span></a>{Object.entries(modules).map(([key, module]) => { const Icon = icons[key]; return <React.Fragment key={key}>{key === 'products' && <a href="#inventory" className={page === 'inventory' ? 'active' : ''} title="Inventory"><Warehouse /><span>Inventory</span></a>}<a href={`#${key}`} className={page === key ? 'active' : ''} title={module.title}><Icon /><span>{module.title}</span></a></React.Fragment>; })}</nav></aside><div className="workspace"><header className="topbar"><button title="Toggle menu" aria-label="Toggle menu" onClick={() => setCollapsed(!collapsed)}><Menu /></button><div className="spacer" /><UserCircle size={28} /><span>{user.name}</span>{user.role === 'SUPER_ADMIN' && <span className="admin-role super-admin-role">Super admin</span>}<button title="Sign out" aria-label="Sign out" onClick={async () => { try { await logout(); setSessionError(''); } catch { setSessionError('Unable to sign out. Reconnect and try again.'); } }}><LogOut /></button></header><main className="content">{sessionError && <p className="error" role="alert">{sessionError}</p>}{page === 'dashboard' ? <AnalyticsDashboard revision={revision} /> : page === 'admins' ? <AdminsPage /> : page === 'events' ? <EventManagementPage onImported={imported} /> : page === 'presence' ? <PresencePage /> : page === 'inventory' ? <InventoryPage key={`inventory-${revision}`} /> : <>{page === 'sales' && <SqlImport onImported={imported} />}<CrudPage key={`${page}-${revision}`} config={modules[page]} onExportAccess={page === 'promoters' ? setAccessCandidate : undefined} />{page === 'promoters' && accessCandidate && <AccessExport key={`${accessCandidate.id}-${revision}`} candidate={accessCandidate} revision={revision} onClose={() => setAccessCandidate(null)} />}</>}</main><div className="appfooter">Kiosk Admin · Promoter Management System</div></div></div>;
}
