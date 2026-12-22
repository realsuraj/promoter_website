import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Eye, KeyRound, Pencil, Plus, RefreshCw, Search, ShieldCheck, X } from 'lucide-react';
import { repository, request } from '../core/api.js';
import RowActions from '../shared/RowActions.jsx';

const roleNames = { PROMOTER: 'Promoter', SUPER_ADMIN: 'Super admin', ADMIN: 'Admin', PROMOTER_MANAGER: 'Promoter manager', INVENTORY_MANAGER: 'Inventory manager', FINANCE: 'Finance', HO: 'HO', BRAND_MANAGER: 'Brand Manager', ASM: 'Area Sales Manager' };
const operationRoles = ['PROMOTER_MANAGER', 'INVENTORY_MANAGER'];
const fieldRoles = ['HO', 'BRAND_MANAGER', 'ASM'];
const assignableRoles = [...operationRoles, 'FINANCE', ...fieldRoles];
const workspaceNames = { PROMOTER: 'Operations', PROMOTER_MANAGER: 'Operations', INVENTORY_MANAGER: 'Operations', FINANCE: 'Finance', HO: 'Field Ops', BRAND_MANAGER: 'Field Ops', ASM: 'Field Ops', ADMIN: 'All workspaces', SUPER_ADMIN: 'All workspaces' };

