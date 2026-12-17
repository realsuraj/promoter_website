import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown, ArrowDownRight, ArrowUp, ArrowUpRight, Boxes, CalendarDays, CircleDollarSign,
  MapPin, RefreshCw, ShoppingBag, Wallet,
} from 'lucide-react';
import { repository, request } from '../core/api.js';
import { BUSINESS_ZONE } from '../core/businessTime.js';
import { analyzePresence, analyzeSales, analyzeStock, dayDate, MAX_REPORT_DAYS, offsetDate, prepareDashboardSales, rangeLength, todayKey, UNASSIGNED } from './dashboardAnalysis.js';
import { PromoterActivity, ShareChart, StockTimeline } from './DashboardCharts.jsx';
import './analytics-dashboard.css';

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2 });
const compactInr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', notation: 'compact', maximumFractionDigits: 1 });
const integer = new Intl.NumberFormat('en-IN');
const percent = new Intl.NumberFormat('en-IN', { style: 'percent', maximumFractionDigits: 1 });
const dateFormat = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' });
const shortDate = new Intl.DateTimeFormat('en-IN', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const refreshDate = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: BUSINESS_ZONE });
const money = value => value == null ? '—' : inr.format(value);
const count = value => value == null ? '—' : integer.format(value);
const date = value => dateFormat.format(new Date(value));
const range = (first, last) => dateFormat.formatRange(new Date(first), new Date(last));
const statusLabel = value => ({ CONFIRMED: 'Confirmed', REQUIRES_REVIEW: 'Needs review', REJECTED: 'Rejected' })[value]
  || (value ? value.toLowerCase().replaceAll('_', ' ') : 'Unknown');

const metrics = [
  { key: 'revenue', label: 'Confirmed revenue', short: 'Revenue', format: money, icon: CircleDollarSign, tint: 'mint' },
  { key: 'orders', label: 'Confirmed orders', short: 'Orders', format: count, icon: ShoppingBag, tint: 'sky' },
  { key: 'units', label: 'Units sold', short: 'Units sold', format: count, icon: Boxes, tint: 'lilac' },
  { key: 'average', label: 'Average order value', short: 'Average order value', format: money, icon: Wallet, tint: 'gold' },
];

function Change({ value, prior, empty = 'No prior orders' }) {
  if (value == null || prior == null) return <span className="dashboard-neutral">{value == null ? '—' : empty}</span>;
  if (prior === 0) return <span className="dashboard-neutral">{value === 0 ? 'No change' : 'From zero'}</span>;
  const change = (value - prior) / Math.abs(prior);
  if (Math.abs(change) < 0.0005) return <span className="dashboard-neutral">No change</span>;
  const Icon = change > 0 ? ArrowUpRight : ArrowDownRight;
  return <span className={'dashboard-change ' + (change > 0 ? 'increase' : 'decrease')}>
    <Icon size={13} aria-hidden="true" /><span>{change > 0 ? '+' : '−'}{percent.format(Math.abs(change))}</span>
  </span>;
}

function DashboardPanel({ title, subtitle, link, linkLabel, className = '', children }) {
  return <section className={'panel dashboard-panel ' + className}>
    <header className="dashboard-panel-heading">
      <div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
      {link && <a href={link}>{linkLabel}<ArrowUpRight size={14} aria-hidden="true" /></a>}
    </header>
    {children}
  </section>;
}

function Empty({ children }) {
  return <p className="dashboard-empty">{children}</p>;
}

