import React, { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Eye, ChevronLeft, ChevronRight, Download, RefreshCw, Search } from 'lucide-react';
import { request } from '../core/api.js';
import RowActions from '../shared/RowActions.jsx';
import SqlImport from './SqlImport.jsx';
import './event-management.css';

const actions = {
  CREATE: 'Created', UPDATE: 'Updated', DELETE: 'Deleted', IMPORT: 'Imported', EXPORT: 'Exported',
  SIGN_IN: 'Signed in', CHANGE_PASSWORD: 'Changed password',
};
const resources = {
  ADMIN: 'Admin account', PRODUCT: 'Product', INVENTORY: 'Inventory', LOCATION: 'Store',
  PROMOTER: 'Promoter', CATEGORY: 'Product category', SALES: 'Sales', ATTENDANCE: 'Attendance',
  MOBILE_IMPORT: 'Sales and presence CSV', LOGIN_CSV: 'Promoter login CSV', AUDIT_LOG: 'Event log',
  BACKUP: 'Full backup', SETTINGS: 'Settings',
};
const outcomes = { SUCCEEDED: 'Succeeded', FAILED: 'Failed' };
const actorRoles = { SUPER_ADMIN: 'Super admin', ADMIN: 'Admin', PROMOTER_MANAGER: 'Promoter manager', INVENTORY_MANAGER: 'Inventory manager', PROMOTER: 'Promoter' };
const fieldLabels = {
  sku: 'SKU', imageUrl: 'Image URL', fileCount: 'Files uploaded', sizeBytes: 'File size in bytes',
  rows: 'CSV rows', changedRecords: 'Changed records', additionalChangedRecords: 'Additional changed records',
  totals: 'Import totals', productIds: 'Product IDs', reportFrom: 'Export from', reportTo: 'Export to',
  locationSamplesAdded: 'GPS fixes added', locationSamplesSkipped: 'GPS fixes skipped',
  presenceAdded: 'Check-ins added', presenceSkipped: 'Check-ins skipped', presenceUpdated: 'Checkouts added',
  location: 'Store name', locationName: 'Store name', locationId: 'Store ID',
  locationIds: 'Store IDs', saleLocation: 'Store name', stockByLocation: 'Stock by store',
  kioskStock: 'Store units', boxes: 'Cartons', pcs: 'Pcs', looseMinis: 'Pcs',
  mondayOnly: 'Monday-only promoter inventory updates',
};
const emptyFilter = { from: '', to: '', action: '', resource: '', outcome: '', search: '' };
const timestamp = new Intl.DateTimeFormat(undefined, {dateStyle: 'medium', timeStyle: 'short'});

function label(key) {
  return fieldLabels[key] || key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^\w/, char => char.toUpperCase());
}

function formatted(value) {
  if (value == null || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) return value.length ? value.map(formatted).join(', ') : '—';
  if (typeof value === 'object') {
    return Object.entries(value).filter(([, item]) => item != null && item !== '')
      .map(([key, item]) => `${label(key)} – ${formatted(item)}`).join(' · ') || '—';
  }
  return String(value);
}

function asQuery(filters) {
  const { from, to, ...values } = filters;
  if (from) values.from = new Date(from + 'T00:00:00').toISOString();
  if (to) {
    const next = new Date(to + 'T00:00:00');
    next.setDate(next.getDate() + 1);
    values.to = next.toISOString();
  }
  return Object.fromEntries(Object.entries(values).filter(([, value]) => value.trim()));
}

function Options({values}) {
  return Object.entries(values).map(([value, text]) => <option key={value} value={value}>{text}</option>);
}

