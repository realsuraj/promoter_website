import React, { useCallback, useEffect, useState } from 'react';
import { CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, ClipboardList, Eye, Filter, Pencil, Power, Plus, ReceiptIndianRupee, RefreshCw, Search, X } from 'lucide-react';
import { request } from '../core/api.js';
import { businessDateKey } from '../core/businessTime.js';
import RowActions from '../shared/RowActions.jsx';
import './incentives.css';

const types = { DAILY_TARGET: 'Daily target', MONTHLY_TARGET: 'Monthly target', PER_PACKET: 'Per packet' };
const statuses = { ACTIVE: 'Active', INACTIVE: 'Inactive', UPCOMING: 'Upcoming', ENDED: 'Ended', IN_PROGRESS: 'In progress', PENDING: 'Pending', APPROVED: 'Approved', PAID: 'Paid' };
const views = [
  { id: 'rules', label: 'Incentive rules', icon: ClipboardList },
  { id: 'earnings', label: 'Progress & earnings', icon: ReceiptIndianRupee },
  { id: 'adjustments', label: 'Payment adjustments', icon: CalendarDays },
];
const money = value => Number(value || 0).toLocaleString('en-IN', { style: 'currency', currency: 'INR' });
const newRule = () => ({ name: '', type: 'DAILY_TARGET', productId: '', target: '', reward: '', rate: '', start: businessDateKey(), end: '', promoterIds: [] });
const ruleStatus = rule => rule.end_date && rule.end_date < businessDateKey() ? 'ENDED' : rule.active === false ? 'INACTIVE' : rule.start_date > businessDateKey() ? 'UPCOMING' : 'ACTIVE';
const columns = {
  rules: ['Incentive name', 'Type', 'Product', 'Target', 'Reward', 'Start date', 'End date', 'Promoters', 'Status'],
  earnings: ['Promoter', 'Incentive', 'Period', 'Target', 'Units sold', 'Achievement', 'Earned', 'Status'],
  adjustments: ['Promoter', 'Incentive', 'Period', 'Adjustment', 'Status'],
};
const statusOptions = {
  rules: ['ACTIVE', 'INACTIVE', 'UPCOMING', 'ENDED'],
  earnings: ['IN_PROGRESS', 'PENDING', 'APPROVED', 'PAID'],
  adjustments: ['PENDING', 'PAID'],
};
function Status({ value }) {
  const tone = { ACTIVE: 'active', INACTIVE: 'inactive', UPCOMING: 'pending', ENDED: 'inactive', IN_PROGRESS: '', PENDING: 'pending', APPROVED: 'confirmed', PAID: 'active' }[value];
  return <span className={`status ${tone || ''}`}>{statuses[value] || value}</span>;
}
function errorMessage(error) {
  return error.status === 404 ? 'The incentive service is unavailable. The backend may need to be updated or restarted. Refresh after it is available.' : error.message;
}

