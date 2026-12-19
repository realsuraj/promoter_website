import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pencil, Plus, RefreshCw, Search, ShieldCheck, X } from 'lucide-react';
import { repository } from '../core/api.js';

const roleNames = { SUPER_ADMIN: 'Super admin', ADMIN: 'Admin', PROMOTER_MANAGER: 'Promoter manager', INVENTORY_MANAGER: 'Inventory manager', FINANCE: 'Finance', ASM: 'Area sales manager (ASM)' };
const assignableRoles = ['PROMOTER_MANAGER', 'INVENTORY_MANAGER', 'FINANCE', 'ASM'];

export default function AdminsPage() {
  const repo = useMemo(() => repository('admins'), []);
  const [admins, setAdmins] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [message, setMessage] = useState('');
  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try { setAdmins(await repo.list()); }
    catch (failure) { setError(failure.message); }
    finally { setLoading(false); }
  }, [repo]);
  useEffect(() => { void load(); }, [load]);
  const visible = admins.filter(admin =>
    (admin.name + ' ' + admin.login).toLowerCase().includes(query.trim().toLowerCase()));

  const editing = Boolean(draft?.id);
  const roleEditable = !editing || ['PROMOTER_MANAGER', 'INVENTORY_MANAGER'].includes(draft.role);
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
      setMessage(editing ? 'Account updated for ' + saved.name + '.' : roleNames[saved.role] + ' account created for ' + saved.name + '.');
    } catch (failure) { setFormError(failure.message); }
    finally { setSaving(false); }
  }

  function field(name, value) { setDraft(current => ({ ...current, [name]: value })); }

  return <>
    <div className="pagehead"><h1>Admins</h1></div>
    <section className="panel table-panel">
      <div className="table-controls">
        <div className="toolbar">
          <button className="green" onClick={() => openEditor()}><Plus />Create account</button>
          <button className="plain" onClick={() => void load()} disabled={loading}><RefreshCw />Refresh</button>
          <div className="spacer" />
          <div className="search-field"><Search aria-hidden="true" /><input aria-label="Search admins" placeholder="Search admins…" value={query} onChange={event => setQuery(event.target.value)} /></div>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        {message && <p className="inventory-success" role="status">{message}</p>}
      </div>
      <div className="tablewrap" role="region" aria-label="Admins table" tabIndex={0}><table>
        <thead><tr><th>#</th><th>Full name</th><th>Username</th><th>Role</th><th>Actions</th></tr></thead>
        <tbody>{visible.map((admin,index) => <tr key={admin.id}>
          <td>{index+1}</td><td>{admin.name}</td><td>{admin.login}</td>
          <td><span className={admin.role === 'SUPER_ADMIN' ? 'admin-role super-admin-role' : 'admin-role'}>
            {admin.role === 'SUPER_ADMIN' && <ShieldCheck size={14} />}
            {roleNames[admin.role] ?? admin.role}
          </span></td>
          <td><button type="button" className="plain" aria-label={'Edit ' + admin.name} onClick={() => openEditor(admin)}>
            <Pencil aria-hidden="true" />Edit
          </button></td>
        </tr>)}
        {!visible.length && <tr><td colSpan="5" className="empty">{loading ? 'Loading admins…' : query ? 'No admins match your search.' : 'No admin accounts found.'}</td></tr>}
        </tbody>
      </table></div>
    </section>
    {draft && <div className="overlay" onClick={() => !saving && setDraft(null)}>
      <section className="dialog admin-account-dialog" role="dialog" aria-modal="true" aria-labelledby="admin-account-title" onClick={event => event.stopPropagation()}>
        <header><h2 id="admin-account-title">{dialogTitle}</h2><button type="button" aria-label="Close" disabled={saving} onClick={() => setDraft(null)}><X /></button></header>
        <form onSubmit={save}>
          <div className="formgrid">
            <label>Full name<input autoFocus required maxLength={160} autoComplete="name" value={draft.name} disabled={saving} onChange={event => field('name',event.target.value)} /></label>
            <label>Username<input required maxLength={120} pattern="[A-Za-z0-9][A-Za-z0-9._@\-]*" autoComplete="off" value={draft.login} disabled={saving} onChange={event => field('login',event.target.value)} /></label>
            <label>Role<select value={draft.role} disabled={saving || !roleEditable} onChange={event => field('role', event.target.value)}>
              {(!editing ? assignableRoles : roleEditable ? assignableRoles.slice(0, 2) : [draft.role]).map(role => <option key={role} value={role}>{roleNames[role] ?? role}</option>)}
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
