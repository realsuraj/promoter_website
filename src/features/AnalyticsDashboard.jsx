import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownRight, ArrowUpRight, Boxes, CalendarDays, CircleDollarSign,
  MapPin, RefreshCw, ShoppingBag, Wallet,
} from 'lucide-react';
import { repository, request } from '../core/api.js';
import { BUSINESS_ZONE } from '../core/businessTime.js';
import { analyzePresence, analyzeSales, analyzeStock, dayDate, latestProductSaleDate, MAX_REPORT_DAYS, offsetDate, prepareDashboardSales, rangeLength, todayKey, UNASSIGNED } from './dashboardAnalysis.js';
import { PromoterActivity, ShareChart, StockTimeline } from './DashboardCharts.jsx';
import KioskPresenceCharts from './KioskPresenceCharts.jsx';
import './analytics-dashboard.css';

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2 });
const compactInr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', notation: 'compact', maximumFractionDigits: 1 });
const compactCount = new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 });
const integer = new Intl.NumberFormat('en-IN');
const percent = new Intl.NumberFormat('en-IN', { style: 'percent', maximumFractionDigits: 1 });
const rate = value => value == null ? '—' : percent.format(value);
const dateFormat = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' });
const shortDate = new Intl.DateTimeFormat('en-IN', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const refreshDate = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: BUSINESS_ZONE });
const money = value => value == null ? '—' : inr.format(value);
const count = value => value == null ? '—' : integer.format(value);
const date = value => dateFormat.format(new Date(value));
const range = (first, last) => dateFormat.formatRange(new Date(first), new Date(last));
const metrics = [
  { key: 'revenue', label: 'Confirmed revenue', short: 'Revenue', format: money, icon: CircleDollarSign, tint: 'mint' },
  { key: 'orders', label: 'Confirmed orders', short: 'Orders', format: count, icon: ShoppingBag, tint: 'sky' },
  { key: 'units', label: 'Units sold', short: 'Units sold', format: count, icon: Boxes, tint: 'lilac' },
  { key: 'average', label: 'Average order value', short: 'Average order value', format: money, icon: Wallet, tint: 'gold' },
  { key: 'multiUnitRate', label: 'Multi-unit order rate', short: 'Multi-unit order rate', format: rate, icon: Boxes, tint: 'lilac' },
];
const headlineMetrics = ['revenue', 'orders', 'locations', 'average'].map(key => key === 'locations'
  ? { key, label: 'Total locations', format: count, icon: MapPin, tint: 'lilac' }
  : metrics.find(metric => metric.key === key));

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

function salesAxis(peak, wholeNumbers) {
  const roughStep = peak / 4;
  const magnitude = 10 ** Math.floor(Math.log10(roughStep));
  const minimumStep = wholeNumbers ? 1 : 0.01;
  const step = [1, 2, 2.5, 5, 10].map(value => value * magnitude)
    .find(value => value >= Math.max(roughStep, minimumStep) && (!wholeNumbers || Number.isInteger(value))) ?? minimumStep;
  const intervals = Math.ceil(peak / step);
  return Array.from({ length: intervals + 1 }, (_, index) => (intervals - index) * step);
}

function SalesBucketDetails({ name, first, last, total, daily, format, metric }) {
  const days = [...daily].sort(([dayA], [dayB]) => dayA - dayB);
  return <div>
    <strong>{name} · {range(dayDate(first), dayDate(last))}</strong> · {format(total[metric])}
    {first !== last && days.length === 1 && <span> · Sales on {date(dayDate(days[0][0]))}</span>}
    {first !== last && days.length > 1 && <details className="dashboard-bucket-days">
      <summary>Daily breakdown</summary>
      <ul>{days.map(([day, values]) => <li key={day}>{date(dayDate(day))} · {format(values[metric])}</li>)}</ul>
    </details>}
  </div>;
}