function SalesTrend({ stats, metric, onMetric, compare, onDrill }) {
  const [active, setActive] = useState(null);
  const { format } = metrics.find(item => item.key === metric);
  const max = Math.max(0, ...stats.buckets.map(bucket => Math.max(bucket.current[metric], compare ? bucket.prior[metric] : 0)));
  const formatAxis = metric === 'revenue' ? value => compactInr.format(value) : value => count(Math.round(value));
  const selectedBucket = active == null ? null : stats.buckets[active];
  return <DashboardPanel title="Sales trend" subtitle="Confirmed sales in the selected period" className="dashboard-trend">
    <div className="dashboard-chart-tools">
      <div className="dashboard-legend"><span>Selected period</span>{compare && <span>Previous period</span>}</div>
      <select aria-label="Sales chart metric" value={metric} onChange={event => onMetric(event.target.value)}>
        {metrics.slice(0, 3).map(item => <option value={item.key} key={item.key}>{item.short}</option>)}
      </select>
    </div>
    {!max ? <Empty>No {metric === 'revenue' ? 'revenue' : metric} recorded in the displayed periods.</Empty> : <>
      <div className="dashboard-trend-scroll" tabIndex={0} role="region" aria-label="Sales trend chart">
      <div className="dashboard-chart">
        <div className="dashboard-chart-scale" aria-hidden="true">
          <span>{formatAxis(max)}</span><span>{max >= 2 && formatAxis(max / 2)}</span><span>{formatAxis(0)}</span>
        </div>
        <div className="dashboard-chart-groups" style={{ gridTemplateColumns: 'repeat(' + stats.buckets.length + ', minmax(0, 1fr))', minWidth: stats.buckets.length * 38 }}>
          {stats.buckets.map((bucket, index) => {
            const label = range(dayDate(bucket.first), dayDate(bucket.last));
            return <button key={bucket.first} type="button" className="dashboard-chart-group"
              aria-pressed={active === index}
              aria-label={label + ', selected ' + format(bucket.current[metric]) + (compare ? ', previous ' + format(bucket.prior[metric]) : '')}
              onClick={() => setActive(active === index ? null : index)}>
              <span className="dashboard-chart-bars" aria-hidden="true">
                <span style={{ height: bucket.current[metric] / max * 100 + '%' }} />
                {compare && <span style={{ height: bucket.prior[metric] / max * 100 + '%' }} />}
              </span>
              <span className="dashboard-chart-date" aria-hidden="true">{shortDate.format(dayDate(bucket.first))}</span>
            </button>;
          })}
        </div>
      </div>
      </div>
      <p className="dashboard-chart-detail" aria-live="polite">
        {selectedBucket ? <><strong>{range(dayDate(selectedBucket.first), dayDate(selectedBucket.last))}</strong> · {format(selectedBucket.current[metric])}{compare && <> selected · {format(selectedBucket.prior[metric])} previous</>}</>
          : 'Select a bar group to see exact values.'}
      </p>
      {selectedBucket && (selectedBucket.last - selectedBucket.first + 1 < stats.length) &&
        <button className="plain dashboard-expand" type="button" onClick={() =>
          onDrill(dayDate(selectedBucket.first).toISOString().slice(0, 10), dayDate(selectedBucket.last).toISOString().slice(0, 10))}>Use these dates</button>}
    </>}
  </DashboardPanel>;
}

function DashboardTable({ label, columns, rows, empty, limit = 5, paginate = false }) {
  const [expanded, setExpanded] = useState(false);
  const [page, setPage] = useState(0);
  if (!rows.length) return <Empty>{empty}</Empty>;
  const currentPage = Math.min(page, Math.ceil(rows.length / limit) - 1);
  const first = currentPage * limit;
  const visible = paginate ? rows.slice(first, first + limit) : expanded ? rows : rows.slice(0, limit);
  return <>
    <div className="dashboard-table-wrap" tabIndex={0} role="region" aria-label={label}>
      <table className="dashboard-table">
        <thead><tr>{columns.map(column => <th key={column.label} scope="col" className={column.numeric ? 'dashboard-number' : undefined}>{column.label}</th>)}</tr></thead>
        <tbody>{visible.map(row => <tr key={row.id}>
          {columns.map(column => <td key={column.label} className={column.numeric ? 'dashboard-number' : undefined}>{column.render(row)}</td>)}
        </tr>)}</tbody>
      </table>
    </div>
    {rows.length > limit && (paginate ? <div className="dashboard-pagination">
      <button type="button" className="plain" disabled={!currentPage} onClick={() => setPage(currentPage - 1)}>Previous</button>
      <span aria-live="polite">{count(first + 1)}–{count(first + visible.length)} of {count(rows.length)}</span>
      <button type="button" className="plain" disabled={first + limit >= rows.length} onClick={() => setPage(currentPage + 1)}>Next</button>
    </div> : <button type="button" className="plain dashboard-expand" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>
      {expanded ? 'Show fewer rows' : 'Show all ' + count(rows.length) + ' rows'}
    </button>)}
  </>;
}

const nameCell = row => <><strong>{row.name}</strong>{row.detail && <small>{row.detail}</small>}</>;
const orderColumn = { label: 'Orders', numeric: true, render: row => count(row.orders) };
const unitColumn = { label: 'Units', numeric: true, render: row => count(row.units) };
const revenueColumn = { label: 'Revenue', numeric: true, render: row => money(row.revenue) };
const changeColumn = { label: 'Revenue change', numeric: true, render: row => <Change value={row.revenue} prior={row.prior.orders ? row.prior.revenue : null} /> };