function EventDetails({id}) {
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let current = true;
    request('/admin/audit-events/' + id).then(data => { if (current) setDetail(data); })
      .catch(failure => { if (current) setError(failure.message); });
    return () => { current = false; };
  }, [id, retry]);
  if (error) return <div className="audit-details"><p className="error" role="alert">{error}</p>
    <button className="plain" onClick={() => { setError(''); setRetry(value => value + 1); }}>Retry details</button></div>;
  if (!detail) return <p className="audit-details" role="status">Loading event details…</p>;
  const { changes, details } = detail.payload;
  const { changedRecords, ...metadata } = details;
  const entries = Object.entries(metadata).filter(([key, value]) => key !== 'additionalChangedRecords' || value > 0);
  return <section className="audit-details" id={'audit-details-' + id} aria-label={'Event ' + id + ' details'}>
    <dl className="audit-metadata">
      <div><dt>Event ID</dt><dd>{id}</dd></div>
      <div><dt>Account role</dt><dd>{actorRoles[detail.actorRole] || detail.actorRole}</dd></div>
      <div><dt>Actor ID</dt><dd>{detail.actorId}</dd></div>
      {detail.recordId && <div><dt>Record ID</dt><dd>{detail.recordId}</dd></div>}
      <div><dt>Recorded at (UTC)</dt><dd><time dateTime={detail.occurredAt}>{detail.occurredAt}</time></dd></div>
    </dl>
    {!!changes.length && <div className="audit-changes">
      <h3>Field changes</h3>
      <table><thead><tr><th scope="col">Field</th><th scope="col">Before</th><th scope="col">After</th></tr></thead>
        <tbody>{changes.map(change => <tr key={change.field}><th scope="row">{label(change.field)}</th>
          <td>{formatted(change.before)}</td><td>{formatted(change.after)}</td></tr>)}</tbody>
      </table>
    </div>}
    {!!entries.length && <dl className="audit-metadata audit-event-data">
      {entries.map(([key, value]) => <div key={key}><dt>{label(key)}</dt><dd>{formatted(value)}</dd></div>)}
    </dl>}
    {!!changedRecords?.length && <div className="audit-changes">
      <h3>Records changed by import</h3>
      <ul>{changedRecords.map((record, index) => {
        const { type, ...identity } = record;
        return <li key={record.recordId + '-' + index}><strong>{type}</strong><span>{formatted(identity)}</span></li>;
      })}</ul>
    </div>}
  </section>;
}

