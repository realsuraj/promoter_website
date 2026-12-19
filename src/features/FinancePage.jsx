import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, RefreshCw, Upload } from 'lucide-react';
import { financeApi } from '../core/api.js';
import './finance.css';

const dimensions = { brand: 'Brand', city: 'City', region: 'Region', state: 'State' };
const initialFilters = { from: '', to: '', brand: '', city: '', region: '', state: '' };
const metrics = { rows: 'Rows', value: 'Total value', quantity: 'Quantity', alt_quantity: 'Alt. quantity' };
const statuses = { QUEUED: 'Pending', COMPLETED: 'Completed', FAILED: 'Failed' };
const timeFormat = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
const numberFormat = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 18 });
const number = value => numberFormat.format(value ?? '0');

function FinanceTable({ title, label, rows, identify, empty, select, bars = false }) {
  const max = bars ? rows.reduce((peak, row) => Math.max(peak, Math.abs(Number(row.value))), 0) : 0;
  return <section className="panel finance-table">
    <h2>{title}</h2>
    <div className="tablewrap" role="region" aria-label={title} tabIndex={0}>
      <table>
        <thead><tr><th>{label}</th><th>Rows</th><th>Quantity</th><th>Alt. quantity</th><th>Value</th></tr></thead>
        <tbody>{rows.map(row => {
          const key = identify(row);
          return <tr key={key}>
            <th scope="row">{select && key ? <button type="button" className="finance-link" onClick={() => select(key)}>{key}</button> : key || 'Unspecified'}</th>
            <td>{number(row.rows)}</td><td>{number(row.quantity)}</td><td>{number(row.alt_quantity)}</td>
            <td>{number(row.value)}{bars && max > 0 && <div className="finance-bar-track" aria-hidden="true">
              <span className={Number(row.value) < 0 ? 'negative' : ''} style={{ width: Math.abs(Number(row.value)) / max * 100 + '%' }} />
            </div>}</td>
          </tr>;
        })}</tbody>
      </table>
      {!rows.length && <p className="empty">{empty}</p>}
    </div>
  </section>;
}