function SalesTrend({ stats, metric, onMetric, onDrill, showZeroDays }) {
  const [active, setActive] = useState(null);
  const chartScroll = useRef(null);
  const { format } = metrics.find(item => item.key === metric);
  const showPrior = stats.prior.orders > 0;
  const timeline = showPrior ? [...stats.priorBuckets, ...stats.buckets] : stats.buckets;
  const peak = Math.max(0, ...timeline.map(bucket => bucket.total[metric]));
  const showChart = peak > 0 || showZeroDays;
  const ticks = showChart ? salesAxis(peak || 1, metric !== 'revenue') : [];
  const max = ticks[0];
  const formatAxis = metric === 'revenue' ? value => value >= 1000 ? compactInr.format(value) : money(value) : count;
  const selectedBucket = timeline.find(bucket => bucket.first === active);
  const grouped = timeline.some(bucket => bucket.first !== bucket.last);
  useEffect(() => {
    const chart = chartScroll.current;
    if (chart) chart.scrollLeft = chart.scrollWidth - chart.clientWidth;
  }, [showPrior, showChart]);
  return <DashboardPanel title="Sales trend" subtitle={grouped ? 'Confirmed sales by date range (IST)' : 'Confirmed sales by day (IST)'} className="dashboard-trend">
    <div className="dashboard-chart-tools">
      <div className="dashboard-legend"><span>Selected period</span>{showPrior && <span>Previous period</span>}</div>
      <select aria-label="Sales chart metric" value={metric} onChange={event => onMetric(event.target.value)}>
        {metrics.slice(0, 3).map(item => <option value={item.key} key={item.key}>{item.short}</option>)}
      </select>
    </div>
    {!showChart ? <Empty>No {metric === 'revenue' ? 'revenue' : metric} recorded in the displayed periods.</Empty> : <>
      <div ref={chartScroll} className="dashboard-trend-scroll" tabIndex={0} role="region" aria-label="Sales trend chart">
        <div className="dashboard-chart">
          <div className="dashboard-chart-scale" aria-hidden="true">
            {ticks.map(tick => <span key={tick}>{formatAxis(tick)}</span>)}
          </div>
          <div className="dashboard-chart-groups" data-grouped={grouped} style={{
            '--grid-steps': ticks.length - 1,
            gridTemplateColumns: 'repeat(' + timeline.length + ', minmax(0, 1fr))',
            minWidth: timeline.length * (grouped ? 62 : 54),
          }}>
            {timeline.map(bucket => {
              const first = dayDate(bucket.first);
              const last = dayDate(bucket.last);
              const name = bucket.previous ? 'Previous period' : 'Selected period';
              const detail = name + ', ' + range(first, last) + ', ' + format(bucket.total[metric]);
              const value = bucket.total[metric];
              const label = (value >= 1000
                ? (metric === 'revenue' ? compactInr : compactCount).format(value)
                : format(value)).replace('K', 'k');
              return <button key={bucket.first} type="button" className="dashboard-chart-group"
                data-period={bucket.previous ? 'previous' : 'selected'}
                aria-pressed={active === bucket.first}
                aria-label={detail} title={detail}
                onClick={() => setActive(active === bucket.first ? null : bucket.first)}>
                <span className="dashboard-chart-bars" aria-hidden="true" style={{ '--bar-height': value / max * 100 + '%' }}>
                  <span className="dashboard-chart-bar" />
                  <span className="dashboard-chart-value">{label}</span>
                </span>
                <span className="dashboard-chart-date" aria-hidden="true">{shortDate.formatRange(first, last)}</span>
              </button>;
            })}
          </div>
        </div>
      </div>
      <div className="dashboard-chart-detail" aria-live="polite">
        {selectedBucket
          ? <SalesBucketDetails key={selectedBucket.first} name={selectedBucket.previous ? 'Previous period' : 'Selected period'}
              first={selectedBucket.first} last={selectedBucket.last} total={selectedBucket.total} daily={selectedBucket.daily}
              metric={metric} format={format} />
          : 'Select a date to see its sales total.'}
      </div>
      {selectedBucket && (selectedBucket.previous || selectedBucket.last - selectedBucket.first + 1 < stats.length) &&
        <button className="plain dashboard-expand" type="button" onClick={() =>
          onDrill(dayDate(selectedBucket.first).toISOString().slice(0, 10), dayDate(selectedBucket.last).toISOString().slice(0, 10))}>Use these dates</button>}
    </>}
  </DashboardPanel>;
}

