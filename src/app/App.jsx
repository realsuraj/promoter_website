import React, { useEffect, useState } from 'react';
import { channels, trackerLink, trackerScope, zones } from '../features/fieldCalendar.js';
import {
  Boxes, BriefcaseBusiness, CalendarCheck, ChevronDown, ClipboardCheck,
  DatabaseBackup, Eye, EyeOff, FileChartColumn, History, Images, LayoutDashboard, Lock,
  LogOut, MapPin, MessageSquareWarning, Moon, Package, PanelLeftClose, PanelLeftOpen,
  ReceiptIndianRupee, Route, Settings, ShieldCheck, SlidersHorizontal, Store, Sun,
  UserCircle, UsersRound, Warehouse, ChartNoAxesCombined,
} from 'lucide-react';
import { login, logout, restoreSession } from '../core/api.js';
import { modules } from '../features/modules.js';
import CrudPage from '../shared/CrudPage.jsx';
import SqlImport from '../features/SqlImport.jsx';
import AccessExport from '../features/AccessExport.jsx';
const AnalyticsDashboard = React.lazy(() => import('../features/AnalyticsDashboard.jsx'));
import InventoryPage from '../features/InventoryPage.jsx';
import InventoryManagementPage from '../features/InventoryManagementPage.jsx';
import PromoterManagerDashboard from '../features/PromoterManagerDashboard.jsx';
import AdminsPage from '../features/AdminsPage.jsx';
import PresencePage from '../features/PresencePage.jsx';
const PromoterIssues = React.lazy(() => import('../features/PromoterIssues.jsx'));
import PromoterPhotosPage from '../features/PromoterPhotosPage.jsx';
import EventManagementPage from '../features/EventManagementPage.jsx';
import BackupPage from '../features/BackupPage.jsx';
import SettingsPage from '../features/SettingsPage.jsx';
import FinancePage from '../features/FinancePage.jsx';
import IncentivesPage from '../features/IncentivesPage.jsx';
import { FieldOpsDashboard } from '../features/WorkspaceDashboards.jsx';
import { businessDateKey } from '../core/businessTime.js';
import { titles as trackers } from '../features/fieldCalendar.js';
import useTheme from './useTheme.js';

const icons = { locations: MapPin, sales: ReceiptIndianRupee, products: Package, presence: BriefcaseBusiness };
const inventoryViews = { inventory: 'back-office', 'inventory-back-office': 'back-office', 'inventory-kiosk': 'kiosk' };
const compactSidebarQuery = '(max-width: 760px)';
const superAdminPages = ['users', 'field-users', 'admins', 'events', 'backup', 'settings', 'inventory-management', 'incentives'];
const FieldTrackers = React.lazy(() => import('../features/FieldTrackers.jsx'));
const financePages = ['finance', 'finance-dashboard'];
const fieldPages = ['field-dashboard', ...Object.keys(trackers)];
const sharedPages = ['admins', 'settings', 'events', 'backup', 'users', 'field-users'];
const workspaceForPage = page => fieldPages.includes(page) || page === 'field-users' ? 'field_ops' : financePages.includes(page) ? 'finance' : 'operations';
const employerSections = [
  ['presence', 'Attendance', CalendarCheck],
  ['promoters', 'Promoters', UsersRound],
  ['promoter-photos', 'Photos', Images],
  ['promoter-issues', 'Issues', MessageSquareWarning],
];
const settingsSections = [
  ['settings', 'General', SlidersHorizontal],
  ['events', 'Event Management', History],
  ['backup', 'Backup', DatabaseBackup],
];

function NavLink({ page, value, icon: Icon, children }) {
  const current = page === value;
  return <a href={`#${value}`} className={current ? 'active' : undefined}
    aria-current={current ? 'page' : undefined} title={children}>
    <Icon aria-hidden="true" /><span>{children}</span>
  </a>;
}

function SectionNavigation({ label, page, sections }) {
  return <nav className="section-navigation" aria-label={label}>
    {sections.map(([value, title, icon]) =>
      <NavLink key={value} page={page} value={value} icon={icon}>{title}</NavLink>)}
  </nav>;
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
      <Boxes aria-hidden="true" /><span>Inventory</span><ChevronDown className="inventory-nav-chevron" aria-hidden="true" />
    </button>
    <div id="inventory-nav-links" className="inventory-nav-links" hidden={!expanded}>
      <a href="#inventory-back-office" title="Back-office inventory" aria-current={view === 'back-office' ? 'page' : undefined}
        className={view === 'back-office' ? 'active' : ''} onClick={() => { if (collapsed) setExpanded(false); }}>
        <Warehouse aria-hidden="true" /><span>Back-office inventory</span>
      </a>
      <a href="#inventory-kiosk" title="Store inventory" aria-current={view === 'kiosk' ? 'page' : undefined}
        className={view === 'kiosk' ? 'active' : ''} onClick={() => { if (collapsed) setExpanded(false); }}>
        <Store aria-hidden="true" /><span>Store inventory</span>
      </a>
    </div>
  </div>;
}

