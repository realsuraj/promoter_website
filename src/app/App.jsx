import React, { useEffect, useState } from 'react';
import { Store, ShoppingCart, Package, Users, MapPin, Menu, LogOut, UserCircle, Lock, Eye, EyeOff, LayoutDashboard, Warehouse } from 'lucide-react';
import { login, logout, demo } from '../core/api.js';
import { modules } from '../features/modules.js';
import CrudPage from '../shared/CrudPage.jsx';
import SqlImport from '../features/SqlImport.jsx';
import AccessExport from '../features/AccessExport.jsx';
import AnalyticsDashboard from '../features/AnalyticsDashboard.jsx';
import InventoryPage from '../features/InventoryPage.jsx';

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
  return <main className="login"><section className="loginbox"><div className="loginbrand"><Store size={32} /> Kiosk Admin</div><div className="loginbody"><h1>Administrator sign in</h1><p>Sign in to manage kiosk operations.</p><form onSubmit={submit}><label>Username<div className="inputicon"><UserCircle /><input autoComplete="username" required value={username} onChange={event => setUsername(event.target.value)} placeholder="Enter username" /></div></label><label>Password<div className="inputicon"><Lock /><input autoComplete="current-password" required type={show ? 'text' : 'password'} value={password} onChange={event => setPassword(event.target.value)} placeholder="Enter password" /><button type="button" aria-label="Toggle password visibility" onClick={() => setShow(!show)}>{show ? <EyeOff /> : <Eye />}</button></div></label>{error && <p role="alert" className="error">{error}</p>}<button className="blue signin" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button></form>{demo && <div className="demobox">Demo mode · admin / demo1234<br />Local sample data only</div>}</div></section><small>Promoter Management System</small></main>;
}

export default function App() {
  const [user, setUser] = useState(null);
  const [active, setActive] = useState('dashboard');
  const [collapsed, setCollapsed] = useState(false);
  const [revision, setRevision] = useState(0);
  const [accessCandidate, setAccessCandidate] = useState(null);
  useEffect(() => {
    const sync = () => { const key = location.hash.slice(1); setActive(key === 'inventory' || (key && modules[key]) ? key : 'dashboard'); };
    sync(); window.addEventListener('hashchange', sync); return () => window.removeEventListener('hashchange', sync);
  }, []);
  if (!user) return <Login onLogin={setUser} />;
  return <div className={`shell ${collapsed ? 'collapsed' : ''}`}><aside><div className="brand"><Store /><span>Kiosk <strong>Admin</strong></span></div><div className="navlabel">MANAGEMENT</div><nav><a href="#dashboard" className={active === 'dashboard' ? 'active' : ''} title="Dashboard"><LayoutDashboard /><span>Dashboard</span></a>{Object.entries(modules).map(([key, module]) => { const Icon = icons[key]; return <React.Fragment key={key}>{key === 'products' && <a href="#inventory" className={active === 'inventory' ? 'active' : ''} title="Inventory"><Warehouse /><span>Inventory</span></a>}<a href={`#${key}`} className={active === key ? 'active' : ''} title={module.title}><Icon /><span>{module.title}</span></a></React.Fragment>; })}</nav></aside><div className="workspace"><header className="topbar"><button title="Toggle menu" aria-label="Toggle menu" onClick={() => setCollapsed(!collapsed)}><Menu /></button><div className="spacer" />{demo && <span className="demotag">Demo mode</span>}<UserCircle size={28} /><span>{user.name}</span><button title="Sign out" aria-label="Sign out" onClick={async () => { try { await logout(); } finally { setUser(null); } }}><LogOut /></button></header><main className="content">{active === 'dashboard' ? <AnalyticsDashboard revision={revision} /> : active === 'inventory' ? <InventoryPage key={`inventory-${revision}`} /> : <>{['sales', 'presence'].includes(active) && <SqlImport onImported={() => setRevision(value => value + 1)} />}<CrudPage key={`${active}-${revision}`} config={modules[active]} onExportAccess={active === 'promoters' && !demo ? setAccessCandidate : undefined} />{active === 'promoters' && accessCandidate && <AccessExport key={`${accessCandidate.id}-${revision}`} candidate={accessCandidate} revision={revision} onClose={() => setAccessCandidate(null)} />}</>}</main><div className="appfooter">Kiosk Admin · Promoter Management System</div></div></div>;
}