export default function EventManagementPage({ onImported, navigation }) {
  const [draft, setDraft] = useState(emptyFilter);
  const [filter, setFilter] = useState({});
  const [data, setData] = useState({events: [], nextBefore: null});
  const [cursors, setCursors] = useState([null]);
  const [revision, setRevision] = useState(0);
  const [open, setOpen] = useState(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const [filterError, setFilterError] = useState('');
  const before = cursors.at(-1);
  const tableViewport = useRef(null);

  useLayoutEffect(() => {
    tableViewport.current.scrollTop = 0;
  }, [before, filter]);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError('');
    setOpen(null);
    const params = new URLSearchParams(filter);
    if (before !== null) params.set('before', String(before));
    request('/admin/audit-events?' + params)
      .then(result => { if (current) setData(result); })
      .catch(failure => { if (current) { setError(failure.message); setData({events: [], nextBefore: null}); } })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [filter, before, revision]);

  function refresh() {
    setCursors([null]);
    setRevision(value => value + 1);
  }

  function apply(event) {
    event.preventDefault();
    if (draft.from && draft.to && draft.from > draft.to) {
      setFilterError('The end date must be on or after the start date.');
      return;
    }
    setFilterError('');
    setFilter(asQuery(draft));
    setCursors([null]);
  }

  function reset() {
    setDraft(emptyFilter);
    setFilter({});
    setFilterError('');
    setCursors([null]);
  }

  async function exportCsv() {
    setExporting(true);
    setError('');
    try {
      const { csv } = await request('/admin/audit-events/export', 'POST', filter);
      const url = URL.createObjectURL(new Blob([csv], {type: 'text/csv;charset=utf-8'}));
      const download = document.createElement('a');
      download.href = url;
      download.download = 'event-log-' + new Date().toISOString().slice(0, 10) + '.csv';
      download.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      refresh();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setExporting(false);
    }
  }

  const update = key => event => setDraft(value => ({...value, [key]: event.target.value}));
  return <>
    <div className="pagehead"><div><h1>Settings</h1><p>Audit trail</p></div></div>
    {navigation}
    <SqlImport onImported={onImported} onFinished={refresh} />
    <section className="panel table-panel audit-panel" aria-label="Event log">
      <div className="table-controls">
        <form className="audit-filters" onSubmit={apply}>
          <label className="audit-search">Search<input value={draft.search} onChange={update('search')} maxLength={160} placeholder="Admin, record name or ID" /></label>
          <label>From<input type="date" value={draft.from} onChange={update('from')} /></label>
          <label>To<input type="date" value={draft.to} onChange={update('to')} /></label>
          <label>Action<select value={draft.action} onChange={update('action')}><option value="">All actions</option><Options values={actions} /></select></label>
          <label>Record type<select value={draft.resource} onChange={update('resource')}><option value="">All record types</option><Options values={resources} /></select></label>
          <label>Outcome<select value={draft.outcome} onChange={update('outcome')}><option value="">All outcomes</option><Options values={outcomes} /></select></label>
          <div className="audit-tools">
            <button className="blue" type="submit"><Search />Apply filters</button>
            <button className="plain" type="button" onClick={reset}>Clear</button>
          </div>
        </form>
        {filterError && <p className="error audit-error" role="alert">{filterError}</p>}
        {error && <p className="error audit-error" role="alert">{error}</p>}
        <div className="audit-toolbar">
          <span>Times shown in {timestamp.resolvedOptions().timeZone}</span>
          <button className="plain" onClick={refresh} disabled={loading}><RefreshCw />Refresh</button>
          <button className="blue" onClick={exportCsv} disabled={loading || exporting || !data.events.length}>
            <Download />{exporting ? 'Exporting…' : 'Export filtered CSV'}
          </button>
        </div>
      </div>
      <div ref={tableViewport} className="tablewrap" role="region" aria-label="Event log table" tabIndex={0}>
        <table className="audit-table" aria-busy={loading}>
          <thead><tr><th scope="col">When</th><th scope="col">Changed by</th><th scope="col">Action</th>
            <th scope="col">Record</th><th scope="col">Outcome</th><th scope="col">Details</th></tr></thead>
          <tbody>
            {loading || !data.events.length ? <tr><td colSpan="6" className="empty">{loading ? 'Loading events…' : 'No events match these filters.'}</td></tr>
              : data.events.map(event => <Fragment key={event.id}>
                <tr>
                  <td><time dateTime={event.occurredAt}>{timestamp.format(new Date(event.occurredAt))}</time></td>
                  <td><strong>{event.actorName}</strong><small>{event.actorLogin}{event.actorRole === 'PROMOTER' && ' · Promoter'}</small></td>
                  <td>{event.outcome === 'FAILED' && event.action === 'IMPORT' ? 'Import attempted' : actions[event.action] || event.action}</td>
                  <td><strong>{event.recordLabel || resources[event.resource]}</strong>
                    {event.recordLabel && <small>{resources[event.resource] || event.resource}</small>}</td>
                  <td><span className={'audit-status ' + (event.outcome === 'FAILED' ? 'audit-failed' : '')}>{outcomes[event.outcome]}</span></td>
                  <td><RowActions label={`More actions for ${event.recordLabel || 'event ' + event.id}`} items={[
                    { label: open === event.id ? 'Hide details' : 'View details', icon: Eye, onSelect: () => setOpen(open === event.id ? null : event.id) },
                  ]} /></td>
                </tr>
                {open === event.id && <tr className="audit-expanded"><td colSpan="6"><EventDetails id={event.id} /></td></tr>}
              </Fragment>)}
          </tbody>
        </table>
      </div>
      <footer className="audit-pagination">
        <span>Page {cursors.length}</span>
        <button className="plain" disabled={loading || cursors.length === 1} onClick={() => setCursors(values => values.slice(0, -1))}>
          <ChevronLeft />Previous</button>
        <button className="plain" disabled={loading || data.nextBefore === null} onClick={() => setCursors(values => [...values, data.nextBefore])}>
          Next<ChevronRight /></button>
      </footer>
    </section>
  </>;
}