export default function FinancePage() {
  const [draft, setDraft] = useState(initialFilters);
  const [filters, setFilters] = useState(initialFilters);
  const [group, setGroup] = useState('brand');
  const [report, setReport] = useState(null);
  const [reportError, setReportError] = useState('');
  const [reportLoading, setReportLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [historyRevision, setHistoryRevision] = useState(0);
  const [jobs, setJobs] = useState(null);
  const [historyError, setHistoryError] = useState('');
  const [files, setFiles] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [uploadNotice, setUploadNotice] = useState('');
  const [uploadErrors, setUploadErrors] = useState([]);
  const [compressed, setCompressed] = useState(true);
  const completed = useRef(null);
  const query = useMemo(() => new URLSearchParams(Object.entries(filters).filter(([, value]) => value)), [filters]);

  useEffect(() => {
    const controller = new AbortController();
    setReportLoading(true);
    setReportError('');
    const params = new URLSearchParams(query);
    params.set('group', group);
    financeApi.dashboard(params, controller.signal).then(setReport).catch(error => {
      if (!controller.signal.aborted) {
        setReport(null);
        setReportError(error.message);
      }
    }).finally(() => {
      if (!controller.signal.aborted) setReportLoading(false);
    });
    return () => controller.abort();
  }, [query, group, revision]);

  useEffect(() => {
    const controller = new AbortController();
    let next;
    async function refresh() {
      try {
        const rows = await financeApi.imports(controller.signal);
        if (controller.signal.aborted) return;
        const newest = rows.filter(row => row.status === 'COMPLETED').map(row => row.id).join(',');
        if (completed.current !== null && newest !== completed.current) setRevision(value => value + 1);
        completed.current = newest;
        setJobs(rows);
        setHistoryError('');
        if (rows.some(row => row.status === 'QUEUED')) next = window.setTimeout(refresh, 4000);
      } catch (error) {
        if (!controller.signal.aborted) {
          setHistoryError(error.message);
          next = window.setTimeout(refresh, 10000);
        }
      }
    }
    void refresh();
    return () => {
      controller.abort();
      window.clearTimeout(next);
    };
  }, [historyRevision]);

  async function upload(event) {
    event.preventDefault();
    if (uploading || !files.length) return;
    const input = event.currentTarget.elements.files;
    const errors = [];
    let queued = 0;
    setUploading(true);
    setUploadErrors([]);
    for (const file of files) {
      if (file.size > 512 * 1024 * 1024) {
        errors.push(file.name + ' exceeds 512 MiB.');
        continue;
      }
      setUploadNotice('Uploading ' + file.name + '…');
      try {
        await financeApi.upload(file);
        queued++;
        setHistoryRevision(value => value + 1);
      } catch (error) {
        errors.push(file.name + ' — ' + error.message);
      }
    }
    input.value = '';
    setFiles([]);
    setUploading(false);
    setUploadErrors(errors);
    setUploadNotice(queued ? queued + (queued === 1 ? ' file queued.' : ' files queued.') : '');
  }

  function apply(next) {
    setDraft(next);
    setFilters(next);
  }

  function change(name, value) {
    setDraft(current => ({ ...current, [name]: value }));
  }

  const exportQuery = new URLSearchParams(query);
  exportQuery.set('compressed', String(compressed));
  const display = reportLoading ? null : report;
  return <div className="finance-page" role="region" aria-labelledby="finance-title" tabIndex={0}>
    <div className="pagehead"><h1 id="finance-title">Finance reports &amp; imports</h1></div>
    <section className="panel finance-controls" aria-label="Finance filters and export">
      <form onSubmit={event => {
        event.preventDefault();
        apply(Object.fromEntries(Object.entries(draft).map(([key, value]) => [key, value.trim()])));
      }}>
        <div className="finance-fields">
          <label>From<input type="date" value={draft.from} max={draft.to || undefined} onChange={event => change('from', event.target.value)} /></label>
          <label>To<input type="date" value={draft.to} min={draft.from || undefined} onChange={event => change('to', event.target.value)} /></label>
          {Object.entries(dimensions).map(([name, label]) => <label key={name}>{label}
            <input maxLength={128} placeholder="All" value={draft[name]} onChange={event => change(name, event.target.value)} />
          </label>)}
        </div>
        <div className="toolbar finance-actions">
          <button className="blue">Apply filters</button>
          <button className="plain" type="button" onClick={() => apply(initialFilters)}>Clear</button>
          <div className="spacer" />
          <label className="finance-export-format">Export format<select value={String(compressed)} onChange={event => setCompressed(event.target.value === 'true')}>
            <option value="true">Compressed CSV (.csv.gz)</option>
            <option value="false">CSV (.csv)</option>
          </select></label>
          <a className="finance-download" href={financeApi.exportUrl(exportQuery)} download><Download size={16} />Export rows</a>
        </div>
      </form>
    </section>

    {reportError && <p className="error" role="alert">{reportError}</p>}
    {reportLoading && <p role="status">Loading finance totals…</p>}
    {display && <>
      <dl className="finance-metrics">
        {Object.entries(metrics).map(([key, label]) => <div className="panel" key={key}>
          <dt>{label}</dt><dd>{number(display.totals[key])}</dd>
        </div>)}
      </dl>
      <FinanceTable title="Monthly activity" label="Month" rows={display.months} identify={row => row.month}
        empty="No rows match the applied filters." bars />
      <label className="finance-breakdown">Group by<select value={group} onChange={event => setGroup(event.target.value)}>
        {Object.entries(dimensions).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></label>
      <FinanceTable title={'Top 20 by value · ' + dimensions[group]} label={dimensions[group]} rows={display.breakdown}
        identify={row => row.label} empty="No groups match the applied filters."
        select={value => apply({ ...filters, [group]: value })} />
    </>}

    <section className="panel finance-import" aria-labelledby="finance-import-title">
      <h2 id="finance-import-title">Import data</h2>
      <p>Choose XLSX workbooks or UTF-8 CSV files up to 512 MiB each. For large imports, use CSV batches. Include the 18 finance column headers in each populated worksheet or CSV.</p>
      <form className="toolbar" onSubmit={upload}>
        <label>Files<input type="file" name="files" accept=".xlsx,.csv" multiple disabled={uploading}
          onChange={event => setFiles([...event.target.files])} /></label>
        <button className="green" disabled={uploading || !files.length}><Upload />Import files</button>
      </form>
      {uploadNotice && <p role="status">{uploadNotice}</p>}
      {uploadErrors.length > 0 && <ul className="error" role="alert">{uploadErrors.map((message, index) => <li key={index}>{message}</li>)}</ul>}
    </section>

    <section className="panel finance-table" aria-labelledby="finance-history-title">
      <div className="toolbar finance-history-heading">
        <h2 id="finance-history-title">Recent imports</h2>
        <button className="plain" onClick={() => {
          setHistoryRevision(value => value + 1);
          setRevision(value => value + 1);
        }}><RefreshCw />Refresh</button>
      </div>
      {historyError && <p className="error" role="alert">{historyError}</p>}
      <div className="tablewrap" role="region" aria-label="Import history" tabIndex={0}>
        <table>
          <thead><tr><th>File</th><th>Uploaded</th><th>Status</th><th>Rows</th><th>Details</th></tr></thead>
          <tbody>{jobs?.map(job => <tr key={job.id}>
            <td>{job.filename}</td><td>{timeFormat.format(new Date(job.created_at))}</td>
            <td>{statuses[job.status]}</td><td>{job.row_count == null ? '—' : number(job.row_count)}</td>
            <td className="finance-import-detail">{job.error}</td>
          </tr>)}</tbody>
        </table>
        {!jobs?.length && <p className="empty">{jobs ? 'No finance files have been imported.' : 'Loading imports…'}</p>}
      </div>
    </section>
  </div>;
}
