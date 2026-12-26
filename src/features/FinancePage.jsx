import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Filter, RefreshCw, Upload } from 'lucide-react';
import { financeApi } from '../core/api.js';
import { financeImportError, importFinanceFile } from './financeImportClient.js';
import './finance.css';

const dimensions = { brand: 'Brand', city: 'City', region: 'Region', state: 'State',
  party_name: 'Party name', party_code: 'Party code', item_name: 'Item name', item_code: 'Item code',
  sku: 'SKU', voucher_type: 'Voucher type', voucher_no: 'Voucher no.', ledger: 'Ledger', source_name: 'Source' };
const numericColumns = { quantity: 'Quantity', alt_quantity: 'Alt. quantity', rate: 'Rate', value: 'Value' };
const numericFilters = Object.fromEntries(Object.entries(numericColumns).flatMap(([key, label]) =>
  [[key + '_min', label + ' min'], [key + '_max', label + ' max']]));
const initialFilters = { from: '', to: '', ...Object.fromEntries(
  [...Object.keys(dimensions), ...Object.keys(numericFilters)].map(key => [key, ''])) };
const columns = { source_name: 'Source.Name', transaction_date: 'DATE', party_name: 'PARTY NAME',
  party_code: 'PARTY CODE', item_name: 'ITEM NAME', item_code: 'ITEM CODE', quantity: 'QUANTITY',
  alt_quantity: 'ALT. QUANTITY', rate: 'RATE', value: 'VALUE', voucher_type: 'VOUCHER TYPE',
  voucher_no: 'VOUCHER NO.', ledger: 'LEDGER', sku: 'SKU', brand: 'Brand', city: 'City', region: 'Region', state: 'State' };
const exactFilters = new Set(['brand', 'city', 'region', 'state', 'party_code', 'item_code', 'voucher_no', 'sku']);
const statuses = { RECEIVING: 'Receiving rows', QUEUED: 'Pending', COMPLETED: 'Completed', FAILED: 'Failed' };
const timeFormat = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
const numberFormat = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 18 });
const number = value => numberFormat.format(value ?? '0');