function SalesBreakdown({ title, entity, rows, compare, onSelect, link }) {
  const [metric, setMetric] = useState('revenue');
  const ranking = metrics.find(item => item.key === metric);
  const ranked = (compare ? [...rows] : rows.filter(row => row.orders))
    .sort((a, b) => b[metric] - a[metric] || b.prior[metric] - a.prior[metric]);
  const max = Math.max(1, ranked[0]?.[metric] || 0);
  const rankingColumn = { label: ranking.short, numeric: true, render: row => <span className="dashboard-rank-value">
    {ranking.format(row[metric])}
    <span className="dashboard-rank-track" aria-hidden="true"><span style={{ width: Math.max(0, row[metric]) / max * 100 + '%' }} /></span>
  </span> };
  const columns = [orderColumn, unitColumn, revenueColumn].map(column => column.label === ({ revenue: 'Revenue', orders: 'Orders', units: 'Units' })[metric]
    ? rankingColumn : column);
  return <DashboardPanel title={title} link={link} linkLabel={entity === 'Kiosk' ? 'Locations' : 'Promoters'}>
    <div className="dashboard-filter-fields dashboard-chart-tools">
      <label>Rank by<select aria-label={title + ' ranking'} value={metric} onChange={event => setMetric(event.target.value)}>
        {metrics.slice(0, 3).map(item => <option key={item.key} value={item.key}>{item.short}</option>)}
      </select></label>
    </div>
    <DashboardTable label={title} rows={ranked} empty="No confirmed sales in the displayed periods."
      columns={[{ label: entity, render: row => <><button className="dashboard-text-button" type="button" onClick={() => onSelect(row.id)}
        title={`Filter dashboard to ${row.name}`}>{row.name}</button>{row.detail && <small>{row.detail}</small>}</> },
      ...columns, ...(compare ? [changeColumn] : [])]} />
  </DashboardPanel>;
}

function ChildProductSales({ stats }) {
  const [packId, setPackId] = useState('');
  const packs = stats.products.filter(row => row.children.length);
  const pack = packs.find(row => row.id === packId);
  const rows = pack?.children ?? stats.variants;
  const orders = pack?.orders ?? stats.current.orders;
  return <DashboardPanel title="Child product sales" subtitle="Share of pieces sold in confirmed packs">
    {packs.length > 0 && <div className="dashboard-filter-fields dashboard-chart-tools">
      <label>Parent pack<select value={pack?.id || ''} onChange={event => setPackId(event.target.value)}>
        <option value="">All packs</option>
        {packs.map(row => <option key={row.id} value={row.id}>{row.name}{row.detail && ` · ${row.detail}`}</option>)}
      </select></label>
    </div>}
    <ShareChart key={pack?.id || 'all-packs'} rows={rows.map(row => ({ ...row, value: row.units }))}
      label="Child product sales pie chart" totalLabel="child pieces" empty="No child pieces were recorded on confirmed orders in this period."
      renderDetail={row => <>
        <p>Appeared in {count(row.orders)} of {count(orders)} {pack ? 'orders for this pack' : 'confirmed orders'}.</p>
        {!pack && <ul className="dashboard-share-members">
          {packs.flatMap(parent => {
            const child = parent.children.find(item => item.id === row.id);
            return child ? [<li key={parent.id}>
              <button type="button" className="dashboard-text-button" onClick={() => setPackId(parent.id)}>{parent.name}</button>
              <strong>{count(child.units)} pieces</strong>
            </li>] : [];
          })}
        </ul>}
      </>} />
  </DashboardPanel>;
}

