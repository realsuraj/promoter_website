import React, { useEffect, useState } from 'react';
import { Store, ShoppingCart, Package, Users, MapPin, PanelLeftClose, PanelLeftOpen, LogOut, UserCircle, Lock, Eye, EyeOff, LayoutDashboard, Warehouse, ShieldCheck, ClipboardList, ChevronDown, ScanLine, Moon, Sun, Images, DatabaseBackup, Settings, ChartNoAxesCombined } from 'lucide-react';
import { login, logout, restoreSession } from '../core/api.js';
import { modules } from '../features/modules.js';
import CrudPage from '../shared/CrudPage.jsx';
import SqlImport from '../features/SqlImport.jsx';
import AccessExport from '../features/AccessExport.jsx';
import AnalyticsDashboard from '../features/AnalyticsDashboard.jsx';
import InventoryPage from '../features/InventoryPage.jsx';
import InventoryManagementPage from '../features/InventoryManagementPage.jsx';
import PromoterManagerDashboard from '../features/PromoterManagerDashboard.jsx';
import AdminsPage from '../features/AdminsPage.jsx';
import PresencePage from '../features/PresencePage.jsx';
import PromoterPhotosPage from '../features/PromoterPhotosPage.jsx';
import EventManagementPage from '../features/EventManagementPage.jsx';
import BackupPage from '../features/BackupPage.jsx';
import SettingsPage from '../features/SettingsPage.jsx';
import FinancePage from '../features/FinancePage.jsx';
import useTheme from './useTheme.js';

const icons = { locations: MapPin, sales: ShoppingCart, products: Package, promoters: Users, presence: ScanLine };
const inventoryViews = { inventory: 'back-office', 'inventory-back-office': 'back-office', 'inventory-kiosk': 'kiosk' };
const compactSidebarQuery = '(max-width: 760px)';
const superAdminPages = ['admins', 'events', 'backup', 'settings', 'inventory-management'];

function NavLink({ page, value, icon: Icon, children }) {
  const current = page === value;
  return <a href={`#${value}`} className={current ? 'active' : undefined}
    aria-current={current ? 'page' : undefined} title={children}>
    <Icon aria-hidden="true" /><span>{children}</span>
  </a>;
}

function InventoryMenu({ view, collapsed }) {
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    if (collapsed) setExpanded(false);
    else if (view) setExpanded(true);
  }, [view, collapsed]);

  return <div className="inventory-nav" onKeyDown={event => {
    if (event.key === 'Escape' && expanded) {
      setExpanded(false);
      event.currentTarget.querySelector('button').focus();
    }
  }}>
    <button type="button" className={`inventory-nav-toggle${view ? ' active' : ''}`} title="Inventory"
      aria-label="Inventory" aria-expanded={expanded} aria-controls="inventory-nav-links"
      onClick={() => setExpanded(open => !open)}>
      <Warehouse /><span>Inventory</span><ChevronDown className="inventory-nav-chevron" />
    </button>
    <div id="inventory-nav-links" className="inventory-nav-links" hidden={!expanded}>
      <a href="#inventory-back-office" title="Back-office inventory" aria-current={view === 'back-office' ? 'page' : undefined}
        className={view === 'back-office' ? 'active' : ''} onClick={() => { if (collapsed) setExpanded(false); }}>
        <Package /><span>Back-office inventory</span>
      </a>
      <a href="#inventory-kiosk" title="Kiosk inventory" aria-current={view === 'kiosk' ? 'page' : undefined}
        className={view === 'kiosk' ? 'active' : ''} onClick={() => { if (collapsed) setExpanded(false); }}>
        <Store /><span>Kiosk inventory</span>
      </a>
    </div>
  </div>;
}

function ThemeSwitch({ theme, toggleTheme }) {
  const dark = theme === 'dark';
  return <button type="button" className="theme-switch" role="switch" aria-label="Dark mode"
    aria-checked={dark} title={dark ? 'Switch to light mode' : 'Switch to dark mode'} onClick={toggleTheme}>
    {dark ? <Moon aria-hidden="true" /> : <Sun aria-hidden="true" />}
    <span className="theme-label">Dark mode</span>
    <span className="theme-track" aria-hidden="true" />
  </button>;
}