export default function AdminsPage() {
  const repo = useMemo(() => repository('admins'), []);
  const [admins, setAdmins] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [workspaceFilter, setWorkspaceFilter] = useState('');
  const [reset, setReset] = useState(null);
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [message, setMessage] = useState('');
  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [staff, mobileUsers] = await Promise.all([repo.list(), request('/admin/admins/mobile-users')]);
      setAdmins([...staff, ...mobileUsers.filter(account => account.role === 'PROMOTER')].sort((a, b) => a.name.localeCompare(b.name)));
    }
    catch (failure) { setError(failure.message); }
    finally { setLoading(false); }
  }, [repo]);
  useEffect(() => { void load(); }, [load]);
  const visible = admins.filter(admin =>
    (!workspaceFilter || workspaceNames[admin.role] === workspaceFilter) &&
    (!roleFilter || admin.role === roleFilter) &&
    (admin.name + ' ' + admin.login).toLowerCase().includes(query.trim().toLowerCase()));

  const editing = Boolean(draft?.id);
  const roleEditable = !editing || [...operationRoles, ...fieldRoles].includes(draft.role);
  const dialogTitle = editing ? 'Edit account' : 'Create account';

  function openEditor(admin) {
    setDraft(admin ? { ...admin } : { login: '', name: '', password: '', role: 'PROMOTER_MANAGER' });
    setFormError('');
    setMessage('');
  }

  async function save(event) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setFormError('');
    try {
      const fields = { login: draft.login.trim(), name: draft.name.trim(), role: draft.role };
      const saved = await repo.save(editing ? { id: draft.id, ...fields } : { ...fields, password: draft.password });
      setAdmins(rows => [...rows.filter(row => row.id !== saved.id), saved].sort((a, b) => a.name.localeCompare(b.name)));
      setDraft(null);
      setQuery('');
      setRoleFilter('');
      setWorkspaceFilter('');
      setMessage(editing ? 'Account updated for ' + saved.name + '.' : roleNames[saved.role] + ' account created for ' + saved.name + '.');
    } catch (failure) { setFormError(failure.message); }
    finally { setSaving(false); }
  }

  async function resetPassword(event) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setFormError('');
    try {
      await request('/admin/admins/' + encodeURIComponent(reset.id) + '/password', 'PATCH', { password: reset.password });
      setMessage('Password updated for ' + reset.name + '.');
      setReset(null);
    } catch (failure) { setFormError(failure.message); }
    finally { setSaving(false); }
  }

  function field(name, value) { setDraft(current => ({ ...current, [name]: value })); }

  return <>
    <div className="pagehead"><h1>Admins &amp; candidates</h1></div>
    <section className="panel table-panel">
      <div className="table-controls">
        <div className="toolbar">
          <button className="green" onClick={() => openEditor()}><Plus />Create account</button>
          <a className="plain" href="#promoters-new"><Plus />Create promoter</a>
          <label>Workspace <select value={workspaceFilter} onChange={event => { setWorkspaceFilter(event.target.value); setRoleFilter(''); }}>
            <option value="">All workspaces</option>{['Operations', 'Finance', 'Field Ops', 'All workspaces'].map(workspace => <option key={workspace} value={workspace}>{workspace === 'All workspaces' ? 'Shared administrators' : workspace}</option>)}
          </select></label>
          <label>Role <select value={roleFilter} onChange={event => setRoleFilter(event.target.value)}>
            <option value="">All roles</option>{Object.keys(roleNames).filter(role => !workspaceFilter || workspaceNames[role] === workspaceFilter).map(role => <option key={role} value={role}>{roleNames[role]}</option>)}
          </select></label>
          <button className="plain" onClick={() => void load()} disabled={loading}><RefreshCw />Refresh</button>
          <div className="spacer" />
          <div className="search-field"><Search aria-hidden="true" /><input aria-label="Search accounts" placeholder="Search accounts…" value={query} onChange={event => setQuery(event.target.value)} /></div>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        {message && <p className="inventory-success" role="status">{message}</p>}
      </div>
      <div className="tablewrap" role="region" aria-label="Accounts table" tabIndex={0}><table>
        <thead><tr><th>#</th><th>Full name</th><th>Username</th><th>Role</th><th>Workspace</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>{visible.map((admin,index) => <tr key={admin.id}>
          <td>{index+1}</td><td>{admin.name}</td><td>{admin.login}</td>
          <td><span className={admin.role === 'SUPER_ADMIN' ? 'admin-role super-admin-role' : 'admin-role'}>
            {admin.role === 'SUPER_ADMIN' && <ShieldCheck size={14} />}
            {roleNames[admin.role] ?? admin.role}
          </span></td>
          <td>{workspaceNames[admin.role]}</td><td>{admin.status || 'Active'}</td>
          <td><RowActions label={`More actions for ${admin.name}`} items={[
            admin.role === 'PROMOTER'
              ? { label: 'View profile', icon: Eye, onSelect: () => { window.location.hash = 'promoters'; } }
              : { label: 'Edit', icon: Pencil, onSelect: () => openEditor(admin) },
            (assignableRoles.includes(admin.role) || admin.role === 'PROMOTER') && { label: 'Reset password', icon: KeyRound, onSelect: () => { setReset({...admin, password: ''}); setFormError(''); setMessage(''); } },
          ]} /></td>
        </tr>)}
        {!visible.length && <tr><td colSpan={7} className="empty">{loading ? 'Loading accounts…' : query || roleFilter || workspaceFilter ? 'No accounts match your filters.' : 'No accounts found.'}</td></tr>}
        </tbody>
      </table></div>
    </section>
    {reset && <div className="overlay" onClick={() => !saving && setReset(null)}>
      <section className="dialog admin-account-dialog" role="dialog" aria-modal="true" aria-labelledby="reset-password-title" onClick={event => event.stopPropagation()}>
        <header><h2 id="reset-password-title">Reset password</h2><button type="button" aria-label="Close" disabled={saving} onClick={() => setReset(null)}><X /></button></header>
        <form onSubmit={resetPassword}>
          <div className="formgrid"><label>User<input readOnly value={reset.name} /></label>
            <label>New password<input autoFocus required type="password" autoComplete="new-password" minLength={reset.role === 'PROMOTER' ? 8 : 12} maxLength={72} value={reset.password} disabled={saving} onChange={event => setReset({...reset, password: event.target.value})} /></label>
          </div>
          <p>Existing sessions for this user will be signed out.</p>
          {formError && <p className="error" role="alert">{formError}</p>}
          <footer><button type="button" className="plain" disabled={saving} onClick={() => setReset(null)}>Cancel</button><button className="blue" disabled={saving}>Save password</button></footer>
        </form>
      </section>
    </div>}
    {draft && <div className="overlay" onClick={() => !saving && setDraft(null)}>
      <section className="dialog admin-account-dialog" role="dialog" aria-modal="true" aria-labelledby="admin-account-title" onClick={event => event.stopPropagation()}>
        <header><h2 id="admin-account-title">{dialogTitle}</h2><button type="button" aria-label="Close" disabled={saving} onClick={() => setDraft(null)}><X /></button></header>
        <form onSubmit={save}>
          <div className="formgrid">
            <label>Full name<input autoFocus required maxLength={160} autoComplete="name" value={draft.name} disabled={saving} onChange={event => field('name',event.target.value)} /></label>
            <label>Username<input required maxLength={120} pattern="[A-Za-z0-9][A-Za-z0-9._@\-]*" autoComplete="off" value={draft.login} disabled={saving} onChange={event => field('login',event.target.value)} /></label>
            <label>Role<select value={draft.role} disabled={saving || !roleEditable} onChange={event => field('role', event.target.value)}>
              {(!editing ? assignableRoles : roleEditable ? (fieldRoles.includes(draft.role) ? fieldRoles : operationRoles) : [draft.role]).map(role => <option key={role} value={role}>{roleNames[role] ?? role}</option>)}
            </select>{editing && roleEditable && <small>Changing the role signs this user out.</small>}</label>
            {!editing && <label>Initial password<input required type="password" minLength={12} maxLength={72} autoComplete="new-password" value={draft.password} disabled={saving} onChange={event => field('password',event.target.value)} /><small>At least 12 characters.</small></label>}
          </div>
          {formError && <p className="error" role="alert">{formError}</p>}
          <footer><button type="button" className="plain" disabled={saving} onClick={() => setDraft(null)}>Cancel</button><button className="blue" disabled={saving}>{saving ? 'Saving…' : editing ? 'Save changes' : 'Create account'}</button></footer>
        </form>
      </section>
    </div>}
  </>;
}