function ProductPerformance({ stats, mode, onMode }) {
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('units');
  const variants = mode === 'variants';
  const sortKey = variants && sort === 'revenue' ? 'units' : sort;
  const query = search.trim().toLocaleLowerCase();
  const matches = row => [row.name, row.detail, ...(row.parents || [])].some(value => value?.toLocaleLowerCase().includes(query));
  const rows = (variants ? stats.variants : stats.products).filter(row => matches(row) || row.children?.some(matches))
    .sort((a, b) => b[sortKey] - a[sortKey]);
  return <DashboardPanel title="Product performance" subtitle={variants ? 'Child pieces from confirmed pack sales' : 'Sold products and their recorded pack contents'}
    link="#products" linkLabel="Products">
    <div className="dashboard-filter-fields dashboard-chart-tools">
      <label>View<select value={mode} onChange={event => onMode(event.target.value)}>
        <option value="products">Products and packs</option><option value="variants">Child variants</option>
      </select></label>
      <label>Search products<input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Name or SKU" /></label>
      <label>Rank by<select value={sortKey} onChange={event => setSort(event.target.value)}>
        <option value="units">{variants ? 'Pieces' : 'Units'}</option><option value="orders">Orders</option>
        {!variants && <option value="revenue">Revenue</option>}
      </select></label>
    </div>
    <DashboardTable key={mode} label="Product performance" rows={rows} empty="No product lines match this selection." columns={[
      { label: variants ? 'Child variant' : 'Product', render: row => <>
        {nameCell(row)}
        {variants ? <small>In {row.parents.join(', ')}</small> : Boolean(row.children.length) && <details className="dashboard-pack">
          <summary>{count(row.children.length)} child {row.children.length === 1 ? 'variant' : 'variants'}</summary>
          <ul>{row.children.map(child => <li key={child.id}>{child.name}{child.detail && ` · ${child.detail}`} · {count(child.units)} pieces · {count(child.orders)} orders</li>)}</ul>
        </details>}
      </> },
      { ...unitColumn, label: variants ? 'Pieces' : 'Units' }, orderColumn, ...(!variants ? [revenueColumn] : []),
    ]} />
  </DashboardPanel>;
}

function SalesHighlights({ stats }) {
  const top = stats.kiosks.find(row => row.orders);
  return <DashboardPanel title="Period highlights" className="dashboard-highlights">
    <dl className="dashboard-insights">
      <div><dt>Highest revenue day</dt><dd>{stats.peak ? money(stats.peak[1]) : '—'}</dd><small>{stats.peak ? date(dayDate(stats.peak[0])) : 'No confirmed orders'}</small></div>
      <div><dt>Days with confirmed sales</dt><dd>{count(stats.sellingDays)} / {count(stats.length)}</dd></div>
      <div><dt>Leading kiosk by revenue</dt><dd>{top?.name || '—'}</dd>{top && stats.current.revenue > 0 && <small>{percent.format(top.revenue / stats.current.revenue)} of confirmed revenue</small>}</div>
    </dl>
    <div className="dashboard-order-mix">
      <h3>Order status</h3>
      <ShareChart rows={[...stats.statuses].map(([id, value]) => ({ id, value, name: statusLabel(id) }))}
        label="Order status pie chart" totalLabel="orders" empty="No orders recorded in this period." compact />
    </div>
  </DashboardPanel>;
}

function StockWatch({ stock, loading, updated, onHistory }) {
  const [filter, setFilter] = useState('all');
  const rows = stock?.rows.filter(row => filter === 'all' || (filter === 'out' ? row.stock === 0 : row.stock > 0));
  return <DashboardPanel title="Kiosk stock watch" subtitle={updated ? 'Current snapshot · ' + refreshDate.format(updated) + ' IST' : 'Current stock for active products'}
    link="#inventory-kiosk" linkLabel="Inventory">
      {!stock ? <Empty>{loading ? 'Loading stock…' : 'Stock data is unavailable.'}</Empty> : <>
        <div className="dashboard-presets dashboard-chart-tools dashboard-stock-filters" role="group" aria-label="Stock exceptions">
          {[['all', 'All exceptions', stock.rows.length], ['out', 'Out of stock', stock.out],
            ['low', 'Below minimum', stock.rows.length - stock.out]].map(([id, label, total]) =>
            <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}>{label} ({count(total)})</button>)}
        </div>
        <DashboardTable key={filter} label="Kiosk stock exceptions" rows={rows} empty="No stock exceptions in this selection." columns={[
          { label: 'Product', render: row => <><button type="button" className="dashboard-text-button"
            title={'View stock history for ' + row.name} onClick={() => onHistory(row)}>{row.name}</button><small>{row.kiosk}</small></> },
          { label: 'In stock', numeric: true, render: row => <strong className={row.stock === 0 ? 'dashboard-stock-out' : undefined}>{count(row.stock)}</strong> },
          { label: 'Minimum', numeric: true, render: row => count(row.minimum) },
          { label: 'Shortfall', numeric: true, render: row => count(Math.max(0, row.minimum - row.stock)) },
        ]} />
      </>}
  </DashboardPanel>;
}

