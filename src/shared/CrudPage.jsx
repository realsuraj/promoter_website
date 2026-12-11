import React, { useEffect, useMemo, useState } from 'react';
import {
  Plus, Filter, Download, Eye, Pencil, Trash2, X, ChevronLeft, Warehouse,
  ChevronRight, RefreshCw, KeyRound,
} from 'lucide-react';
import { repository, demo, updateProductLocationStocks } from '../core/api.js';
import { modules } from '../features/modules.js';

const today = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};
const initialExport = () => ({
  name: 'sales-export',
  rangeType: 'days',
  fromDay: today(),
  toDay: today(),
  fromTime: '00:00',
  toTime: '23:59',
});

function recordDate(record) {
  if (record.createdAt && String(record.createdAt).length > 10) {
    const value = new Date(record.createdAt);
    if (!Number.isNaN(value.getTime())) {
      return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
    }
  }
  const value = record.createdAt || record.date || '';
  return String(value).slice(0, 10);
}

function recordTime(record) {
  if (record.createdAt && String(record.createdAt).length > 10) {
    const value = new Date(record.createdAt);
    if (!Number.isNaN(value.getTime())) {
      return `${String(value.getHours()).padStart(2, '0')}:${String(value.getMinutes()).padStart(2, '0')}`;
    }
    return String(record.createdAt).slice(11, 16);
  }
  if (record.time) return String(record.time).slice(0, 5);
  return '00:00';
}

function displayDate(record) {
  const value = record.createdAt && String(record.createdAt).length > 10
    ? new Date(record.createdAt)
    : null;
  return value && !Number.isNaN(value.getTime())
    ? new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'short', day: '2-digit' }).format(value)
    : recordDate(record);
}

function displayTime(record) {
  const value = record.createdAt && String(record.createdAt).length > 10
    ? new Date(record.createdAt)
    : null;
  return value && !Number.isNaN(value.getTime())
    ? new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(value)
    : recordTime(record);
}

