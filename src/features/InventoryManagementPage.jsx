import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDownUp, ChevronLeft, ChevronRight, RefreshCw, Warehouse, AlertTriangle, Users } from 'lucide-react';
import { repository, request } from '../core/api.js';
import { analyzeStock, offsetDate, rangeLength, todayKey } from './dashboardAnalysis.js';
import DailyStockReconciliation from './DailyStockReconciliation.jsx';
import { StockTimeline } from './DashboardCharts.jsx';
import { childProductsFirst } from './productPricing.js';
import './analytics-dashboard.css';
import './inventory-management.css';

const roles = { SUPER_ADMIN: 'Super admin', ADMIN: 'Admin', INVENTORY_MANAGER: 'Inventory manager', PROMOTER_MANAGER: 'Promoter manager', PROMOTER: 'Promoter' };
const number = new Intl.NumberFormat('en-IN').format;
const timestamp = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
const labels = { boxes: 'Cartons', pcs: 'Pcs', looseMinis: 'Pcs', unitsPerBox: 'Units per carton', kioskStock: 'Kiosk units', minimumStock: 'Kiosk minimum', backOfficeMinimumStock: 'Back-office minimum', totalMinimumStock: 'Combined minimum', mondayOnly: 'Monday-only updates' };
const fieldName = field => labels[field] || field.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^\w/, char => char.toUpperCase());
const valueText = value => value == null ? '—' : typeof value === 'boolean' ? (value ? 'Yes' : 'No') : typeof value === 'number' ? number(value) : typeof value === 'object' ? JSON.stringify(value) : String(value);
const below = (balance, minimum) => minimum > 0 && balance <= BigInt(minimum);

function stockRows(products, officeStock) {
  const office = new Map(officeStock.map(row => [`${row.productId}/${row.locationId}`, row]));
  return products.filter(product => product.status === 'Active').flatMap(product => (product.locationStocks || []).map(site => {
    const id = `${product.id}/${site.locationId}`;
    const { boxes = 0, pcs = 0 } = office.get(id) || {};
    const backOffice = BigInt(boxes) * BigInt(product.unitsPerBox || 0) + BigInt(pcs);
    const kiosk = site.recorded === false ? null : BigInt(site.stock);
    const total = kiosk == null ? null : backOffice + kiosk;
    const officeAvailable = product.unitsPerBox > 0 || product.role === 'CHILD';
    const kioskLow = kiosk != null && (kiosk === 0n || below(kiosk, product.minimumStock));
    const officeLow = officeAvailable && below(backOffice, product.backOfficeMinimumStock);
    const totalLow = total != null && below(total, product.totalMinimumStock);
    return { id, product, site, boxes, pcs, backOffice, kiosk, total, officeAvailable, kioskLow, officeLow, totalLow,
      low: kioskLow || officeLow || totalLow };
  }));
}

function Card({ title, value, note, icon: Icon, tint }) {
  return <article className={`panel dashboard-kpi ${tint || ''}`}><div><h2>{title}</h2><span className="dashboard-kpi-icon"><Icon size={17} /></span></div><strong>{value}</strong><small>{note}</small></article>;
}

function Balance({ amount, minimum, low }) {
  if (amount == null) return <span>—</span>;
  return <span className={low ? 'inventory-review-low' : ''}><strong>{number(amount)}</strong><small>Min {number(minimum || 0)}</small></span>;
}

function ChangeCell({ change }) {
  const numeric = typeof change.before === 'number' && typeof change.after === 'number';
  const difference = numeric ? change.after - change.before : null;
  return <div className="inventory-review-change"><strong>{fieldName(change.field)}</strong><span>{valueText(change.before)} → {valueText(change.after)}</span>
    {numeric && <span className={difference < 0 ? 'inventory-review-low' : 'inventory-review-increase'}>{difference > 0 ? '+' : ''}{number(difference)}</span>}</div>;
}

function eventType(event) {
  const details = event.payload?.details || {}; const pcsSent = details.pcsSent ?? details.looseUnitsSent;
  if (details.unitsSent != null) return 'Transfer to kiosk';
  if (details.balance && event.actorRole === 'PROMOTER') return 'Promoter count';
  if (details.source === 'Admin physical count') return 'Physical count';
  if (event.resource === 'INVENTORY') return 'Inventory update';
  return `${event.resource === 'CATEGORY' ? 'Category' : 'Product'} ${event.action.toLowerCase()}`;
}