function DashboardTable({ label, columns, rows, empty }) {
  const [expanded, setExpanded] = useState(false);
  if (!rows.length) return <Empty>{empty}</Empty>;
  const limit = 5;
  const visible = expanded ? rows : rows.slice(0, limit);
  return <>
    <div className="dashboard-table-wrap" tabIndex={0} role="region" aria-label={label}>
      <table className="dashboard-table">
        <thead><tr>{columns.map(column => <th key={column.label} scope="col" className={column.numeric ? 'dashboard-number' : undefined}>{column.label}</th>)}</tr></thead>
        <tbody>{visible.map(row => <tr key={row.id}>
          {columns.map(column => <td key={column.label} className={column.numeric ? 'dashboard-number' : undefined}>{column.render(row)}</td>)}
        </tr>)}</tbody>
      </table>
    </div>
    {rows.length > limit && <button type="button" className="plain dashboard-expand" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>
      {expanded ? 'Show fewer rows' : 'Show all ' + count(rows.length) + ' rows'}
    </button>}
  </>;
}

const nameCell = row => <><strong>{row.name}</strong>{row.detail && <small>{row.detail}</small>}</>;
const orderColumn = { label: 'Orders', numeric: true, render: row => count(row.orders) };
const unitColumn = { label: 'Units', numeric: true, render: row => count(row.units) };
const revenueColumn = { label: 'Revenue', numeric: true, render: row => money(row.revenue) };
const changeColumn = { label: 'Revenue change', numeric: true, render: row => <Change value={row.revenue} prior={row.prior.orders ? row.prior.revenue : null} /> };