function Login({ onLogin, themeSwitch }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault(); setBusy(true); setError('');
    try { onLogin(await login(username, password)); } catch (failure) { setError(failure.message); } finally { setBusy(false); }
  }
  return <main className="login">
    <section className="loginbox">
      <div className="loginbrand">
        <span className="brand-mark"><Store aria-hidden="true" /></span>
        <span className="brand-name">UDI Management</span>
        {themeSwitch}
      </div>
      <div className="loginbody">
        <h1>Administrator sign in</h1>
        <p>Sign in to manage kiosk operations.</p>
        <form onSubmit={submit}>
          <label>Username<div className="inputicon"><UserCircle /><input autoComplete="username" required
            value={username} onChange={event => setUsername(event.target.value)} placeholder="Enter username" /></div></label>
          <label>Password<div className="inputicon"><Lock /><input autoComplete="current-password" required
            type={show ? 'text' : 'password'} value={password} onChange={event => setPassword(event.target.value)} placeholder="Enter password" />
            <button type="button" aria-label="Toggle password visibility" aria-pressed={show}
              onClick={() => setShow(!show)}>{show ? <EyeOff /> : <Eye />}</button></div></label>
          {error && <p role="alert" className="error">{error}</p>}
          <button className="blue signin" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        </form>
      </div>
    </section>
    <small>Promoter Management System</small>
  </main>;
}