export default function InventoryManagementPage({ managerView = false }) {
  const today = todayKey();
  const [period, setPeriod] = useState({ from: today, to: today });
  const [revision, setRevision] = useState(0);
  const [snapshot, setSnapshot] = useState(null);
  const [snapshotError, setSnapshotError] = useState('');
  const [activity, setActivity] = useState(null);
  const [activityError, setActivityError] = useState('');
  const [events, setEvents] = useState(null);
  const [eventsError, setEventsError] = useState('');
  const [actorId, setActorId] = useState('');
  const [eventProduct, setEventProduct] = useState('');
  const [cursors, setCursors] = useState([null]);
  const [location, setLocation] = useState('');
  const [search, setSearch] = useState('');
  const [lowOnly, setLowOnly] = useState(false);
  const [stockPage, setStockPage] = useState(0);
  const [focus, setFocus] = useState(null);
  const before = cursors.at(-1);
  const days = rangeLength(period.from, period.to);
  const validPeriod = Number.isFinite(days) && days > 0 && period.to <= today;
  const activityValid = validPeriod && days <= 92;
  const trendValid = validPeriod && days <= 366;

  useEffect(() => {
    let current = true;
    setSnapshot(null); setSnapshotError('');
    Promise.all([request(managerView ? '/admin/inventory-dashboard/snapshot' : '/admin/inventory-management/snapshot'),
      managerView ? Promise.resolve([]) : repository('admins').list()])
      .then(([balances, admins]) => { if (current) setSnapshot({ ...balances, admins }); })
      .catch(error => { if (current) setSnapshotError(error.message); });
    return () => { current = false; };
  }, [revision, managerView]);

  useEffect(() => {
    if (managerView) return;
    setActivity(null); setActivityError('');
    if (!activityValid) return;
    const controller = new AbortController();
    request('/admin/inventory-management/activity?' + new URLSearchParams(period), 'GET', undefined, true, { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setActivity(data); })
      .catch(error => { if (!controller.signal.aborted) setActivityError(error.message); });
    return () => controller.abort();
  }, [period, revision, managerView, activityValid]);

  useEffect(() => {
    if (managerView) return;
    setEvents(null); setEventsError('');
    if (!activityValid) return;
    const controller = new AbortController();
    const params = new URLSearchParams(period);
    if (actorId) params.set('actorId', actorId);
    if (eventProduct) params.set('productId', eventProduct);
    if (before != null) params.set('before', before);
    request('/admin/inventory-management/events?' + params, 'GET', undefined, true, { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setEvents(data); })
      .catch(error => { if (!controller.signal.aborted) setEventsError(error.message); });
    return () => controller.abort();
  }, [period, actorId, eventProduct, before, revision, managerView, activityValid]);

  const products = useMemo(() => [...(snapshot?.products || [])].sort(childProductsFirst), [snapshot]);
  const rows = useMemo(() => snapshot ? stockRows(snapshot.products, snapshot.office.stocks) : [], [snapshot]);
  const scopedRows = rows.filter(row => (!location || row.site.locationId === location) &&
    `${row.product.name} ${row.product.sku || ''}`.toLowerCase().includes(search.trim().toLowerCase()));
  const visibleRows = scopedRows.filter(row => !lowOnly || row.low).sort((a, b) =>
    childProductsFirst(a.product, b.product) || Number(b.low) - Number(a.low) ||
    a.product.name.localeCompare(b.product.name) || a.site.locationName.localeCompare(b.site.locationName));
  const stock = useMemo(() => analyzeStock(products, location), [products, location]);
  const currentPage = Math.min(stockPage, Math.max(0, Math.ceil(visibleRows.length / 25) - 1));
  const comparison = useMemo(() => {
    const items = [...(activity || [])];
    for (const admin of snapshot?.admins || []) {
      if (admin.role === 'INVENTORY_MANAGER' && !items.some(row => row.actorId === admin.id))
        items.push({ actorId: admin.id, actorName: admin.name, actorLogin: admin.login, actorRole: admin.role, changes: 0, previousChanges: 0, transfers: 0, unitsSent: 0, previousTransfers: 0, previousUnitsSent: 0, promoterCounts: 0, catalogChanges: 0 });
    }
    return items.sort((a, b) => Number(b.actorRole === 'INVENTORY_MANAGER') - Number(a.actorRole === 'INVENTORY_MANAGER') || b.changes - a.changes || a.actorName.localeCompare(b.actorName));
  }, [activity, snapshot]);
  const managerRows = comparison.filter(row => row.actorRole === 'INVENTORY_MANAGER');
  const sum = (items, key) => items.reduce((total, row) => total + row[key], 0);
  const updateActor = value => { setActorId(value); setCursors([null]); };
  const updateProduct = value => { setEventProduct(value); setCursors([null]); };
  function changePeriod(value) {
    setPeriod(value);
    setActivity(null); setEvents(null);
    setActivityError(''); setEventsError('');
    setCursors([null]);
  }
  function refresh() { setRevision(value => value + 1); setCursors([null]); }
  const previousFrom = activityValid ? offsetDate(period.from, -days) : null;
  const previousTo = activityValid ? offsetDate(period.from, -1) : null;
  const loading = !snapshot && !snapshotError;
  return <div className="analysis-dashboard inventory-review">
    <div className="pagehead dashboard-pagehead"><div><h1>{managerView ? 'Inventory Manager Dashboard' : 'Inventory Management'}</h1><p>{managerView ? 'Monitor kiosk and back-office stock, reconciliation and low stock alerts.' : 'Stock tracking, comparisons and inventory manager activity'}</p></div><button className="plain" onClick={refresh}><RefreshCw />Refresh</button></div>
    {snapshotError && <p className="error" role="alert">Stock snapshot unavailable. {snapshotError}</p>}
    {activityError && <p className="error" role="alert">Activity comparison unavailable. {activityError}</p>}
    <div className="dashboard-kpis">
      <Card title="Kiosk stock alerts" icon={AlertTriangle} tint="gold" value={snapshot ? number(rows.filter(row => row.kioskLow).length) : '—'} note={snapshot ? number(rows.filter(row => row.kiosk == null).length) + ' balances not entered' : 'Current active product/location balances'} />
      <Card title="Back-office alerts" icon={Warehouse} value={snapshot ? number(rows.filter(row => row.officeLow).length) : '—'} note="Currently at or below minimum" />
      {managerView ? <>
        <Card title="Combined stock alerts" icon={AlertTriangle} tint="lilac" value={snapshot ? number(rows.filter(row => row.totalLow).length) : '—'} note="Kiosk plus back-office minimum" />
        <Card title="Active products" icon={Warehouse} tint="sky" value={snapshot ? number(products.filter(product => product.status === 'Active').length) : '—'} note={snapshot ? number(snapshot.locations.length) + ' locations' : 'Current catalog'} />
      </> : <><Card title="Manager activity" icon={Users} tint="lilac" value={activity ? number(sum(managerRows, 'changes')) : '—'} note={activity ? `${number(sum(managerRows, 'previousChanges'))} changes in previous period` : 'Selected period'} />
      <Card title="Manager transfers" icon={ArrowDownUp} tint="sky" value={activity ? number(sum(managerRows, 'transfers')) : '—'} note={activity ? `${number(sum(managerRows, 'unitsSent'))} units sent, ${number(sum(managerRows, 'previousTransfers'))} prior transfers` : 'Selected period'} /></>}
    </div>
    {managerView && <div className="manager-dashboard-actions">
      <a href="#inventory-back-office">Manage back-office inventory</a><a href="#inventory-kiosk">Manage kiosk inventory</a><a href="#products">Manage products</a>
    </div>}
    <DailyStockReconciliation locations={snapshot?.locations || []} revision={revision} managerView={managerView} period={period} setPeriod={changePeriod} />
    <section className="panel dashboard-panel inventory-review-section">
      <header className="dashboard-panel-heading"><div><h2>Current stock comparison</h2><p>Compare each active SKU across locations. Quantities and configured minimums are live balances.</p></div></header>
      <div className="dashboard-filter-fields inventory-review-tools">
        <label>Location<select value={location} onChange={event => { setLocation(event.target.value); setStockPage(0); setFocus(null); }}><option value="">All locations</option>{snapshot?.locations.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
        <label>Product or SKU<input value={search} onChange={event => { setSearch(event.target.value); setStockPage(0); }} placeholder="Search products" /></label>
        <label className="inventory-review-checkbox"><input type="checkbox" checked={lowOnly} onChange={event => { setLowOnly(event.target.checked); setStockPage(0); }} />Low stock only</label>
      </div>
      {snapshot?.office.unassignedBoxes > 0 && <p className="error">{number(snapshot.office.unassignedBoxes)} legacy cartons have no location and are excluded from comparisons.</p>}
      <div className="inventory-review-table" role="region" aria-label="Current stock comparison" tabIndex={0}><table><thead><tr><th>Product / SKU</th><th>Location</th><th>Cartons</th><th>Pcs</th><th>Back-office units</th><th>Kiosk units</th><th>Combined units</th><th>Status</th><th>History</th></tr></thead><tbody>
        {visibleRows.slice(currentPage * 25, (currentPage + 1) * 25).map(row => <tr key={row.id}>
          <td><strong>{row.product.name}</strong><small>{row.product.sku} · {row.product.role === 'CHILD' ? 'Minis' : 'Units'}</small></td><td>{row.site.locationName}</td>
          <td>{row.product.unitsPerBox > 0 ? number(row.boxes) : '—'}{row.product.unitsPerBox > 0 && <small>{number(row.product.unitsPerBox)} per carton</small>}</td><td>{row.officeAvailable ? number(row.pcs) : '—'}</td>
          <td>{row.officeAvailable ? <Balance amount={row.backOffice} minimum={row.product.backOfficeMinimumStock} low={row.officeLow} /> : '—'}</td><td><Balance amount={row.kiosk} minimum={row.product.minimumStock} low={row.kioskLow} /></td><td><Balance amount={row.total} minimum={row.product.totalMinimumStock} low={row.totalLow} /></td>
          <td><span className={'inventory-review-tag ' + (row.low ? 'inventory-review-low' : '')}>{row.kiosk == null ? 'Kiosk stock not entered' : row.kiosk === 0n ? 'Kiosk empty' : row.low ? 'Low stock' : 'No alert'}</span></td><td><button className="plain" onClick={() => setFocus({ productId: row.product.id, locationId: row.site.locationId, id: row.id })}>View trend</button></td>
        </tr>)}
        {!visibleRows.length && <tr><td colSpan={9} className="empty">{loading ? 'Loading stock…' : 'No balances match the filters.'}</td></tr>}
      </tbody></table></div>
      <div className="inventory-review-pagination"><span>{number(visibleRows.length)} balances</span><button className="plain" disabled={currentPage === 0} onClick={() => setStockPage(currentPage - 1)}><ChevronLeft />Previous</button><button className="plain" disabled={(currentPage + 1) * 25 >= visibleRows.length} onClick={() => setStockPage(currentPage + 1)}>Next<ChevronRight /></button></div>
    </section>
    <section className="panel dashboard-panel inventory-review-section"><header className="dashboard-panel-heading"><div><h2>Kiosk stock trend</h2><p>Recorded opening, high, low and closing stock, including sales and other stock changes.</p></div></header>
      {snapshot ? <StockTimeline key={focus?.id || 'all'} stock={stock} period={{ ...period, grouping: 'auto' }} kiosk={location} valid={trendValid} revision={revision} initialStock={focus} /> : <p className="dashboard-empty">{loading ? 'Loading stock history…' : 'Stock history unavailable.'}</p>}
    </section>
    {!managerView && <><section className="panel dashboard-panel inventory-review-section"><header className="dashboard-panel-heading"><div><h2>Inventory activity by account</h2><p>{activityValid ? `${period.from} to ${period.to} compared with ${previousFrom} to ${previousTo}. Select an account to inspect its recorded changes.` : 'Select a date range of up to 92 days for account activity.'}</p></div></header>
      <div className="inventory-review-table" role="region" aria-label="Account activity comparison" tabIndex={0}><table><thead><tr><th>Account</th><th>Current changes</th><th>Previous changes</th><th>Difference</th><th>Transfers</th><th>Units sent</th><th>Promoter counts</th><th>Catalog changes</th><th>Activity</th></tr></thead><tbody>
        {activity && comparison.map(row => <tr key={row.actorId}><td><strong>{row.actorName}</strong><small>{roles[row.actorRole] || row.actorRole} · {row.actorLogin}</small></td><td>{number(row.changes)}</td><td>{number(row.previousChanges)}</td><td>{row.changes > row.previousChanges ? '+' : ''}{number(row.changes - row.previousChanges)}</td><td><strong>{number(row.transfers)}</strong><small>Prior {number(row.previousTransfers)}</small></td><td><strong>{number(row.unitsSent)}</strong><small>Prior {number(row.previousUnitsSent)}</small></td><td>{number(row.promoterCounts)}</td><td>{number(row.catalogChanges)}</td><td><button className="plain" onClick={() => updateActor(row.actorId)} aria-pressed={actorId === row.actorId}>View changes</button></td></tr>)}
        {(!activity || !comparison.length) && <tr><td colSpan={9} className="empty">{!activityValid ? 'Select a valid activity period.' : !activity && !activityError ? 'Loading activity…' : 'No recorded activity.'}</td></tr>}
      </tbody></table></div>
    </section>
    <section className="panel dashboard-panel inventory-review-section"><header className="dashboard-panel-heading"><div><h2>Inventory change ledger</h2><p>Review actual before and after values, transfers, counts and responsible accounts.</p></div></header>
      <div className="dashboard-filter-fields inventory-review-tools"><label>Account<select value={actorId} onChange={event => updateActor(event.target.value)}><option value="">All accounts</option>{comparison.map(row => <option key={row.actorId} value={row.actorId}>{row.actorName} ({roles[row.actorRole] || row.actorRole})</option>)}</select></label>
        <label>Product<select value={eventProduct} onChange={event => updateProduct(event.target.value)}><option value="">All products and stock settings</option>{products.map(row => <option key={row.id} value={row.id}>{row.name} ({row.sku})</option>)}</select></label></div>
      {eventsError && <p className="error" role="alert">{eventsError}</p>}
      <div className="inventory-review-table" role="region" aria-label="Inventory change ledger" tabIndex={0}><table className="inventory-review-ledger"><thead><tr><th>Date / time (IST)</th><th>Changed by</th><th>Operation</th><th>Product / location</th><th>Before → after / difference</th></tr></thead><tbody>
        {events?.events.map(event => { const details = event.payload?.details || {}; const pcsSent = details.pcsSent ?? details.looseUnitsSent; return <tr key={event.id}><td>{timestamp.format(new Date(event.occurredAt))}</td><td><strong>{event.actorName}</strong><small>{roles[event.actorRole] || event.actorRole}</small></td><td><strong>{eventType(event)}</strong>{details.unitsSent != null && <small>{number(details.unitsSent)} units sent{details.boxesSent != null ? ` · ${number(details.boxesSent)} cartons` : ''}{pcsSent ? ` · ${number(pcsSent)} pcs` : ''}</small>}</td><td><strong>{event.recordLabel || 'Inventory settings'}</strong>{details.location && <small>{details.location}</small>}</td><td>{event.payload?.changes?.length ? event.payload.changes.map(change => <ChangeCell key={change.field} change={change} />) : '—'}</td></tr>; })}
        {!events?.events.length && <tr><td colSpan={5} className="empty">{!activityValid ? 'Select a valid activity period.' : !events && !eventsError ? 'Loading changes…' : 'No changes match the filters.'}</td></tr>}
      </tbody></table></div>
      <div className="inventory-review-pagination"><span>Page {cursors.length}</span><button className="plain" disabled={cursors.length === 1 || !events} onClick={() => setCursors(values => values.slice(0, -1))}><ChevronLeft />Previous</button><button className="plain" disabled={!events?.nextBefore} onClick={() => setCursors(values => [...values, events.nextBefore])}>Next<ChevronRight /></button></div>
    </section></>}
  </div>;
}
