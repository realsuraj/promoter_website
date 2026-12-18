import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, RefreshCw, Search, ShieldCheck, X } from 'lucide-react';
import { repository } from '../core/api.js';

const roleNames = { SUPER_ADMIN: 'Super admin', ADMIN: 'Admin', PROMOTER_MANAGER: 'Promoter manager', INVENTORY_MANAGER: 'Inventory manager' };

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

  async function create(event) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setFormError('');
    try {
      const saved = await repo.save({ login: draft.login.trim(), name: draft.name.trim(), password: draft.password, role: draft.role });
      setAdmins(rows => [...rows, saved].sort((a,b) => a.name.localeCompare(b.name)));
      setDraft(null);
      setQuery('');
      setMessage(roleNames[saved.role] + ' account created for ' + saved.name + '.');
    } catch (failure) { setFormError(failure.message); }
    finally { setSaving(false); }
  }

  function field(name, value) { setDraft(current => ({ ...current, [name]: value })); }

  return <>
    <div className="pagehead"><h1>Admins</h1></div>
    <section className="panel table-panel">
      <div className="table-controls">
        <div className="toolbar">
          <button className="green" onClick={() => { setDraft({ login:'', name:'', password:'', role:'PROMOTER_MANAGER' }); setFormError(''); setMessage(''); }}><Plus />Create manager</button>
          <button className="plain" onClick={() => void load()} disabled={loading}><RefreshCw />Refresh</button>
          <div className="spacer" />
          <div className="search-field"><Search aria-hidden="true" /><input aria-label="Search admins" placeholder="Search admins…" value={query} onChange={event => setQuery(event.target.value)} /></div>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        {message && <p className="inventory-success" role="status">{message}</p>}
      </div>
      <div className="tablewrap" role="region" aria-label="Admins table" tabIndex={0}><table>
        <thead><tr><th>#</th><th>Full name</th><th>Username</th><th>Role</th></tr></thead>
        <tbody>{visible.map((admin,index) => <tr key={admin.id}>
          <td>{index+1}</td><td>{admin.name}</td><td>{admin.login}</td>
          <td><span className={admin.role === 'SUPER_ADMIN' ? 'admin-role super-admin-role' : 'admin-role'}>
            {admin.role === 'SUPER_ADMIN' && <ShieldCheck size={14} />}
            {roleNames[admin.role] ?? admin.role}
          </span></td>
        </tr>)}
        {!visible.length && <tr><td colSpan="4" className="empty">{loading ? 'Loading admins…' : query ? 'No admins match your search.' : 'No admin accounts found.'}</td></tr>}
        </tbody>
      </table></div>
    </section>
    {draft && <div className="overlay" onClick={() => !saving && setDraft(null)}>
      <section className="dialog admin-account-dialog" role="dialog" aria-modal="true" aria-labelledby="create-admin-title" onClick={event => event.stopPropagation()}>
        <header><h2 id="create-admin-title">Create manager</h2><button type="button" aria-label="Close" disabled={saving} onClick={() => setDraft(null)}><X /></button></header>
        <form onSubmit={create}>
          <div className="formgrid">
            <label>Full name<input autoFocus required maxLength={160} autoComplete="name" value={draft.name} disabled={saving} onChange={event => field('name',event.target.value)} /></label>
            <label>Username<input required maxLength={120} pattern="[A-Za-z0-9][A-Za-z0-9._@\-]*" autoComplete="off" value={draft.login} disabled={saving} onChange={event => field('login',event.target.value)} /></label>
            <label>Role<select value={draft.role} disabled={saving} onChange={event => field('role', event.target.value)}>
              <option value="PROMOTER_MANAGER">Promoter manager</option>
              <option value="INVENTORY_MANAGER">Inventory manager</option>
            </select></label>
            <label>Initial password<input required type="password" minLength={12} maxLength={72} autoComplete="new-password" value={draft.password} disabled={saving} onChange={event => field('password',event.target.value)} /><small>At least 12 characters.</small></label>
          </div>
          {formError && <p className="error" role="alert">{formError}</p>}
          <footer><button type="button" className="plain" disabled={saving} onClick={() => setDraft(null)}>Cancel</button><button className="blue" disabled={saving}>{saving ? 'Creating…' : 'Create manager'}</button></footer>
        </form>
      </section>
    </div>}
  </>;
}