function TrackerMenu({tracker,current,scope,collapsed,expandSidebar}) {
  const travel = tracker === 'travel';
  const title = travel ? 'ASM Travel' : 'Store Visibility';
  const Icon = travel ? Route : Eye;
  const linksId = tracker + '-nav-links';
  const [expanded,setExpanded] = useState(current);
  const [openChannel,setOpenChannel] = useState(scope.channel);
  useEffect(() => {
    if (current) setExpanded(true);
    if (channels.includes(scope.channel)) setOpenChannel(scope.channel);
  }, [current, scope.channel]);

  function link(label, channel = '', zone = '') {
    const selected = current && (scope.channel ?? '') === channel && scope.zone === zone;
    return <a key={label} href={trackerLink(tracker,{channel,zone})} className={selected ? 'active' : undefined}
      aria-current={selected ? 'page' : undefined}>{label}</a>;
  }

  return <div>
    <button type="button" className={`inventory-nav-toggle${current ? ' active' : ''}`}
      aria-label={title} title={title}
      aria-expanded={expanded && !collapsed} aria-controls={linksId}
      onClick={() => {
        if (!current) {
          window.location.hash = trackerLink(tracker);
          if (collapsed) expandSidebar();
          setExpanded(true);
        } else if (collapsed) { expandSidebar(); setExpanded(true); }
        else setExpanded(value => !value);
      }}>
      <Icon aria-hidden="true" /><span>{title}</span>
      <ChevronDown className="inventory-nav-chevron" aria-hidden="true" />
    </button>
    <div id={linksId} className="inventory-nav-links tracker-nav-links" hidden={!expanded || collapsed}>
      {travel ? <>
        {link('All zones')}
        {zones.map(zone => link(zone,'',zone))}
      </> : <>
        {link('All store visibility')}
        {channels.map(channel => {
          const open = openChannel === channel;
          const id = 'visibility-zones-' + channel;
          return <div key={channel}>
            <button type="button" className={`inventory-nav-toggle${current && scope.channel === channel ? ' active' : ''}`}
              aria-expanded={open} aria-controls={id} onClick={() => setOpenChannel(open ? '' : channel)}>
              {channel}<ChevronDown className="inventory-nav-chevron" aria-hidden="true" />
            </button>
            <div id={id} className="inventory-nav-links" hidden={!open}>
              {link('All zones',channel)}
              {zones.map(zone => link(zone,channel,zone))}
            </div>
          </div>;
        })}
      </>}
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
        <p>Sign in to your Operations, Finance or Field Ops workspace.</p>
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
  const [trackerQuery, setTrackerQuery] = useState('');
  const [activeWorkspace, setActiveWorkspace] = useState('operations');
  const [createPromoter, setCreatePromoter] = useState(false);
  const [fieldYear, setFieldYear] = useState(() => Number(businessDateKey().slice(0,4)));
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
      const hash = location.hash.slice(1);
      const [route, query] = hash.split('?', 2);
      const isTracker = Object.hasOwn(trackers,route);
      const key = isTracker ? route : hash === 'promoter-breaks' ? 'presence' : hash === 'promoters-new' ? 'promoters' : hash;
      setTrackerQuery(isTracker ? query ?? '' : '');
      if (hash === 'promoter-breaks') window.history.replaceState(null, '', '#presence');
      setCreatePromoter(hash === 'promoters-new');
      if (!sharedPages.includes(key) || key === 'field-users') setActiveWorkspace(workspaceForPage(key));
      setActive(superAdminPages.includes(key) || fieldPages.includes(key) || financePages.includes(key) || key === 'promoter-issues' || key === 'promoter-photos' || Object.hasOwn(inventoryViews, key) || Object.hasOwn(modules, key) ? key : 'dashboard');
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
    const landing = { FINANCE: 'finance', ASM: 'field-dashboard', HO: 'field-dashboard', BRAND_MANAGER: 'visibility', PROMOTER_MANAGER: 'dashboard', INVENTORY_MANAGER: 'dashboard' }[account.role];
    if (landing) { setActive(landing); setActiveWorkspace(workspaceForPage(landing)); window.location.hash = landing; }
  }} themeSwitch={themeSwitch} />;
  const isSuperAdmin = user.role === 'SUPER_ADMIN';
  const isPromoterManager = user.role === 'PROMOTER_MANAGER';
  const isInventoryManager = user.role === 'INVENTORY_MANAGER';
  const isFinance = user.role === 'FINANCE';
  const isAsm = user.role === 'ASM';
  const isHo = user.role === 'HO';
  const isBrandManager = user.role === 'BRAND_MANAGER';
  const canTrack = isAsm || isHo || isBrandManager || isSuperAdmin || user.role === 'ADMIN';
  const canUseFinance = isFinance || isSuperAdmin || user.role === 'ADMIN';
  const managerPages = isBrandManager ? ['visibility'] : isAsm || isHo ? fieldPages : isFinance ? financePages : isPromoterManager ? ['dashboard', 'promoters', 'presence', 'promoter-photos','promoter-issues'] :
    isInventoryManager ? ['dashboard', 'inventory-back-office', 'inventory-kiosk', 'inventory', 'products'] : null;
  const page = managerPages ? (managerPages.includes(active) ? active : managerPages[0]) :
    ((superAdminPages.includes(active) && !isSuperAdmin) || (financePages.includes(active) && !canUseFinance)) ? 'dashboard' : active;
  const currentTrackerQuery = page === active ? trackerQuery : '';
  const inventoryView = inventoryViews[page];
  const employerPage = employerSections.some(([value]) => value === page);
  const settingsPage = settingsSections.some(([value]) => value === page);
  const employerNavigation = <SectionNavigation label="Employer sections" page={page} sections={employerSections} />;
  const settingsNavigation = <SectionNavigation label="Settings sections" page={page} sections={settingsSections} />;
  const workspace = isSuperAdmin && sharedPages.includes(page) ? activeWorkspace : workspaceForPage(page);
  const WorkspaceIcon = workspace === 'field_ops' ? MapPin : workspace === 'finance' ? ChartNoAxesCombined : LayoutDashboard;
  const imported = () => setRevision(value => value + 1);
  const sidebarAction = collapsed ? 'Expand sidebar' : 'Collapse sidebar';
  return <div className={`shell${collapsed ? ' collapsed' : ''}`}>
    <aside className="sidebar">
      <div className="sidebar-header">
        <span className="sidebar-title">{isAsm ? 'Area Sales Manager' : isHo ? 'HO' : isBrandManager ? 'Brand Manager' : isFinance ? 'Finance' : isPromoterManager ? 'Promoter Manager' : isInventoryManager ? 'Inventory Manager' : 'UDI Management'}</span>
        <button type="button" className="sidebar-toggle" title={sidebarAction} aria-label={sidebarAction}
          aria-expanded={!collapsed} aria-controls="admin-navigation" onClick={() => setCollapsed(value => !value)}>
          {collapsed ? <PanelLeftOpen aria-hidden="true" /> : <PanelLeftClose aria-hidden="true" />}
        </button>
      </div>
      {canTrack && canUseFinance && <label className="workspace-switch" title="Switch workspace">
        <span>Workspace</span>
        <WorkspaceIcon aria-hidden="true"/>
        <select aria-label="Workspace" value={workspace} onChange={event=>{
          window.location.hash = { operations:'dashboard', finance:'finance', field_ops:'field-dashboard' }[event.target.value];
          if (window.matchMedia(compactSidebarQuery).matches) setCollapsed(true);
        }}>
          <option value="operations">Operations</option>
          <option value="finance">Finance</option>
          <option value="field_ops">Field Ops</option>
        </select>
      </label>}
      <nav id="admin-navigation" aria-label="Admin navigation" onClick={event => {
        if (event.target.closest('a') && window.matchMedia(compactSidebarQuery).matches) setCollapsed(true);
      }}>
        {workspace === 'finance' ? <>
            <NavLink page={page === 'finance-dashboard' ? 'finance' : page} value="finance" icon={FileChartColumn}>Finance records</NavLink>
          </> :
          workspace === 'field_ops' ? <>
            {!isBrandManager && <NavLink page={page} value="field-dashboard" icon={LayoutDashboard}>Dashboard</NavLink>}
            <div className="navlabel">Trackers</div>
            {(isBrandManager ? ['visibility'] : ['travel','visibility']).map(tracker =>
              <TrackerMenu key={tracker} tracker={tracker} current={page === tracker}
                scope={trackerScope(tracker,page === tracker ? currentTrackerQuery : '')}
                collapsed={collapsed} expandSidebar={() => setCollapsed(false)} />)}
          </> : <>
        <NavLink page={page} value="dashboard" icon={LayoutDashboard}>Dashboard</NavLink>
        <div className="navlabel">Operations</div>
        {Object.entries(modules).filter(([key]) => key !== 'promoters' && (!managerPages || managerPages.includes(key))).map(([key, module]) =>
          <React.Fragment key={key}>
            {key === 'products' && <InventoryMenu view={inventoryView} collapsed={collapsed} />}
            <NavLink page={employerPage ? 'presence' : page} value={key} icon={icons[key]}>{module.title}</NavLink>
          </React.Fragment>
        )}
        {isSuperAdmin && <>
          <NavLink page={page} value="inventory-management" icon={ClipboardCheck}>Management</NavLink>
          <NavLink page={page} value="incentives" icon={ReceiptIndianRupee}>Incentives</NavLink>
        </>}
        </>}
        {isSuperAdmin && <>
          <div className="navlabel">Administration</div>
          <NavLink page={['users', 'field-users'].includes(page) ? 'admins' : page} value="admins" icon={ShieldCheck}>Admins</NavLink>
          <NavLink page={settingsPage ? 'settings' : page} value="settings" icon={Settings}>Settings</NavLink>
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
      {page === 'finance-dashboard' && canUseFinance ? <FinancePage key={user.id}/> :
        page === 'field-dashboard' && canTrack ? <FieldOpsDashboard key={user.id} year={fieldYear} setYear={setFieldYear}/> :
        Object.hasOwn(trackers,page) && canTrack ? <React.Suspense fallback={<p role="status">Loading tracker…</p>}>
          <FieldTrackers key={user.id+page} user={user} tracker={page} selectedYear={fieldYear} onYearChange={setFieldYear}
            routeFilters={trackerScope(page,currentTrackerQuery)}
            onRouteFiltersChange={filters => { window.location.hash = trackerLink(page,filters); }} />
        </React.Suspense> :
        page === 'finance' ? <FinancePage key={user.id} /> : page === 'dashboard' ? (isPromoterManager ? <PromoterManagerDashboard key={user.id} /> :
        isInventoryManager ? <InventoryManagementPage key={user.id} managerView /> :
          <React.Suspense fallback={<p role="status">Loading dashboard…</p>}>
            <AnalyticsDashboard revision={revision} />
          </React.Suspense>) :
        ['admins', 'users', 'field-users'].includes(page) ? <AdminsPage key={page} /> :
        page === 'incentives' ? <IncentivesPage key={user.id}/> :
        page === 'inventory-management' ? <InventoryManagementPage key={user.id} /> :
        page === 'backup' ? <BackupPage key={user.id} navigation={settingsNavigation} /> :
        page === 'settings' ? <SettingsPage key={user.id} navigation={settingsNavigation} /> :
        page === 'events' ? <EventManagementPage onImported={imported} navigation={settingsNavigation} /> :
        page === 'presence' ? <PresencePage navigation={employerNavigation} /> :
        page === 'promoter-issues' ? <React.Suspense fallback={<>{employerNavigation}<p role="status">Loading issues…</p></>}>
          <PromoterIssues navigation={employerNavigation} />
        </React.Suspense> :
        page === 'promoter-photos' ? <PromoterPhotosPage navigation={employerNavigation} /> :
        inventoryView ? <InventoryPage key={`inventory-${revision}`} view={inventoryView} /> : <>
          <div className="pagehead"><h1>{employerPage ? 'Employer' : modules[page].title}</h1></div>
          {employerPage && employerNavigation}
          {page === 'sales' && <SqlImport onImported={imported} />}
          <CrudPage key={`${page}-${revision}-${createPromoter}`} config={modules[page]} startCreating={isSuperAdmin && createPromoter && page === 'promoters'}
            canEditSales={page === 'sales' && isSuperAdmin}
            onExportAccess={page === 'promoters' ? setAccessCandidate : undefined} />
          {page === 'promoters' && accessCandidate && <AccessExport key={`${accessCandidate.id}-${revision}`} candidate={accessCandidate} revision={revision} onClose={() => setAccessCandidate(null)} />}
        </>}
    </main>
  </div>;
}