function RecentSales({ rows }) {
  return <DashboardPanel title="Recent confirmed orders" subtitle="Latest orders in the selected period" link="#sales" linkLabel="Sales" className="dashboard-recent">
    <DashboardTable label="Recent confirmed orders" rows={rows} limit={8} paginate empty="No confirmed orders in the selected period." columns={[
      { label: 'Order', render: row => <strong className="dashboard-order-id" title={row.order}>{row.order || '—'}</strong> },
      { label: 'Date and time (IST)', render: row => <>{date(dayDate(row.day))}{row.time && <small>{row.time}</small>}</> },
      { label: 'Kiosk', render: row => row.location },
      { label: 'Promoter', render: row => row.promoter },
      { label: 'Products', render: row => row.items.length ? row.items.map((item, index) => <div key={index}>
        {item.productName || item.name || 'Product'} × {count(item.quantity)}
        {Boolean(item.children?.length) && <details className="dashboard-pack"><summary>Pack contents</summary>
          <ul>{item.children.map((child, childIndex) => <li key={childIndex}>{child.productName || child.name || 'Child'} × {count(child.quantity)}</li>)}</ul>
        </details>}
      </div>) : row.product || '—' },
      unitColumn, revenueColumn,
    ]} />
  </DashboardPanel>;
}

const widgets = [
  ['sales', 'Sales trend'],
  ['highlights', 'Period highlights'],
  ['childSales', 'Child product sales'],
  ['presence', 'Promoter activity'],
  ['stockHistory', 'Available stock history'],
  ['stockWatch', 'Kiosk stock watch'],
  ['kiosks', 'Kiosk performance'],
  ['promoters', 'Promoter performance'],
  ['products', 'Product performance'],
  ['recent', 'Recent confirmed orders'],
];
const layoutKey = 'kiosk-dashboard-preferences-v1';

function defaultPreferences() {
  return {
    order: widgets.map(([id]) => id), hidden: [],
    compare: true, grouping: 'auto', salesMetric: 'revenue', workMetric: 'work', productMode: 'products',
    promoterView: 'pie',
  };
}

function readPreferences() {
  const defaults = defaultPreferences();
  try {
    const saved = JSON.parse(localStorage.getItem(layoutKey));
    if (!saved) return defaults;
    const known = defaults.order;
    const order = Array.isArray(saved.order) ? saved.order.filter(id => known.includes(id)) : [];
    if (order.length && !order.includes('childSales')) order.splice(order.indexOf('highlights') + 1, 0, 'childSales');
    return {
      order: [...new Set([...order, ...known])],
      hidden: Array.isArray(saved.hidden) ? saved.hidden.filter(id => known.includes(id) || id === 'kpis') : [],
      compare: saved.compare !== false,
      grouping: ['auto', '1', '7', '30'].includes(saved.grouping) ? saved.grouping : defaults.grouping,
      salesMetric: ['revenue', 'orders', 'units'].includes(saved.salesMetric) ? saved.salesMetric : defaults.salesMetric,
      workMetric: ['work', 'verified', 'people'].includes(saved.workMetric) ? saved.workMetric : defaults.workMetric,
      productMode: saved.productMode === 'variants' ? 'variants' : defaults.productMode,
      promoterView: saved.promoterView === 'trend' ? 'trend' : defaults.promoterView,
    };
  } catch {
    return defaults;
  }
}

function DashboardSettings({ preferences, setPreferences }) {
  const { order, hidden } = preferences;
  const toggle = id => setPreferences(current => ({ ...current,
    hidden: hidden.includes(id) ? hidden.filter(value => value !== id) : [...hidden, id],
  }));
  function move(index, step) {
    const next = [...order];
    [next[index], next[index + step]] = [next[index + step], next[index]];
    setPreferences(current => ({ ...current, order: next }));
  }

  return <details className="panel dashboard-customize">
    <summary>Customize dashboard</summary>
    <div className="dashboard-customize-options">
      <label><input type="checkbox" checked={preferences.compare} onChange={event => {
        const compare = event.target.checked;
        setPreferences(current => ({ ...current, compare }));
      }} /> Compare sales with previous period</label>
      <label><input type="checkbox" checked={!hidden.includes('kpis')} onChange={() => toggle('kpis')} /> Show KPI cards</label>
      <ul>{order.map((id, index) => {
        const label = widgets.find(widget => widget[0] === id)[1];
        return <li key={id}>
          <label><input type="checkbox" checked={!hidden.includes(id)} onChange={() => toggle(id)} /> {label}</label>
          <button type="button" className="plain" aria-label={'Move ' + label + ' up'} disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp size={14} /></button>
          <button type="button" className="plain" aria-label={'Move ' + label + ' down'} disabled={index === order.length - 1} onClick={() => move(index, 1)}><ArrowDown size={14} /></button>
        </li>;
      })}</ul>
      <button className="plain" type="button" onClick={() => setPreferences(defaultPreferences())}>Reset layout and chart settings</button>
    </div>
  </details>;
}