export default function App() {
  const { theme, toggleTheme } = useTheme();
  const [user, setUser] = useState(null);
  const [sessionLoading, setSessionLoading] = useState(true);
  const [sessionError, setSessionError] = useState('');
  const [sessionAttempt, setSessionAttempt] = useState(0);
  const [active, setActive] = useState('dashboard');
  const [collapsed, setCollapsed] = useState(() => window.matchMedia(compactSidebarQuery).matches);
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
    const sync = () => {
      const key = location.hash.slice(1);
      setActive(superAdminPages.includes(key) || key === 'finance' || key === 'promoter-photos' || Object.hasOwn(inventoryViews, key) || Object.hasOwn(modules, key) ? key : 'dashboard');
    };
    sync(); window.addEventListener('hashchange', sync); return () => window.removeEventListener('hashchange', sync);
  }, []);
  useEffect(() => {
    const compact = window.matchMedia(compactSidebarQuery);
    const sync = event => setCollapsed(event.matches);
    compact.addEventListener('change', sync);
    return () => compact.removeEventListener('change', sync);
  }, []);
  if (sessionLoading || (sessionError && !user)) return <main className="login"><section className="loginbox"><div className="loginbody">
    <h1>{sessionLoading ? 'Restoring your session…' : 'Connection unavailable'}</h1>
    {sessionError && <><p role="alert">{sessionError}</p><button className="blue" onClick={() => setSessionAttempt(value => value + 1)}>Retry connection</button></>}
  </div></section></main>;
  const themeSwitch = <ThemeSwitch theme={theme} toggleTheme={toggleTheme} />;
  if (!user) return <Login onLogin={account => {
    setUser(account);
    if (['PROMOTER_MANAGER', 'INVENTORY_MANAGER'].includes(account.role)) {
      setActive('dashboard');
      window.location.hash = 'dashboard';
    }
  }} themeSwitch={themeSwitch} />;
  const isSuperAdmin = user.role === 'SUPER_ADMIN';
  const isPromoterManager = user.role === 'PROMOTER_MANAGER';
  const isInventoryManager = user.role === 'INVENTORY_MANAGER';
  const isFinance = user.role === 'FINANCE';
  const canUseFinance = isFinance || isSuperAdmin || user.role === 'ADMIN';
  const managerPages = isFinance ? ['finance'] : isPromoterManager ? ['dashboard', 'promoters', 'presence', 'promoter-photos'] :
    isInventoryManager ? ['dashboard', 'inventory-back-office', 'inventory-kiosk', 'inventory', 'products'] : null;
  const page = managerPages ? (managerPages.includes(active) ? active : managerPages[0]) :
    ((superAdminPages.includes(active) && !isSuperAdmin) || (active === 'finance' && !canUseFinance)) ? 'dashboard' : active;
  const inventoryView = inventoryViews[page];
  const imported = () => setRevision(value => value + 1);
  const sidebarAction = collapsed ? 'Expand sidebar' : 'Collapse sidebar';
  return <div className={`shell${collapsed ? ' collapsed' : ''}`}>
    <aside className="sidebar">
      <div className="sidebar-header">
        <span className="sidebar-title">{isFinance ? 'Finance' : isPromoterManager ? 'Promoter Manager' : isInventoryManager ? 'Inventory Manager' : 'UDI Management'}</span>
        <button type="button" className="sidebar-toggle" title={sidebarAction} aria-label={sidebarAction}
          aria-expanded={!collapsed} aria-controls="admin-navigation" onClick={() => setCollapsed(value => !value)}>
          {collapsed ? <PanelLeftOpen aria-hidden="true" /> : <PanelLeftClose aria-hidden="true" />}
        </button>
      </div>
      <nav id="admin-navigation" aria-label="Admin navigation" onClick={event => {
        if (event.target.closest('a') && window.matchMedia(compactSidebarQuery).matches) setCollapsed(true);
      }}>
        <div className="navlabel">Workspace</div>
        {!isFinance && <NavLink page={page} value="dashboard" icon={LayoutDashboard}>Dashboard</NavLink>}
        {canUseFinance && <NavLink page={page} value="finance" icon={ChartNoAxesCombined}>Finance</NavLink>}
        {!isFinance && <div className="navlabel">Operations</div>}
        {Object.entries(modules).filter(([key]) => !managerPages || managerPages.includes(key)).map(([key, module]) =>
          <React.Fragment key={key}>
            {key === 'products' && <InventoryMenu view={inventoryView} collapsed={collapsed} />}
            <NavLink page={page} value={key} icon={icons[key]}>{module.title}</NavLink>
          </React.Fragment>
        )}
        {!isFinance && !isInventoryManager && <NavLink page={page} value="promoter-photos" icon={Images}>Promoter Photos</NavLink>}
        {isSuperAdmin && <>
          <div className="navlabel">Administration</div>
          <NavLink page={page} value="inventory-management" icon={ChartNoAxesCombined}>Inventory Management</NavLink>
          <NavLink page={page} value="admins" icon={ShieldCheck}>Admins</NavLink>
          <NavLink page={page} value="events" icon={ClipboardList}>Event Management</NavLink>
          <NavLink page={page} value="backup" icon={DatabaseBackup}>Backup</NavLink>
          <NavLink page={page} value="settings" icon={Settings}>Settings</NavLink>
        </>}
      </nav>
      <footer className="sidebar-footer">
        {themeSwitch}
        <button type="button" className="sidebar-signout" title="Sign out" aria-label="Sign out" onClick={async () => {
          try { await logout(); setSessionError(''); } catch { setSessionError('Unable to sign out. Reconnect and try again.'); }
        }}><LogOut aria-hidden="true" /><span>Sign out</span></button>
      </footer>
    </aside>
    <main className="content">
      {sessionError && <p className="error" role="alert">{sessionError}</p>}
      {page === 'finance' ? <FinancePage key={user.id} /> : page === 'dashboard' ? (isPromoterManager ? <PromoterManagerDashboard key={user.id} /> :
        isInventoryManager ? <InventoryManagementPage key={user.id} managerView /> : <AnalyticsDashboard revision={revision} />) :
        page === 'admins' ? <AdminsPage /> :
        page === 'inventory-management' ? <InventoryManagementPage key={user.id} /> :
        page === 'backup' ? <BackupPage key={user.id} /> :
        page === 'settings' ? <SettingsPage key={user.id} /> :
        page === 'events' ? <EventManagementPage onImported={imported} /> :
        page === 'presence' ? <PresencePage /> :
        page === 'promoter-photos' ? <PromoterPhotosPage /> :
        inventoryView ? <InventoryPage key={`inventory-${revision}`} view={inventoryView} /> : <>
          <div className="pagehead"><h1>{modules[page].title}</h1></div>
          {page === 'sales' && <SqlImport onImported={imported} />}
          <CrudPage key={`${page}-${revision}`} config={modules[page]}
            onExportAccess={page === 'promoters' ? setAccessCandidate : undefined} />
          {page === 'promoters' && accessCandidate && <AccessExport key={`${accessCandidate.id}-${revision}`} candidate={accessCandidate} revision={revision} onClose={() => setAccessCandidate(null)} />}
        </>}
    </main>
  </div>;
}