function SalesBreakdown({ title, entity, rows, onSelect, link }) {
  const [metric, setMetric] = useState('revenue');
  const ranking = metrics.find(item => item.key === metric);
  const ranked = [...rows].sort((a, b) =>
    (b[metric] ?? -Infinity) - (a[metric] ?? -Infinity)
    || (metric === 'multiUnitRate' ? b.quantifiedOrders - a.quantifiedOrders : 0)
    || (b.prior[metric] ?? -Infinity) - (a.prior[metric] ?? -Infinity)
    || a.name.localeCompare(b.name));
  const max = ranked[0]?.[metric] || 1;
  const rankingColumn = column => ({ ...column, render: row => <span className="dashboard-rank-value">
    <span aria-hidden="true" style={{ width: Math.max(0, row[metric]) / max * 100 + '%' }} />
    <strong>{ranking.format(row[metric])}</strong>
  </span> });
  const columns = [orderColumn, unitColumn, revenueColumn].map(column =>
    column.label === ({ revenue: 'Revenue', orders: 'Orders', units: 'Units' })[metric] ? rankingColumn(column) : column);
  if (metric === 'average') columns.push(rankingColumn({ label: 'Avg. order value', numeric: true }));
  if (metric === 'multiUnitRate') columns.push(
    { label: '2+ unit orders', numeric: true, render: row => `${count(row.multiUnitOrders)} / ${count(row.quantifiedOrders)}` },
    rankingColumn({ label: 'Multi-unit rate', numeric: true }),
  );
  return <DashboardPanel title={title} link={link} linkLabel={entity === 'Kiosk' ? 'Locations' : 'Promoters'} className="dashboard-ranking">
    <div className="dashboard-filter-fields dashboard-chart-tools">
      <label>Rank by<select aria-label={title + ' ranking'} value={metric} onChange={event => setMetric(event.target.value)}>
        {metrics.map(item => <option key={item.key} value={item.key}>{item.short}</option>)}
      </select></label>
    </div>
    <DashboardTable label={title} rows={ranked} empty="No confirmed sales in the displayed periods."
      columns={[{ label: entity, render: row => <><button className="dashboard-text-button" type="button" onClick={() => onSelect(row.id)}
        title={`Filter dashboard to ${row.name}`}>{row.name}</button>{row.detail && <small>{row.detail}</small>}</> },
      ...columns, changeColumn]} />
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

function ProductPerformance({ stats, latest, onViewDate, mode, onMode }) {
  const [sku, setSku] = useState('');
  const [sort, setSort] = useState('units');
  const variants = mode === 'variants';
  const sortKey = variants && sort === 'revenue' ? 'units' : sort;
  const products = variants ? stats.variants : stats.products;
  const skuOptions = new Map(products.filter(row => row.detail).map(row => [row.detail, row.name]));
  const selectedSku = skuOptions.has(sku) ? sku : '';
  const rows = products.filter(row => !selectedSku || row.detail === selectedSku)
    .sort((a, b) => b[sortKey] - a[sortKey] || b.units - a.units || b.lastSold - a.lastSold || a.name.localeCompare(b.name));
  const subtitle = variants ? 'Child pieces from confirmed pack sales' : 'Sold products and their recorded pack contents';
  return <DashboardPanel title="Product performance" subtitle={subtitle}
    link="#products" linkLabel="Products" className="dashboard-products">
    <div className="dashboard-filter-fields dashboard-chart-tools">
      <label>View<select value={mode} onChange={event => { setSku(''); onMode(event.target.value); }}>
        <option value="products">Products and packs</option><option value="variants">Child variants</option>
      </select></label>
      <label>SKU<select value={selectedSku} onChange={event => setSku(event.target.value)}>
        <option value="">All SKUs</option>
        {[...skuOptions].sort(([left], [right]) => left.localeCompare(right)).map(([value, name]) =>
          <option key={value} value={value}>{value} · {name}</option>)}
      </select></label>
      <label>Rank by<select value={sortKey} onChange={event => setSort(event.target.value)}>
        <option value="units">{variants ? 'Pieces' : 'Units'}</option><option value="orders">Orders</option>
        {!variants && <option value="revenue">Revenue</option>}
        <option value="lastSold">Most recent sale</option>
      </select></label>
    </div>
    {latest && <button className="plain" type="button" onClick={() => onViewDate(latest, latest)}>View sales on {date(latest)}</button>}
    <DashboardTable key={mode} label="Product performance" rows={rows} empty="No product lines match this selection." columns={[
      { label: variants ? 'Child variant' : 'Product', render: row => <>
        {!variants && Boolean(row.children.length) && <details className="dashboard-pack">
          <summary>{count(row.children.length)} child {row.children.length === 1 ? 'variant' : 'variants'}</summary>
          <ul>{row.children.map(child => <li key={child.id}>{child.name}{child.detail && ` · ${child.detail}`} · {count(child.units)} pieces · {count(child.orders)} orders</li>)}</ul>
        </details>}
        {nameCell(row)}
        <small>Last sold {date(dayDate(row.lastSold))} (IST)</small>
        {variants && <small>In {row.parents.join(', ')}</small>}
      </> },
      { ...unitColumn, label: variants ? 'Pieces' : 'Units' }, orderColumn, ...(!variants ? [revenueColumn] : []),
    ]} />
  </DashboardPanel>;
}

function TopLocationSales({ kiosks, onSelect }) {
  const top = kiosks.filter(row => row.id !== UNASSIGNED && row.orders > 0).slice(0, 5);
  const max = Math.max(0, top[0]?.revenue ?? 0) || 1;
  return <DashboardPanel title="Top location sales" subtitle="Top 5 locations by confirmed revenue in the selected period"
    link="#sales" linkLabel="Sales">
    {top.length ? <ol className="dashboard-location-sales" aria-label="Locations ranked by confirmed revenue">
      {top.map(row => <li key={row.id}>
        <button type="button" className="dashboard-text-button" onClick={() => onSelect(row.id)}
          title={'Filter dashboard to ' + row.name}>{row.name}</button>
        <strong>{money(row.revenue)}</strong>
        <span className="dashboard-location-bar" aria-hidden="true">
          <span style={{ width: Math.max(0, row.revenue / max) * 100 + '%' }} />
        </span>
        <small>{count(row.orders)} {row.orders === 1 ? 'order' : 'orders'}</small>
      </li>)}
    </ol> : <Empty>No confirmed sales assigned to a location in this selection.</Empty>}
  </DashboardPanel>;
}

function StockWatch({ products, kiosk, loading, updated, onHistory, cutoff, revision }) {
  const [filter, setFilter] = useState('all');
  const [result, setResult] = useState(null);
  const past = cutoff && cutoff < todayKey();
  useEffect(() => {
    if (!past) return;
    const controller = new AbortController();
    request('/admin/kiosk-stock-closing?date=' + cutoff, 'GET', undefined, true, { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setResult({ cutoff, revision, data }); })
      .catch(() => { if (!controller.signal.aborted) setResult({ cutoff, revision, error: true }); });
    return () => controller.abort();
  }, [past, cutoff, revision]);
  const report = past && result?.cutoff === cutoff && result.revision === revision ? result : null;
  const stock = useMemo(() => products && cutoff && (!past || report?.data)
    ? analyzeStock(products, kiosk, report?.data) : null, [products, kiosk, cutoff, past, report]);
  const rows = filter === 'in' ? stock?.balances.filter(row => row.status === 'in')
    : stock?.rows.filter(row => filter === 'all' || filter === row.status);
  const missing = past ? 'No balance recorded' : 'Stock not entered';
  const subtitle = past ? 'Closing stock on ' + date(cutoff) + ' (IST) · Current active products and minimums'
    : cutoff && updated ? 'Current stock · ' + refreshDate.format(updated) + ' IST' : '';
  return <DashboardPanel title="Kiosk stock watch" subtitle={subtitle}
    link="#inventory-kiosk" linkLabel="Inventory">
      {!stock ? <Empty>{!cutoff ? 'Select a valid reporting period.' : loading || (past && !report) ? 'Loading stock…' : 'Stock data is unavailable. Use Refresh to retry.'}</Empty> : <>
        <div className="dashboard-presets dashboard-chart-tools dashboard-stock-filters" role="group" aria-label="Stock status">
          {[['all', 'All exceptions', stock.rows.length], ['out', 'Out of stock', stock.out],
            ['low', 'Low stock', stock.rows.length - stock.out - stock.missing],
            ['in', 'In stock', stock.balances.length - stock.rows.length],
            ['missing', missing, stock.missing]].map(([id, label, total]) =>
            <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}>{label} ({count(total)})</button>)}
        </div>
        <DashboardTable key={filter} label="Kiosk stock balances" rows={rows} empty="No balances match this selection." columns={[
          { label: 'Product', render: row => <><button type="button" className="dashboard-text-button"
            title={'View stock history for ' + row.name} onClick={() => onHistory(row)}>{row.name}</button><small>{row.kiosk}</small></> },
          { label: past ? 'Closing stock' : 'Current stock', numeric: true, render: row => <strong className={row.stock === 0 ? 'dashboard-stock-out' : undefined}>{row.stock == null ? missing : count(row.stock)}</strong> },
          ...(past ? [{ label: 'Current stock', numeric: true, render: row => row.current == null ? 'Not entered' : count(row.current) }] : []),
          { label: 'Minimum', numeric: true, render: row => count(row.minimum) },
          { label: 'Shortfall', numeric: true, render: row => row.stock == null ? '—' : count(Math.max(0, row.minimum - row.stock)) },
        ]} />
      </>}
  </DashboardPanel>;
}