export default function FinancePage() {
  const [draft, setDraft] = useState(initialFilters);
  const [filters, setFilters] = useState(initialFilters);
  const [showFilters, setShowFilters] = useState(false);
  const [cursors, setCursors] = useState([null]);
  const page = cursors.length - 1;
  const [size, setSize] = useState(25);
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
    const cursor = cursors[cursors.length - 1];
    if (cursor) params.set('cursor', cursor);
    params.set('size', String(size));
    financeApi.entries(params, controller.signal).then(data => {
      if (!controller.signal.aborted) setReport(data);
    }).catch(error => {
      if (!controller.signal.aborted) {
        setReport(null);
        setReportError(error.message);
      }
    }).finally(() => {
      if (!controller.signal.aborted) setReportLoading(false);
    });
    return () => controller.abort();
  }, [query, cursors, size, revision]);

  useEffect(() => {
    const controller = new AbortController();
    let next;
    async function refresh() {
      try {
        const rows = await financeApi.imports(controller.signal);
        if (controller.signal.aborted) return;
        const newest = rows.filter(row => row.status === 'COMPLETED').map(row => row.id).join(',');
        if (completed.current !== null && newest !== completed.current) {
          setCursors([null]);
          setRevision(value => value + 1);
        }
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
      try {
        await importFinanceFile(file, setUploadNotice);
        queued++;
        setHistoryRevision(value => value + 1);
      } catch (error) {
        errors.push(file.name + ' — ' + financeImportError(error));
      }
    }
    input.value = '';
    setFiles([]);
    setUploading(false);
    setUploadErrors(errors);
    setUploadNotice(queued ? queued + (queued === 1 ? ' import queued.' : ' imports queued.') : '');
  }

  function apply(next) {
    setCursors([null]);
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
    <div className="pagehead"><h1 id="finance-title">Finance records</h1></div>
    <details className="panel finance-import" aria-labelledby="finance-import-title">
      <summary id="finance-import-title">Import data</summary>
      <p>Choose an XLSX or UTF-8 CSV file with all 18 headers. This browser reads the file and sends only the extracted rows for saving. Keep this tab open until the import is queued.</p>
      <p>Up to 1 crore rows and 512 MiB per file. Total capacity is 5 crore rows.</p>
      <form className="toolbar" onSubmit={upload}>
        <label>Files<input type="file" name="files" accept=".xlsx,.csv" multiple disabled={uploading}
          onChange={event => setFiles([...event.target.files])} /></label>
        <button className="green" disabled={uploading || !files.length}><Upload />Import rows</button>
      </form>
      {uploadNotice && <p role="status">{uploadNotice}</p>}
      {uploadErrors.length > 0 && <ul className="error" role="alert">{uploadErrors.map((message, index) => <li key={index}>{message}</li>)}</ul>}
    </details>

    <section className="panel finance-table" aria-label="Finance records">
      <div className="toolbar">
        <button className="plain" aria-expanded={showFilters} onClick={() => setShowFilters(open => !open)}><Filter />Filter {Object.values(filters).filter(Boolean).length || ''}</button>
        <button className="plain" onClick={() => { setCursors([null]); setRevision(n => n + 1); setHistoryRevision(n => n + 1); }}><RefreshCw />Refresh</button>
        <div className="spacer" />
        <label className="finance-export-format">Export format<select value={String(compressed)} onChange={event => setCompressed(event.target.value === 'true')}>
          <option value="true">Compressed CSV (.csv.gz)</option>
          <option value="false">CSV (.csv)</option>
        </select></label>
        <a className="finance-download" href={financeApi.exportUrl(exportQuery)} download><Download size={16} />Export rows</a>
      </div>
      {showFilters && <div className="finance-controls">
      <form onSubmit={event => {
        event.preventDefault();
        apply(Object.fromEntries(Object.entries(draft).map(([key, value]) => [key, value.trim()])));
      }}>
        <div className="finance-fields">
          <label>From<input type="date" value={draft.from} max={draft.to || undefined} onChange={event => change('from', event.target.value)} /></label>
          <label>To<input type="date" value={draft.to} min={draft.from || undefined} onChange={event => change('to', event.target.value)} /></label>
          {Object.entries(dimensions).map(([name, label]) => <label key={name}>{label}
            <input maxLength={128} placeholder={exactFilters.has(name) ? 'Exact match' : 'Contains'} value={draft[name]} onChange={event => change(name, event.target.value)} />
          </label>)}
          {Object.entries(numericFilters).map(([name, label]) => <label key={name}>{label}
            <input type="number" step="any" placeholder="Any" value={draft[name]} onChange={event => change(name, event.target.value)} />
          </label>)}
        </div>
        <div className="toolbar finance-actions">
          <button className="blue">Apply filters</button>
          <button className="plain" type="button" onClick={() => apply(initialFilters)}>Clear</button>
        </div>
      </form>
      </div>}
    {reportError && <p className="error" role="alert">{reportError}</p>}
      <div className="tablewrap finance-records" tabIndex={0} role="region" aria-label="Finance transaction table">
        <table><thead><tr>{Object.entries(columns).map(([key, label]) => <th key={key}>{label}</th>)}</tr></thead>
          <tbody>{display?.rows.map(row => <tr key={row.entry_id}>
            {Object.keys(columns).map(key => <td key={key}>{row[key] ?? '—'}</td>)}
          </tr>)}
          {!display?.rows.length && <tr><td colSpan={18} className="empty">{reportLoading ? 'Loading records…' : reportError ? 'Unable to load records.' : 'No records match the applied filters.'}</td></tr>}</tbody>
        </table>
      </div>
      <div className="pagination">
        <span>{display?.rows.length ? `Showing ${page * size + 1}–${page * size + display.rows.length} entries` : 'No entries'}</span>
        <div><label>Show <select value={size} onChange={event => { setSize(Number(event.target.value)); setCursors([null]); }}>
          {[25, 50, 100].map(count => <option key={count}>{count}</option>)}
        </select> entries</label>
          <button aria-label="Previous page" disabled={reportLoading || page === 0} onClick={() => setCursors(old => old.slice(0, -1))}><ChevronLeft /></button>
          <b>{page + 1}</b>
          <button aria-label="Next page" disabled={reportLoading || !display?.nextCursor} onClick={() => setCursors(old => [...old, display.nextCursor])}><ChevronRight /></button>
        </div>
      </div>
    </section>

    <details className="panel finance-table" aria-labelledby="finance-history-title">
      <summary className="finance-history-summary" id="finance-history-title">Recent imports</summary>
      <div className="toolbar finance-history-heading">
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
    </details>
  </div>;
}