export default function IncentivesPage() {
  const [data, setData] = useState(null);
  const [promoters, setPromoters] = useState([]);
  const [products, setProducts] = useState([]);
  const [view, setView] = useState('rules');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [dialog, setDialog] = useState(null);
  const [formError, setFormError] = useState('');
  const [query, setQuery] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [type, setType] = useState('');
  const [status, setStatus] = useState('');
  const [period, setPeriod] = useState(businessDateKey().slice(0, 7));
  const [promoter, setPromoter] = useState('');
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(20);
  const [promoterQuery, setPromoterQuery] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [snapshot, people, catalogue] = await Promise.all([
        request('/admin/incentives'), request('/admin/promoters'), request('/admin/products'),
      ]);
      setData(snapshot);
      setPromoters(people);
      setProducts(catalogue);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!dialog || saving) return;
    const close = event => { if (event.key === 'Escape') setDialog(null); };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [dialog, saving]);

  const productName = id => id ? products.find(product => product.id === id)?.name || 'Product unavailable' : 'All products';
  const assigned = id => (data?.assignments || []).filter(item => item.incentive_id === id);
  const changeFilter = setter => event => { setter(event.target.value); setPage(1); };
  const resetFilters = () => { setType(''); setStatus(''); setPromoter(''); setPeriod(''); setQuery(''); setPage(1); };
  const changeView = next => { setView(next); resetFilters(); setPeriod(businessDateKey().slice(0, 7)); };
  const rowType = row => row.incentive_type || data?.rules.find(rule => assigned(rule.id).some(a => a.id === row.assignment_id))?.incentive_type;
  const rows = (data?.[view] || []).filter(row => {
    const names = view === 'rules' ? assigned(row.id).map(a => a.promoter_name).join(' ') : row.promoter_name;
    const text = [row.incentive_name, names, types[rowType(row)], view === 'rules' ? productName(row.product_id) : row.period_start].join(' ').toLowerCase();
    return text.includes(query.trim().toLowerCase()) && (!type || rowType(row) === type) &&
      (!status || (view === 'rules' ? ruleStatus(row) : row.payment_status) === status) &&
      (!promoter || (view === 'rules' ? assigned(row.id).some(a => a.promoter_id === promoter) : row.promoter_id === promoter || (data?.assignments || []).some(a => a.id === row.assignment_id && a.promoter_id === promoter))) &&
      (view === 'rules' || !period || row.period_start.startsWith(period));
  });
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const current = Math.min(page, pages);
  const visible = rows.slice((current - 1) * size, current * size);
  const open = value => { setDialog(value); setFormError(''); setPromoterQuery(''); setMessage(''); };
  function openEdit(row) {
    const today = businessDateKey();
    const boundary = row.incentive_type === 'DAILY_TARGET' ? today : `${today.slice(0, 7)}-01`;
    const historical = row.start_date < boundary;
    open({ mode: 'edit', row, historical, draft: {
      name: row.incentive_name, type: row.incentive_type, productId: row.product_id || '',
      target: row.target_quantity ?? '', reward: row.fixed_reward ?? '', rate: row.rate_per_packet ?? '',
      start: historical ? boundary : row.start_date, end: row.end_date || '',
      promoterIds: assigned(row.id).map(a => a.promoter_id),
    } });
  }
  function openStatus(row) { open({ mode: 'status', row, active: row.active === false }); }
  const field = (key, value) => setDialog(currentDialog => ({ ...currentDialog, draft: { ...currentDialog.draft, [key]: value } }));
  const draft = dialog?.draft;
  const packet = draft?.type === 'PER_PACKET';
  const filteredPromoters = promoters.filter(person => `${person.name} ${person.employeeCode || ''} ${person.location || ''}`.toLowerCase().includes(promoterQuery.trim().toLowerCase()));
  const selectedVisible = Boolean(draft && filteredPromoters.length && filteredPromoters.every(person => draft.promoterIds.includes(person.id)));
  function togglePromoters(ids, selected) {
    field('promoterIds', selected ? [...new Set([...draft.promoterIds, ...ids])] : draft.promoterIds.filter(id => !ids.includes(id)));
  }

  async function save(event) {
    event.preventDefault();
    if (saving) return;
    setFormError('');
    if (['create', 'edit'].includes(dialog.mode) && !draft.promoterIds.length) {
      setFormError('Select at least one promoter.');
      return;
    }
    setSaving(true);
    try {
      if (['create', 'edit'].includes(dialog.mode)) {
        await request(dialog.mode === 'edit' ? `/admin/incentives/${dialog.row.id}` : '/admin/incentives', dialog.mode === 'edit' ? 'PATCH' : 'POST', { ...draft, name: draft.name.trim(), productId: draft.productId || null, end: draft.end || null,
          target: packet ? null : Number(draft.target), reward: packet ? null : Number(draft.reward), rate: packet ? Number(draft.rate) : null });
        setMessage(dialog.mode === 'edit' ? 'Incentive updated successfully.' : 'Incentive created successfully.');
        changeView('rules');
      } else if (dialog.mode === 'status') {
        await request(`/admin/incentives/${dialog.row.id}/status`, 'PATCH', { active: dialog.active });
        setMessage(dialog.active ? 'Incentive activated.' : 'Incentive deactivated.');
      } else if (dialog.mode === 'end') {
        await request(`/admin/incentives/${dialog.row.id}/end`, 'PATCH', { end: dialog.end });
        setMessage('Incentive end date updated.');
      } else if (dialog.mode === 'payment') {
        const row = dialog.row;
        await request(`/admin/incentives/earnings/${row.assignment_id}/${row.period_start}`, 'PATCH', { status: dialog.status });
        setMessage(dialog.status === 'APPROVED' ? 'Earnings approved.' : 'Payment recorded.');
      } else {
        await request(`/admin/incentives/adjustments/${dialog.row.id}`, 'PATCH', {});
        setMessage('Adjustment settled.');
      }
      setDialog(null);
      await load();
    } catch (failure) {
      setFormError(errorMessage(failure));
    } finally {
      setSaving(false);
    }
  }

  function cells(row) {
    if (view === 'rules') return <>
      <td><strong>{row.incentive_name}</strong></td><td>{types[row.incentive_type]}</td><td>{productName(row.product_id)}</td>
      <td>{row.target_quantity ?? '\u2014'}</td><td>{money(row.fixed_reward ?? row.rate_per_packet)}{row.rate_per_packet != null && <small className="incentive-secondary">per packet</small>}</td>
      <td>{row.start_date}</td><td>{row.end_date || 'Recurring'}</td><td>{assigned(row.id).length}</td><td>{ruleStatus(row) === 'ENDED' ? <Status value="ENDED" /> : <button type="button" className="incentive-status-toggle" role="switch" aria-checked={row.active !== false} aria-label={`${row.active === false ? 'Activate' : 'Deactivate'} ${row.incentive_name}`} disabled={saving} onClick={() => openStatus(row)}><span className="incentive-switch-track" aria-hidden="true"><span /></span><Status value={ruleStatus(row)} /></button>}</td>
    </>;
    if (view === 'earnings') return <>
      <td>{row.promoter_name}</td><td><strong>{row.incentive_name}</strong><small className="incentive-secondary">{types[row.incentive_type]}</small></td>
      <td>{row.period_start}{row.period_end !== row.period_start && <small className="incentive-secondary">to {row.period_end}</small>}</td>
      <td>{row.target_quantity ?? '\u2014'}</td><td>{row.actual_quantity}</td><td>{row.target_quantity ? <div className="incentive-progress"><progress max={row.target_quantity} value={row.actual_quantity} /><span>{Math.round(row.actual_quantity / row.target_quantity * 100)}%</span></div> : '\u2014'}</td>
      <td><strong>{money(row.settled_amount)}</strong>{Number(row.settled_amount) !== Number(row.earned_amount) && <small className="incentive-secondary">Revised {money(row.earned_amount)}</small>}</td><td><Status value={row.payment_status} /></td>
    </>;
    return <><td>{row.promoter_name}</td><td>{row.incentive_name}</td><td>{row.period_start}</td><td>{money(row.amount)}</td><td><Status value={row.payment_status} /></td></>;
  }
  function actions(row) {
    if (view === 'rules') return [
      { label: 'View details', icon: Eye, onSelect: () => open({ mode: 'details', row }) },
      { label: 'Edit', icon: Pencil, disabled: saving || ruleStatus(row) === 'ENDED', onSelect: () => openEdit(row) },
      { label: row.active === false ? 'Activate' : 'Deactivate', icon: Power, disabled: saving || ruleStatus(row) === 'ENDED', onSelect: () => openStatus(row) },
      { label: 'Set end date', icon: CalendarDays, disabled: saving || ruleStatus(row) === 'ENDED', onSelect: () => open({ mode: 'end', row, end: row.end_date || (row.start_date > businessDateKey() ? row.start_date : businessDateKey()) }) },
    ];
    if (view === 'earnings' && ['PENDING', 'APPROVED'].includes(row.payment_status)) return [{ label: row.payment_status === 'PENDING' ? 'Approve' : 'Mark paid', icon: CheckCircle2, disabled: saving, onSelect: () => open({ mode: 'payment', row, status: row.payment_status === 'PENDING' ? 'APPROVED' : 'PAID' }) }];
    if (view === 'adjustments' && row.payment_status === 'PENDING') return [{ label: 'Mark settled', icon: CheckCircle2, disabled: saving, onSelect: () => open({ mode: 'adjustment', row }) }];
    return [];
  }
  const title = dialog?.mode === 'create' ? 'New incentive' : dialog?.mode === 'edit' ? 'Edit incentive' : dialog?.mode === 'status' ? (dialog.active ? 'Activate incentive' : 'Deactivate incentive') : dialog?.mode === 'details' ? 'Incentive details' : dialog?.mode === 'end' ? 'Set end date' : dialog?.mode === 'adjustment' ? 'Settle adjustment' : dialog?.status === 'APPROVED' ? 'Approve earnings' : 'Mark earnings as paid';

  return <>
    <div className="pagehead"><h1>Incentives</h1></div>
    <nav className="section-navigation incentive-navigation" aria-label="Incentive sections">
      {views.map(({ id, label, icon: Icon }) => <button key={id} type="button" className="plain" aria-current={view === id ? 'page' : undefined} onClick={() => changeView(id)}><Icon />{label}</button>)}
    </nav>
    <section className="panel table-panel incentive-table-panel" aria-label={views.find(item => item.id === view).label}>
      <div className="table-controls">
        <div className="toolbar">
          {view === 'rules' && <button className="green" disabled={loading || !data || Boolean(error)} onClick={() => open({ mode: 'create', draft: newRule() })}><Plus />New incentive</button>}
          <button className="plain" aria-expanded={showFilters} onClick={() => setShowFilters(value => !value)}><Filter />Filter</button>
          <button className="plain" onClick={load} disabled={loading}><RefreshCw />Refresh</button>
          {view !== 'rules' && <label className="incentive-month">Month <input aria-label="Reporting month" type="month" value={period} onChange={changeFilter(setPeriod)} /></label>}
          <div className="spacer" />
          <div className="search-field"><Search aria-hidden="true" /><input aria-label="Search incentives" placeholder="Search incentives..." value={query} onChange={changeFilter(setQuery)} /></div>
        </div>
        {showFilters && <div className="filters">
          <label>Incentive type<select value={type} onChange={changeFilter(setType)}><option value="">All types</option>{Object.entries(types).map(([key, value]) => <option key={key} value={key}>{value}</option>)}</select></label>
          <label>Status<select value={status} onChange={changeFilter(setStatus)}><option value="">All statuses</option>{statusOptions[view].map(value => <option key={value} value={value}>{statuses[value]}</option>)}</select></label>
          <label>Promoter<select value={promoter} onChange={changeFilter(setPromoter)}><option value="">All promoters</option>{promoters.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>
          <button className="plain" onClick={resetFilters}>Reset</button>
        </div>}
        {error && <p className="error" role="alert">{error}</p>}
        {message && <p className="inventory-success" role="status">{message}</p>}
      </div>
      <div className="tablewrap" tabIndex={0} role="region" aria-label={`${view} table`}>
        <table aria-busy={loading}><thead><tr><th className="row-number-column">#</th>{columns[view].map(name => <th key={name} scope="col">{name}</th>)}<th className="actions-column">Actions</th></tr></thead>
          <tbody>{visible.map((row, index) => {
            const items = actions(row);
            return <tr key={row.id ?? `${row.assignment_id}-${row.period_start}`}><td className="row-number-column">{(current - 1) * size + index + 1}</td>{cells(row)}<td className="actions-column">{items.length ? <RowActions label={`More actions for ${row.incentive_name}`} items={items} /> : '\u2014'}</td></tr>;
          })}
          {!visible.length && <tr><td className="empty" colSpan={columns[view].length + 2}>{loading ? 'Loading incentives...' : error ? 'Incentive records could not be loaded.' : rows.length === 0 && data?.[view]?.length ? 'No records match your filters.' : view === 'rules' ? 'No incentive rules yet. Create an incentive to get started.' : view === 'earnings' ? 'No earnings for this period.' : 'No payment adjustments for this period.'}</td></tr>}
          </tbody>
        </table>
      </div>
      <footer className="pagination"><span>Showing {rows.length ? (current - 1) * size + 1 : 0} to {Math.min(current * size, rows.length)} of {rows.length} entries</span>
        <div><label>Show <select value={size} onChange={event => { setSize(Number(event.target.value)); setPage(1); }}>{[10, 20, 50, 100].map(value => <option key={value}>{value}</option>)}</select> entries</label>
          <button aria-label="Previous page" disabled={current === 1} onClick={() => setPage(current - 1)}><ChevronLeft /></button><b>{current}</b><button aria-label="Next page" disabled={current === pages} onClick={() => setPage(current + 1)}><ChevronRight /></button></div>
      </footer>
    </section>
    {dialog && <div className="overlay" onClick={() => !saving && setDialog(null)}>
      <section className="dialog incentive-dialog" role="dialog" aria-modal="true" aria-labelledby="incentive-dialog-title" onClick={event => event.stopPropagation()}>
        <header><h2 id="incentive-dialog-title">{title}</h2><button type="button" aria-label="Close" disabled={saving} onClick={() => setDialog(null)}><X /></button></header>
        <form onSubmit={save}>
          <div className="incentive-dialog-content">
          {['create', 'edit'].includes(dialog.mode) ? <>
            <div className="formgrid">
              <label className="incentive-wide">Incentive name<input autoFocus required maxLength={160} value={draft.name} onChange={event => field('name', event.target.value)} placeholder="Enter incentive name" /></label>
              <label>Incentive type<select value={draft.type} onChange={event => field('type', event.target.value)}>{Object.entries(types).map(([key, value]) => <option key={key} value={key}>{value}</option>)}</select></label>
              <label>Product<select value={draft.productId} onChange={event => field('productId', event.target.value)}><option value="">All products</option>{products.filter(product => product.role !== 'CHILD' && product.productType !== 'PACKAGING').map(product => <option key={product.id} value={product.id}>{product.name}</option>)}</select></label>
              {packet ? <label className="incentive-wide">Rate per packet (&#8377;)<input type="number" min="0.01" step="0.01" required value={draft.rate} onChange={event => field('rate', event.target.value)} /></label> : <>
                <label>{draft.type === 'DAILY_TARGET' ? 'Daily target units' : 'Monthly target units'}<input required type="number" min="1" step="1" placeholder={draft.type === 'DAILY_TARGET' ? 'e.g. 20' : 'e.g. 500'} value={draft.target} onChange={event => field('target', event.target.value)} /><small>Units required per {draft.type === 'DAILY_TARGET' ? 'day' : 'month'}.</small></label>
                <label>Fixed reward (&#8377;)<input required type="number" min="0.01" step="0.01" placeholder="e.g. 10" value={draft.reward} onChange={event => field('reward', event.target.value)} /><small>Paid once when the target is achieved.</small></label>
              </>}
              <label>{dialog.historical ? 'Effective from' : 'Start date'}<input type="date" required readOnly={Boolean(dialog.historical)} value={draft.start} onChange={event => field('start', event.target.value)} /></label>
              <label>End date (optional)<input type="date" min={draft.start} value={draft.end} onChange={event => field('end', event.target.value)} /><small>Leave blank to repeat automatically.</small></label>
            </div>
            {dialog.mode === 'edit' && <p className="incentive-edit-note">Changes apply to the current incentive period. Completed periods retain their original settings.</p>}
            <fieldset className="incentive-promoters"><legend>Assign promoters <span>{draft.promoterIds.length} selected</span></legend>
              <div className="search-field"><Search aria-hidden="true" /><input aria-label="Search promoters" placeholder="Search name, employee ID or store" value={promoterQuery} onChange={event => setPromoterQuery(event.target.value)} /></div>
              <label className="incentive-select-all"><input type="checkbox" disabled={!filteredPromoters.length} checked={selectedVisible} onChange={event => togglePromoters(filteredPromoters.map(person => person.id), event.target.checked)} />Select all visible</label>
              <div className="incentive-promoter-list">{filteredPromoters.map(person => <label key={person.id}><input type="checkbox" checked={draft.promoterIds.includes(person.id)} onChange={event => togglePromoters([person.id], event.target.checked)} /><span>{person.name}<small className="incentive-secondary">{[person.employeeCode, person.location].filter(Boolean).join(' / ')}</small></span></label>)}{!filteredPromoters.length && <p className="empty">No promoters match your search.</p>}</div>
            </fieldset>
          </> : dialog.mode === 'details' ? <div className="incentive-detail-body"><dl><dt>Name</dt><dd>{dialog.row.incentive_name}</dd><dt>Type</dt><dd>{types[dialog.row.incentive_type]}</dd><dt>Product</dt><dd>{productName(dialog.row.product_id)}</dd><dt>Target</dt><dd>{dialog.row.target_quantity ?? '\u2014'}</dd><dt>Reward</dt><dd>{money(dialog.row.fixed_reward ?? dialog.row.rate_per_packet)}{dialog.row.rate_per_packet != null ? ' per packet' : ''}</dd><dt>Period</dt><dd>{dialog.row.start_date} to {dialog.row.end_date || 'Recurring'}</dd></dl><h3>Assigned promoters ({assigned(dialog.row.id).length})</h3><ul>{assigned(dialog.row.id).map(a => <li key={a.id}>{a.promoter_name}</li>)}</ul></div>
          : dialog.mode === 'status' ? <div className="incentive-detail-body"><p><strong>{dialog.row.incentive_name}</strong></p><p>{dialog.active ? 'Resume earning incentives on new sales from now.' : 'Pause future incentive earnings immediately. Sales already eligible retain their incentive.'}</p></div>
          : dialog.mode === 'end' ? <div className="formgrid"><label className="incentive-wide">Incentive<input readOnly value={dialog.row.incentive_name} /></label><label className="incentive-wide">Last eligible date<input autoFocus type="date" required min={dialog.row.start_date > businessDateKey() ? dialog.row.start_date : businessDateKey()} value={dialog.end} onChange={event => setDialog(value => ({ ...value, end: event.target.value }))} /></label></div>
          : <div className="incentive-detail-body"><dl><dt>Promoter</dt><dd>{dialog.row.promoter_name}</dd><dt>Incentive</dt><dd>{dialog.row.incentive_name}</dd><dt>Period</dt><dd>{dialog.row.period_start}{dialog.row.period_end && ` to ${dialog.row.period_end}`}</dd><dt>Amount</dt><dd><strong>{money(dialog.row.amount ?? dialog.row.settled_amount)}</strong></dd></dl></div>}
          </div>
          {formError && <p className="error" role="alert">{formError}</p>}
          <footer><button type="button" className="plain" disabled={saving} onClick={() => setDialog(null)}>{dialog.mode === 'details' ? 'Close' : 'Cancel'}</button>{dialog.mode !== 'details' && <button type="submit" className="blue" disabled={saving}>{saving ? 'Saving...' : dialog.mode === 'create' ? 'Create incentive' : dialog.mode === 'edit' ? 'Save changes' : dialog.mode === 'status' ? (dialog.active ? 'Activate' : 'Deactivate') : dialog.mode === 'end' ? 'Save end date' : 'Confirm'}</button>}</footer>
        </form>
      </section>
    </div>}
  </>;
}