const preferencesKey = 'kiosk-dashboard-preferences-v1';
const defaultPreferences = {
  grouping: 'auto', salesMetric: 'revenue', workMetric: 'work', productMode: 'products', promoterView: 'pie',
};

function readPreferences() {
  try {
    const saved = JSON.parse(localStorage.getItem(preferencesKey));
    if (!saved) return defaultPreferences;
    return {
      grouping: ['auto', '1', '7', '30'].includes(saved.grouping) ? saved.grouping : defaultPreferences.grouping,
      salesMetric: ['revenue', 'orders', 'units'].includes(saved.salesMetric) ? saved.salesMetric : defaultPreferences.salesMetric,
      workMetric: ['work', 'verified', 'people'].includes(saved.workMetric) ? saved.workMetric : defaultPreferences.workMetric,
      productMode: saved.productMode === 'variants' ? 'variants' : defaultPreferences.productMode,
      promoterView: saved.promoterView === 'trend' ? 'trend' : defaultPreferences.promoterView,
    };
  } catch {
    return defaultPreferences;
  }
}

function useAttendance(from, to, promoterId, valid, revision) {
  const [result, setResult] = useState(null);
  const key = JSON.stringify([from, to, promoterId, revision]);
  useEffect(() => {
    if (!valid) return;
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
  }, [from, to, promoterId, valid, revision, key]);
  return valid && result?.key === key ? result : null;
}