export default function CrudPage({ config, onExportAccess }) {
  const repo = useMemo(
    () => repository(config.resource, config.seed),
    [config],
  );
  const [rows, setRows] = useState([]);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [salesFilters, setSalesFilters] = useState({ promoter: '', product: '', fromDate: '', toDate: '', minAmount: '', maxAmount: '', amountOrder: '' });
  const [filter, setFilter] = useState(false);
  const [selected, setSelected] = useState([]);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(20);
  const [sort, setSort] = useState(null);
  const [modal, setModal] = useState(null);
  const [exportOptions, setExportOptions] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [stockProduct, setStockProduct] = useState(null);
  const [stockValues, setStockValues] = useState([]);
  const [locationOptions, setLocationOptions] = useState([]);
  const [locationError, setLocationError] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      setRows(await repo.list());
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, [repo]);

  useEffect(() => {
    if (!['products', 'promoters'].includes(config.resource)) {
      setLocationOptions([]);
      return undefined;
    }
    let current = true;
    repository('locations', modules.locations.seed).list()
      .then(locations => {
        if (!current) return;
        setLocationOptions(locations);
        setLocationError('');
      })
      .catch(failure => current && setLocationError(failure.message));
    return () => { current = false; };
  }, [config.resource]);

  const filtered = useMemo(() => {
    const result = rows.filter((row) =>
      (!status || row.status === status) &&
      (config.resource !== 'sales' || (
        (!salesFilters.promoter || row.promoter === salesFilters.promoter) &&
        (!salesFilters.product || String(row.product || '').split(',').map((product) => product.trim()).includes(salesFilters.product)) &&
        (!salesFilters.fromDate || recordDate(row) >= salesFilters.fromDate) &&
        (!salesFilters.toDate || recordDate(row) <= salesFilters.toDate) &&
        (salesFilters.minAmount === '' || Number(row.amount) >= Number(salesFilters.minAmount)) &&
        (salesFilters.maxAmount === '' || Number(row.amount) <= Number(salesFilters.maxAmount))
      )) &&
      Object.values(row).some((value) =>
        String(value).toLowerCase().includes(query.toLowerCase()),
      ),
    );
    if (config.resource === 'sales' && salesFilters.amountOrder) {
      result.sort((a, b) => (Number(a.amount) - Number(b.amount)) * (salesFilters.amountOrder === 'highest' ? -1 : 1));
      return result;
    }
    return sort
      ? result.sort((a, b) =>
          String(a[sort.key] ?? '').localeCompare(
            String(b[sort.key] ?? ''), undefined, { numeric: true },
          ) * sort.dir,
        )
      : result;
  }, [rows, query, status, sort, config.resource, salesFilters]);

  function resetFilters() {
    setQuery('');
    setStatus('');
    setSalesFilters({ promoter: '', product: '', fromDate: '', toDate: '', minAmount: '', maxAmount: '', amountOrder: '' });
    setSort(null);
    setPage(1);
  }

  function updateSalesFilter(key, value) {
    setSalesFilters((currentFilters) => ({ ...currentFilters, [key]: value }));
    setPage(1);
  }

  const pages = Math.max(1, Math.ceil(filtered.length / size));
  const current = Math.min(page, pages);
  const visible = filtered.slice((current - 1) * size, current * size);
  const protectedRecord = !demo && ['sales', 'attendance'].includes(config.resource);

  function open(mode, row) {
    setModal({
      mode,
      row: row
        ? { ...row }
        : Object.fromEntries(config.fields.map((field) => [
            field.key,
            field.type === 'select'
              ? field.options[0]
            : field.key === 'geofenceRadiusMeters' ? 10
              : field.key === 'locationId' ? (locationOptions[0]?.id || '')
              : config.resource === 'products' && field.key === 'price' ? 0
                : '',
          ])),
    });
    setError('');
  }

  async function save(event) {
    event.preventDefault();
    if (config.resource === 'products' && modal.row.productType === 'SALE' && Number(modal.row.price) <= 0 && modal.row.status === 'Active') {
      setError('Enter a selling price before activating a sale product.');
      return;
    }
    setBusy(true);
    try {
      const record = config.resource === 'products' && !modal.row.id
        ? {
            ...modal.row,
            locationStocks: locationOptions.map(location => ({ locationId: location.id, locationName: location.name, stock: 0 })),
            stock: 0,
            stockByLocation: locationOptions.map(location => `${location.name}: 0`).join(' · '),
          }
        : modal.row;
      await repo.save(record);
      setModal(null);
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function saveLocationStocks(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const stockLocations = locationOptions.map(location => ({
        locationId: location.id,
        locationName: location.name,
        stock: stockValues.find(value => value.locationId === location.id)?.stock ?? 0,
      }));
      const unassigned = stockProduct.locationStocks?.find(location => location.locationId === '__unassigned__');
      if (unassigned) stockLocations.push(unassigned);
      await updateProductLocationStocks({ ...stockProduct, locationStocks: stockLocations }, stockValues);
      setStockProduct(null);
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(ids) {
    if (!window.confirm(`Delete ${ids.length} record(s)?`)) return;
    setBusy(true);
    try {
      for (const id of ids) await repo.remove(id);
    } catch (e) {
      setError(e.message);
    } finally {
      setSelected([]);
      setBusy(false);
      await load();
    }
  }

  function exportCsv(options) {
    const escape = (value) => `"${String(value ?? '').replace(/^[=+@-]/, "'$&").replaceAll('"', '""')}"`;
    let exportRows = filtered;
    if (config.resource === 'sales' && options) {
      exportRows = filtered.filter((row) => {
        if (options.rangeType === 'days') {
          const date = recordDate(row);
          return date >= options.fromDay && date <= options.toDay;
        }
        const time = recordTime(row);
        return options.fromTime <= options.toTime
          ? time >= options.fromTime && time <= options.toTime
          : time >= options.fromTime || time <= options.toTime;
      });
    }
    const csv = [
      config.fields.map((field) => escape(field.label)).join(','),
      ...exportRows.map((row) =>
        config.fields.map((field) => escape(
          config.resource === 'sales' && field.key === 'date' ? displayDate(row)
            : config.resource === 'sales' && field.key === 'time' ? displayTime(row)
              : field.key === 'locationId' ? row.location || locationOptions.find(location => location.id === row.locationId)?.name || row.locationId
                : row[field.key],
        )).join(','),
      ),
    ].join('\n');
    const url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' }));
    const anchor = document.createElement('a');
    const name = (options?.name || config.resource)
      .trim()
      .replace(/[\\/:*?"<>|]+/g, '-')
      .replace(/\s+/g, '-');
    anchor.href = url;
    anchor.download = `${name || config.resource}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
    setExportOptions(null);
  }

  function beginExport() {
    setError('');
    if (config.resource === 'sales') setExportOptions(initialExport());
    else exportCsv();
  }

  function submitExport(event) {
    event.preventDefault();
    if (exportOptions.rangeType === 'days' && exportOptions.fromDay > exportOptions.toDay) {
      setError('The end date must be on or after the start date.');
      return;
    }
    if (!exportOptions.name.trim()) {
      setError('Enter a name for the export file.');
      return;
    }
    setError('');
    exportCsv(exportOptions);
  }

  return <>
    <div className="pagehead">
      <h1>{config.title} <small>List</small></h1>
      <span>Home / {config.title}</span>
    </div>
    {config.resource === 'locations' && <div className="notice">This is the shared kiosk master list. Promoters and product stock both use these locations, so choose from this list to keep assignments aligned. Locations in use cannot be deleted.</div>}
    {config.resource === 'promoters' && <div className="notice">Choose the promoter’s kiosk from Locations. Product stock uses the same master list.</div>}
    {config.resource === 'products' && <div className="notice">Stock is maintained separately for each location in the master list. Sale products are inactive until a selling price is entered; set each kiosk’s opening stock before issuing promoter access files.</div>}
    {protectedRecord && <div className="notice">Live transactional records are read-only until approved correction and reversal APIs are integrated.</div>}
    <section className="panel">
      <div className="toolbar">
        {!protectedRecord && <button className="green" onClick={() => open('new')}><Plus />New</button>}
        {selected.length > 0 && !protectedRecord && <button className="red" disabled={busy} onClick={() => remove(selected)}><Trash2 />{selected.length} selected · Delete</button>}
        <button className="blue" onClick={() => setFilter(!filter)}><Filter />Filter</button>
        <button className="plain" onClick={load}><RefreshCw />Refresh</button>
        <div className="spacer" />
        <input aria-label="Search records" placeholder="Search records…" value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} />
        <button className="blue" onClick={beginExport}><Download />Export</button>
      </div>
      {filter && <div className="filters">
        <label>Status <select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
          <option value="">All statuses</option>
          {[...new Set(rows.map((row) => row.status))].filter(Boolean).map((item) => <option key={item}>{item}</option>)}
        </select></label>
        {config.resource === 'sales' && <>
          <label>Promoter <select value={salesFilters.promoter} onChange={(event) => updateSalesFilter('promoter', event.target.value)}>
            <option value="">All promoters</option>
            {[...new Set(rows.map((row) => row.promoter).filter(Boolean))].sort().map((item) => <option key={item}>{item}</option>)}
          </select></label>
          <label>Product <select value={salesFilters.product} onChange={(event) => updateSalesFilter('product', event.target.value)}>
            <option value="">All products</option>
            {[...new Set(rows.flatMap((row) => String(row.product || '').split(',').map((product) => product.trim())).filter(Boolean))].sort().map((item) => <option key={item}>{item}</option>)}
          </select></label>
          <label>From date <input type="date" value={salesFilters.fromDate} onChange={(event) => updateSalesFilter('fromDate', event.target.value)} /></label>
          <label>To date <input type="date" value={salesFilters.toDate} onChange={(event) => updateSalesFilter('toDate', event.target.value)} /></label>
          <label>Min amount <input type="number" min="0" placeholder="Any" value={salesFilters.minAmount} onChange={(event) => updateSalesFilter('minAmount', event.target.value)} /></label>
          <label>Max amount <input type="number" min="0" placeholder="Any" value={salesFilters.maxAmount} onChange={(event) => updateSalesFilter('maxAmount', event.target.value)} /></label>
          <label>Sales amount <select value={salesFilters.amountOrder} onChange={(event) => updateSalesFilter('amountOrder', event.target.value)}>
            <option value="">Default order</option><option value="highest">Highest sales</option><option value="lowest">Lowest sales</option>
          </select></label>
        </>}
        <button className="plain" onClick={resetFilters}>Reset</button>
      </div>}
      {error && <div role="alert" className="error">{error}</div>}
      <div className="tablewrap"><table>
        <thead><tr>
          <th><input aria-label="Select all visible" type="checkbox" checked={visible.length > 0 && visible.every((row) => selected.includes(row.id))} onChange={(event) => setSelected(event.target.checked ? [...new Set([...selected, ...visible.map((row) => row.id)])] : selected.filter((id) => !visible.some((row) => row.id === id)))} /></th>
          <th>#</th>
          {config.fields.map((field) => <th key={field.key}><button className="sort" onClick={() => { setSalesFilters((currentFilters) => ({ ...currentFilters, amountOrder: '' })); setSort({ key: field.key, dir: sort?.key === field.key ? -sort.dir : 1 }); }}>{field.label} <span>↕</span></button></th>)}
          <th>Action</th>
        </tr></thead>
        <tbody>
          {visible.map((row, index) => <tr key={row.id} className={selected.includes(row.id) ? 'selected' : ''}>
            <td><input aria-label={`Select row ${index + 1}`} type="checkbox" checked={selected.includes(row.id)} onChange={(event) => setSelected(event.target.checked ? [...selected, row.id] : selected.filter((id) => id !== row.id))} /></td>
            <td>{(current - 1) * size + index + 1}</td>
            {config.fields.map((field) => <td key={field.key}>{field.key === 'imageUrl' && config.resource === 'products' ? (row.imageUrl ? <img className="product-image-thumb" src={row.imageUrl} alt={row.name} /> : '—') : field.key === 'status' ? <span className={`status ${String(row[field.key]).toLowerCase().replaceAll(' ', '-')}`}>{row[field.key]}</span> : config.resource === 'sales' && field.key === 'orderNumber' && String(row[field.key] ?? '').length > 5 ? <span className="short-order-id" title={String(row[field.key])} aria-label={`Order ID ${row[field.key]}`}>{String(row[field.key]).slice(0, 5)}...</span> : config.resource === 'sales' && field.key === 'date' ? displayDate(row) : config.resource === 'sales' && field.key === 'time' ? displayTime(row) : field.key === 'locationId' ? row.location || locationOptions.find(location => location.id === row.locationId)?.name || row.locationId || '—' : row[field.key] ?? '—'}</td>)}
            <td><div className="actions">
              <button title="View" aria-label="View" onClick={() => open('view', row)}><Eye /></button>
              {config.resource === 'products' && <button title="Manage kiosk stock" aria-label={`Manage kiosk stock for ${row.name}`} onClick={() => { setStockProduct(row); setStockValues(locationOptions.map(location => ({ locationId: location.id, stock: row.locationStocks?.find(stock => stock.locationId === location.id)?.stock ?? 0 }))); setError(''); }}><Warehouse /></button>}
              {onExportAccess && !demo && <button title="Export login CSV" aria-label="Export login CSV for promoter" disabled={row.status !== 'Active'} onClick={() => onExportAccess(row)}><KeyRound /></button>}
              {!protectedRecord && <><button title="Edit" aria-label="Edit" onClick={() => open('edit', row)}><Pencil /></button><button title="Delete" aria-label="Delete" disabled={busy} onClick={() => remove([row.id])}><Trash2 /></button></>}
            </div></td>
          </tr>)}
          {!visible.length && <tr><td colSpan={config.fields.length + 3} className="empty">{loading ? 'Loading records…' : 'No records found'}</td></tr>}
        </tbody>
      </table></div>
      <footer className="pagination">
        <span>Showing {filtered.length ? (current - 1) * size + 1 : 0} to {Math.min(current * size, filtered.length)} of {filtered.length} entries</span>
        <div><label>Show <select value={size} onChange={(event) => { setSize(+event.target.value); setPage(1); }}>{[10, 20, 50, 100].map((number) => <option key={number}>{number}</option>)}</select> entries</label>
          <button aria-label="Previous page" disabled={current === 1} onClick={() => setPage(current - 1)}><ChevronLeft /></button><b>{current}</b><button aria-label="Next page" disabled={current === pages} onClick={() => setPage(current + 1)}><ChevronRight /></button>
        </div>
      </footer>
    </section>
    {modal && <div className="overlay" onClick={() => !busy && setModal(null)}>
      <section className="dialog" role="dialog" aria-modal="true" aria-label={config.singular} onClick={(event) => event.stopPropagation()}>
        <header><h2>{modal.mode === 'new' ? 'New' : modal.mode === 'edit' ? 'Edit' : 'View'} {config.singular}</h2><button aria-label="Close" onClick={() => setModal(null)} disabled={busy}><X /></button></header>
        <form onSubmit={save}>
          <div className="formgrid">{config.fields.map((field) => <label key={field.key}>{field.label}{field.type === 'location'
            ? <select required disabled={modal.mode === 'view' || !locationOptions.length} value={modal.row[field.key] ?? ''} onChange={(event) => setModal({ ...modal, row: { ...modal.row, [field.key]: event.target.value } })}>{!locationOptions.length&&<option value="">{locationError ? 'Location list unavailable' : 'Create a location first'}</option>}{locationOptions.map(location => <option key={location.id} value={location.id}>{location.name}</option>)}</select>
            : field.type === 'select'
            ? <select disabled={modal.mode === 'view'} value={modal.row[field.key] ?? ''} onChange={(event) => setModal({ ...modal, row: { ...modal.row, [field.key]: event.target.value } })}>{field.options.map((option) => <option key={option}>{option}</option>)}</select>
            : <input readOnly={modal.mode === 'view' || (config.resource === 'products' && field.key === 'stockByLocation')} required={!['departure', 'arrival', 'stockByLocation', 'imageUrl'].includes(field.key)} type={field.type} min={field.min ?? (field.type === 'number' ? 0 : undefined)} max={field.max} step={field.step ?? (field.type === 'number' ? 'any' : undefined)} value={config.resource === 'sales' && field.key === 'date' ? recordDate(modal.row) : config.resource === 'sales' && field.key === 'time' ? recordTime(modal.row) : modal.row[field.key] ?? ''} onChange={(event) => setModal({ ...modal, row: { ...modal.row, [field.key]: field.type === 'number' && event.target.value !== '' ? Number(event.target.value) : event.target.value } })} />}{config.resource === 'products' && field.key === 'imageUrl' && modal.row.imageUrl && <img className="product-image-preview" src={modal.row.imageUrl} alt={`${modal.row.name || 'Product'} preview`} />}</label>)}</div>
          {locationError && <p className="error" role="alert">Unable to load kiosk locations: {locationError}</p>}
          {error && <p className="error">{error}</p>}
          <footer><button type="button" className="plain" onClick={() => setModal(null)} disabled={busy}>Close</button>{modal.mode !== 'view' && <button className="blue" disabled={busy}>{busy ? 'Saving…' : 'Save record'}</button>}</footer>
        </form>
      </section>
    </div>}
    {stockProduct && <div className="overlay" onClick={() => !busy && setStockProduct(null)}>
      <section className="dialog" role="dialog" aria-modal="true" aria-label={`Kiosk stock for ${stockProduct.name}`} onClick={(event) => event.stopPropagation()}>
        <header><h2>Kiosk stock · {stockProduct.name}</h2><button aria-label="Close" onClick={() => setStockProduct(null)} disabled={busy}><X /></button></header>
        <form onSubmit={saveLocationStocks}>
          <div className="formgrid">{locationOptions.map((location, index) => <label key={location.id}>{location.name} stock<input required type="number" min="0" step="1" value={stockValues[index]?.stock ?? 0} onChange={(event) => setStockValues(values => values.map((value, valueIndex) => valueIndex === index ? { ...value, stock: Number(event.target.value) } : value))} /></label>)}</div>
          {!locationOptions.length && <p>Add a location in the Locations master list first.</p>}
          {locationError && <p className="error" role="alert">Unable to load kiosk locations: {locationError}</p>}
          {error && <p className="error" role="alert">{error}</p>}
          <footer><button type="button" className="plain" onClick={() => setStockProduct(null)} disabled={busy}>Cancel</button><button className="blue" disabled={busy || !stockValues.length}>{busy ? 'Saving…' : 'Save kiosk stock'}</button></footer>
        </form>
      </section>
    </div>}
    {exportOptions && <div className="overlay" onClick={() => setExportOptions(null)}>
      <section className="dialog" role="dialog" aria-modal="true" aria-label="Export sales" onClick={(event) => event.stopPropagation()}>
        <header><h2>Export sales</h2><button aria-label="Close" onClick={() => setExportOptions(null)}><X /></button></header>
        <form onSubmit={submitExport}>
          <div className="formgrid">
            <label className="export-wide">Export name<input autoFocus required value={exportOptions.name} onChange={(event) => setExportOptions({ ...exportOptions, name: event.target.value })} placeholder="Enter a name for this export" /></label>
            <fieldset className="export-wide export-period"><legend>Choose period</legend>
              <label><input type="radio" name="rangeType" value="days" checked={exportOptions.rangeType === 'days'} onChange={() => setExportOptions({ ...exportOptions, rangeType: 'days' })} /> Day to day</label>
              <label><input type="radio" name="rangeType" value="times" checked={exportOptions.rangeType === 'times'} onChange={() => setExportOptions({ ...exportOptions, rangeType: 'times' })} /> Time to time</label>
            </fieldset>
            {exportOptions.rangeType === 'days' ? <>
              <label>From day<input type="date" required value={exportOptions.fromDay} onChange={(event) => setExportOptions({ ...exportOptions, fromDay: event.target.value })} /></label>
              <label>To day<input type="date" required value={exportOptions.toDay} onChange={(event) => setExportOptions({ ...exportOptions, toDay: event.target.value })} /></label>
            </> : <>
              <label>From time<input type="time" required value={exportOptions.fromTime} onChange={(event) => setExportOptions({ ...exportOptions, fromTime: event.target.value })} /></label>
              <label>To time<input type="time" required value={exportOptions.toTime} onChange={(event) => setExportOptions({ ...exportOptions, toTime: event.target.value })} /></label>
            </>}
          </div>
          {error && <p className="error">{error}</p>}
          <footer><button type="button" className="plain" onClick={() => setExportOptions(null)}>Cancel</button><button className="blue">Export CSV</button></footer>
        </form>
      </section>
    </div>}
  </>;
}