function useAttendance(from, to, promoterId, valid, revision, enabled) {
  const [result, setResult] = useState(null);
  const key = JSON.stringify([from, to, promoterId, revision]);
  useEffect(() => {
    if (!valid || !enabled) return;
    const controller = new AbortController();
    const calls = [];
    // The attendance endpoint accepts at most 93 days per request.
    for (let first = from; first <= to; first = offsetDate(first, 93)) {
      const last = offsetDate(first, 92);
      const query = new URLSearchParams({ from: first, to: last < to ? last : to });
      if (promoterId) query.set('promoterId', promoterId);
      calls.push(request('/admin/attendance?' + query, 'GET', undefined, true, { signal: controller.signal }));
    }
    Promise.all(calls).then(
      values => { if (!controller.signal.aborted) setResult({ key, rows: values.flat() }); },
      () => {
        if (controller.signal.aborted) return;
        setResult({ key, error: true });
        controller.abort();
      },
    );
    return () => controller.abort();
  }, [from, to, promoterId, valid, revision, key, enabled]);
  return valid && result?.key === key ? result : null;
}

function presetRange(days) {
  const to = todayKey();
  return { from: offsetDate(to, 1 - days), to, preset: days };
}

export default function AnalyticsDashboard({ revision }) {
  const [period, setPeriod] = useState(() => presetRange(30));
  const [kiosk, setKiosk] = useState('');
  const [promoterId, setPromoterId] = useState('');
  const [stockFocus, setStockFocus] = useState(null);
  const historyPanel = useRef(null);
  const [preferences, setPreferences] = useState(readPreferences);
  const [data, setData] = useState({});
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const version = useRef(0);
  const load = useCallback(async () => {
    const attempt = ++version.current;
    setLoading(true);
    setRefresh(value => value + 1);
    setPeriod(value => value.preset ? presetRange(value.preset) : value);
    const feeds = ['sales', 'locations', 'promoters', 'products'];
    const results = await Promise.allSettled(feeds.map(feed => repository(feed).list()));
    if (attempt !== version.current) return;
    const values = Object.fromEntries(feeds.map((feed, index) => [feed, results[index].status === 'fulfilled' ? results[index].value : null]));
    setData({ ...values, updated: new Date(), failed: feeds.filter(feed => values[feed] == null) });
    setLoading(false);
  }, []);
  useEffect(() => {
    load();
    window.addEventListener('kiosk-records-changed', load);
    return () => { version.current++; window.removeEventListener('kiosk-records-changed', load); };
  }, [load, revision]);
  useEffect(() => {
    try { localStorage.setItem(layoutKey, JSON.stringify(preferences)); } catch { /* Browser storage is optional. */ }
  }, [preferences]);

  const { grouping, compare, hidden, order } = preferences;
  const today = todayKey();
  const length = rangeLength(period.from, period.to);
  const valid = length >= 1 && length <= MAX_REPORT_DAYS && period.to <= today;
  const scopedPeriod = useMemo(() => ({ ...period, grouping }), [period, grouping]);
  const attendance = useAttendance(period.from, period.to, promoterId, valid, refresh, !hidden.includes('presence'));
  const prepared = useMemo(() => data.sales && prepareDashboardSales(data.sales), [data.sales]);
  const locationNames = useMemo(() => new Map((data.locations || []).map(row => [row.id, row.name])), [data.locations]);
  const promoterNames = useMemo(() => new Map((data.promoters || []).map(row => [row.id, row])), [data.promoters]);
  const productNames = useMemo(() => new Map((data.products || []).map(row => [row.id, row])), [data.products]);
  const kioskOptions = useMemo(() => {
    const options = new Map(locationNames);
    for (const sale of prepared || []) {
      if (!options.has(sale.locationId)) options.set(sale.locationId, sale.locationId === UNASSIGNED ? 'Unassigned kiosk' : sale.locationId);
    }
    return [...options].sort(([, a], [, b]) => a.localeCompare(b));
  }, [locationNames, prepared]);
  const promoterOptions = useMemo(() => {
    const options = new Map([...promoterNames].map(([id, row]) => [id, row.name]));
    for (const sale of prepared || []) if (!options.has(sale.promoterId)) options.set(sale.promoterId, sale.promoter);
    return [...options].sort(([, a], [, b]) => a.localeCompare(b));
  }, [promoterNames, prepared]);

  const stats = useMemo(() => valid && prepared && analyzeSales(prepared, {
    ...scopedPeriod, kiosk, promoterId, locations: locationNames, promoters: promoterNames, products: productNames,
  }), [valid, prepared, scopedPeriod, kiosk, promoterId, locationNames, promoterNames, productNames]);
  const stock = useMemo(() => data.products && analyzeStock(data.products, kiosk), [data.products, kiosk]);
  const focusedStock = stock?.balances.find(row => row.id === stockFocus?.id);
  const presence = useMemo(() => attendance?.rows && analyzePresence(attendance.rows, {
    ...scopedPeriod, kiosk, promoterId,
  }), [attendance, scopedPeriod, kiosk, promoterId]);
  const scope = [period.from, period.to, kiosk, promoterId, grouping].join('/');
  const periodLabel = valid ? range(period.from, period.to) + ' · IST' : '';
  const selectRange = (from, to) => setPeriod({ from, to, preset: null });
  const setOption = (key, value) => setPreferences(current => ({ ...current, [key]: value }));
  const salesEmpty = !valid ? 'Select a valid reporting period.' : loading ? 'Loading sales…' : 'Sales data is unavailable.';
  const salesWidget = (title, content) => stats ? content : <DashboardPanel title={title}><Empty>{salesEmpty}</Empty></DashboardPanel>;
  function inspectStock(row) {
    setStockFocus(current => ({ id: row.id, visit: (current?.visit || 0) + 1 }));
    setPreferences(current => current.hidden.includes('stockHistory')
      ? { ...current, hidden: current.hidden.filter(id => id !== 'stockHistory') } : current);
    requestAnimationFrame(() => {
      historyPanel.current?.focus({ preventScroll: true });
      historyPanel.current?.scrollIntoView({ block: 'nearest' });
    });
  }
  const panels = {
    sales: salesWidget('Sales trend', <SalesTrend key={scope} stats={stats} compare={compare}
      metric={preferences.salesMetric} onMetric={value => setOption('salesMetric', value)} onDrill={selectRange} />),
    highlights: salesWidget('Period highlights', <SalesHighlights stats={stats} />),
    childSales: salesWidget('Child product sales', <ChildProductSales key={scope} stats={stats} />),
    presence: <DashboardPanel title="Promoter activity" subtitle={periodLabel} link="#presence" linkLabel="Presence">
      {presence ? <PromoterActivity presence={presence} scope={scope} metric={preferences.workMetric}
        view={preferences.promoterView} onView={value => setOption('promoterView', value)}
        onMetric={value => setOption('workMetric', value)} onDrill={selectRange} onPromoter={setPromoterId} promoterId={promoterId} />
        : <Empty>{!valid ? 'Select a valid reporting period.' : attendance?.error ? 'Attendance is unavailable. Use Refresh to try again.' : 'Loading attendance…'}</Empty>}
    </DashboardPanel>,
    stockHistory: <DashboardPanel title="Available stock history" subtitle={periodLabel} link="#inventory-kiosk" linkLabel="Inventory">
      {stock ? <StockTimeline key={focusedStock ? focusedStock.id + '/' + stockFocus.visit : 'stock'} initialStock={focusedStock} stock={stock}
        period={scopedPeriod} kiosk={kiosk} valid={valid} revision={refresh} />
        : <Empty>{loading ? 'Loading stock…' : 'Stock data is unavailable.'}</Empty>}
    </DashboardPanel>,
    kiosks: salesWidget('Kiosk performance', <SalesBreakdown title="Kiosk performance" entity="Kiosk" rows={stats?.kiosks}
      compare={compare} onSelect={setKiosk} link="#locations" />),
    promoters: salesWidget('Promoter performance', <SalesBreakdown title="Promoter performance" entity="Promoter" rows={stats?.promoters}
      compare={compare} onSelect={setPromoterId} link="#promoters" />),
    products: salesWidget('Product performance', <ProductPerformance stats={stats} mode={preferences.productMode}
      onMode={value => setOption('productMode', value)} />),
    stockWatch: <StockWatch stock={stock} loading={loading} updated={data.updated} onHistory={inspectStock} />,
    recent: salesWidget('Recent confirmed orders', <RecentSales key={scope} rows={stats?.recent} />),
  };

  return <div className="analysis-dashboard" aria-busy={loading}>
    <div className="pagehead dashboard-pagehead">
      <div><h1>Dashboard</h1><p>Sales, promoter activity and kiosk inventory</p></div>
      <div className="dashboard-refresh">
        {data.updated && <small>{data.failed.length ? 'Refresh attempted' : 'Data refreshed'} {refreshDate.format(data.updated)} IST</small>}
        <button type="button" className="plain" onClick={load} disabled={loading}>
          <RefreshCw className={loading ? 'spin' : undefined} aria-hidden="true" />{loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>
    </div>
    <section className="panel dashboard-filters" aria-label="Dashboard filters">
      <div className="dashboard-presets" role="group" aria-label="Reporting period">
        <CalendarDays size={17} aria-hidden="true" />
        {[1, 7, 30, 90].map(days => <button type="button" key={days} aria-pressed={period.preset === days}
          onClick={() => setPeriod(presetRange(days))}>{days === 1 ? 'Today' : 'Last ' + days + ' days'}</button>)}
      </div>
      <div className="dashboard-filter-fields">
        <label>From<input type="date" value={period.from} max={today} onChange={event => selectRange(event.target.value, period.to)} /></label>
        <label>To<input type="date" value={period.to} max={today} onChange={event => selectRange(period.from, event.target.value)} /></label>
        <label><span><MapPin size={13} aria-hidden="true" /> Kiosk</span><select aria-label="Kiosk" value={kiosk} onChange={event => setKiosk(event.target.value)}>
          <option value="">All kiosks</option>
          {kiosk && !kioskOptions.some(([id]) => id === kiosk) && <option value={kiosk}>{kiosk}</option>}
          {kioskOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select></label>
        <label>Promoter<select aria-label="Promoter" value={promoterId} onChange={event => setPromoterId(event.target.value)}>
          <option value="">All promoters</option>
          {promoterId && !promoterOptions.some(([id]) => id === promoterId) && <option value={promoterId}>{promoterId}</option>}
          {promoterOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select></label>
        <label>Chart grouping<select value={grouping} onChange={event => setOption('grouping', event.target.value)}>
          <option value="auto">Automatic</option><option value="1">Daily</option><option value="7">7-day groups</option><option value="30">30-day groups</option>
        </select></label>
      </div>
    </section>
    <DashboardSettings preferences={preferences} setPreferences={setPreferences} />
    {Boolean(data.failed?.length) && <p className="error" role="alert">Could not load {data.failed.join(', ')}. Use Refresh to try again.</p>}
    {!valid ? <p className="error" role="alert">Select up to {MAX_REPORT_DAYS} days in chronological order, ending today or earlier (IST).</p>
      : <div className="dashboard-comparison">
        <strong>Reporting period · {periodLabel}</strong>
        {compare && stats && <span>Sales compared with {range(stats.previousFrom, stats.previousTo)}</span>}
      </div>}

    {!hidden.includes('kpis') && <div className="dashboard-kpis">
      {metrics.map(({ key, label, format, icon: Icon, tint }) => <section key={key} className={'panel dashboard-kpi ' + tint}>
        <div><h2>{label}</h2><span className="dashboard-kpi-icon"><Icon size={18} aria-hidden="true" /></span></div>
        <strong>{format(stats?.current[key])}</strong>
        {stats ? compare && <small><Change value={stats.current[key]} prior={stats.prior.orders ? stats.prior[key] : null} /><span>vs {format(stats.prior[key])}</span></small>
          : <small>{salesEmpty}</small>}
      </section>)}
    </div>}
    <div className="dashboard-grid dashboard-widgets">
      {order.filter(id => !hidden.includes(id)).map(id => <div key={id} className={'dashboard-widget dashboard-widget-' + id}
        ref={id === 'stockHistory' ? historyPanel : undefined} tabIndex={id === 'stockHistory' ? -1 : undefined}>{panels[id]}</div>)}
    </div>
    {stats && (stats.undated > 0 || stats.missingItems > 0) && <p className="dashboard-data-note" role="status">
      {stats.undated > 0 && <span>{count(stats.undated)} orders in this kiosk and promoter scope have no valid sale date.</span>}
      {stats.missingItems > 0 && <span>{count(stats.missingItems)} confirmed orders in the reporting period have no product lines.</span>}
    </p>}
    <details className="dashboard-definitions">
      <summary>How metrics are calculated</summary>
      <ul>
        <li>Sales use the order timestamp in IST and count confirmed orders. The comparison covers the same number of days immediately before the selected period.</li>
        <li>Pack revenue and sold units come from charged order lines. Child quantities come from recorded pack contents and appear as pieces.</li>
        <li>Promoter work shares use total work time or verified kiosk time. Target attainment counts ended shifts with a configured target. Attendance follows each saved shift's workday date.</li>
        <li>Inventory follows the kiosk and stock product selections. The stock watch shows current balances. Historical candles show opening, high, low and closing balances from recorded changes, with coverage beginning at the first observation.</li>
        <li>The promoter filter applies to sales and attendance.</li>
      </ul>
    </details>
  </div>;
}