function presetRange(days) {
  const to = todayKey();
  return { from: offsetDate(to, 1 - days), to, preset: days };
}

export default function AnalyticsDashboard({ revision }) {
  const [period, setPeriod] = useState(() => presetRange(7));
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
    try { localStorage.setItem(preferencesKey, JSON.stringify(preferences)); } catch { /* Browser storage is optional. */ }
  }, [preferences]);

  const { grouping } = preferences;
  const lastSevenDays = period.preset === 7;
  const salesGrouping = lastSevenDays ? '1' : grouping;
  const today = todayKey();
  const length = rangeLength(period.from, period.to);
  const valid = length >= 1 && length <= MAX_REPORT_DAYS && period.to <= today;
  const scopedPeriod = useMemo(() => ({ ...period, grouping }), [period, grouping]);
  const attendance = useAttendance(period.from, period.to, promoterId, valid, refresh);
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
    from: period.from, to: period.to, grouping: salesGrouping,
    kiosk, promoterId, locations: locationNames, promoters: promoterNames, products: productNames,
  }), [valid, prepared, period.from, period.to, salesGrouping, kiosk, promoterId, locationNames, promoterNames, productNames]);
  const latestProducts = useMemo(() => {
    if (!stats || stats.products.length) return null;
    return latestProductSaleDate(prepared, { before: scopedPeriod.from, kiosk, promoterId });
  }, [stats, prepared, scopedPeriod.from, kiosk, promoterId]);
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
  const locationsStatus = data.locations ? 'Registered locations' : loading ? 'Loading locations…' : 'Location data is unavailable.';
  const attendanceEmpty = !valid ? 'Select a valid reporting period.' : attendance?.error
    ? 'Attendance is unavailable. Use Refresh to try again.' : 'Loading attendance…';
  const salesWidget = (title, content) => stats ? content : <DashboardPanel title={title}><Empty>{salesEmpty}</Empty></DashboardPanel>;
  function inspectStock(row) {
    setStockFocus(current => ({ id: row.id, visit: (current?.visit || 0) + 1 }));
    requestAnimationFrame(() => {
      historyPanel.current?.focus({ preventScroll: true });
      historyPanel.current?.scrollIntoView({ block: 'nearest' });
    });
  }
  const panels = {
    sales: salesWidget('Sales trend', <SalesTrend key={[period.from, period.to, kiosk, promoterId, salesGrouping].join('/')} stats={stats} showZeroDays={lastSevenDays}
      metric={preferences.salesMetric} onMetric={value => setOption('salesMetric', value)} onDrill={selectRange} />),
    highlights: salesWidget('Top location sales', <TopLocationSales kiosks={stats?.kiosks} onSelect={setKiosk} />),
    childSales: salesWidget('Child product sales', <ChildProductSales key={scope} stats={stats} />),
    presence: <DashboardPanel title="Promoter activity" subtitle={periodLabel} link="#presence" linkLabel="Presence">
      {presence ? <PromoterActivity presence={presence} scope={scope} metric={preferences.workMetric}
        view={preferences.promoterView} onView={value => setOption('promoterView', value)}
        onMetric={value => setOption('workMetric', value)} onDrill={selectRange} onPromoter={setPromoterId} promoterId={promoterId} />
        : <Empty>{attendanceEmpty}</Empty>}
    </DashboardPanel>,
    kioskPresence: <KioskPresenceCharts presence={presence} roster={data.promoters || []}
      kiosk={kiosk} promoterId={promoterId} unavailable={attendanceEmpty} />,
    stockHistory: <DashboardPanel title="Available stock history" subtitle={periodLabel} link="#inventory-kiosk" linkLabel="Inventory">
      {stock ? <StockTimeline key={focusedStock ? focusedStock.id + '/' + stockFocus.visit : 'stock'} initialStock={focusedStock} stock={stock}
        period={scopedPeriod} kiosk={kiosk} valid={valid} revision={refresh} />
        : <Empty>{loading ? 'Loading stock…' : 'Stock data is unavailable.'}</Empty>}
    </DashboardPanel>,
    stockWatch: <StockWatch products={data.products} kiosk={kiosk} cutoff={valid ? period.to : null} revision={refresh}
      loading={loading} updated={data.updated} onHistory={inspectStock} />,
    kiosks: salesWidget('Kiosk performance', <SalesBreakdown title="Kiosk performance" entity="Kiosk" rows={stats?.kiosks}
      onSelect={setKiosk} link="#locations" />),
    promoters: salesWidget('Promoter performance', <SalesBreakdown title="Promoter performance" entity="Promoter" rows={stats?.promoters}
      onSelect={setPromoterId} link="#promoters" />),
    products: salesWidget('Product performance', <ProductPerformance stats={stats} latest={latestProducts} onViewDate={selectRange} mode={preferences.productMode}
      onMode={value => setOption('productMode', value)} />),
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
    {Boolean(data.failed?.length) && <p className="error" role="alert">Could not load {data.failed.join(', ')}. Use Refresh to try again.</p>}
    {!valid ? <p className="error" role="alert">Select up to {MAX_REPORT_DAYS} days in chronological order, ending today or earlier (IST).</p>
      : <div className="dashboard-comparison">
        <strong>Reporting period · {periodLabel}</strong>
        {stats && <span>Sales compared with {range(stats.previousFrom, stats.previousTo)}</span>}
      </div>}

    <div className="dashboard-kpis">
      {headlineMetrics.map(({ key, label, format, icon: Icon, tint }) => <section key={key} className={'panel dashboard-kpi ' + tint}>
        <div><h2>{label}</h2><span className="dashboard-kpi-icon"><Icon size={18} aria-hidden="true" /></span></div>
        <strong>{format(key === 'locations' ? data.locations?.length : stats?.current[key])}</strong>
        {key === 'locations' ? <small>{locationsStatus}</small>
          : stats ? <small><Change value={stats.current[key]} prior={stats.prior.orders ? stats.prior[key] : null} /><span>vs {format(stats.prior[key])}</span></small>
          : <small>{salesEmpty}</small>}
      </section>)}
    </div>
    <div className="dashboard-grid dashboard-widgets">
      {Object.entries(panels).map(([id, panel]) => <div key={id} className={'dashboard-widget dashboard-widget-' + id}
        ref={id === 'stockHistory' ? historyPanel : undefined} tabIndex={id === 'stockHistory' ? -1 : undefined}>{panel}</div>)}
    </div>
    {stats && (stats.undated > 0 || stats.missingItems > 0) && <p className="dashboard-data-note" role="status">
      {stats.undated > 0 && <span>{count(stats.undated)} orders in this kiosk and promoter scope have no valid sale date.</span>}
      {stats.missingItems > 0 && <span>{count(stats.missingItems)} confirmed orders in the reporting period have no product lines.</span>}
    </p>}
  </div>;
}
