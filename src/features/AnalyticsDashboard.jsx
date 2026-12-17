import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownRight, ArrowUpRight, BarChart3, Boxes, CalendarDays, CircleDollarSign,
  ClipboardCheck, MapPin, RefreshCw, ShoppingBag, Wallet,
} from 'lucide-react';
import { repository, request } from '../core/api.js';
import { analyzePresence, analyzeSales, analyzeStock, dayDate, offsetDate, prepareDashboardSales, todayKey, UNASSIGNED } from './dashboardAnalysis.js';
import './analytics-dashboard.css';

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2 });
const compactInr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', notation: 'compact', maximumFractionDigits: 1 });
const integer = new Intl.NumberFormat('en-IN');
const percent = new Intl.NumberFormat('en-IN', { style: 'percent', maximumFractionDigits: 1 });
const dateFormat = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' });
const shortDate = new Intl.DateTimeFormat('en-IN', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const clock = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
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

function SalesTrend({ stats }) {
  const [metric, setMetric] = useState('revenue');
  const [active, setActive] = useState(null);
  const { format } = metrics.find(item => item.key === metric);
  const max = Math.max(0, ...stats.buckets.flatMap(bucket => [bucket.current[metric], bucket.prior[metric]]));
  const formatAxis = metric === 'revenue' ? value => compactInr.format(value) : value => count(Math.round(value));
  const selectedBucket = active == null ? null : stats.buckets[active];
  return <DashboardPanel title="Sales trend" subtitle={stats.length <= 10 ? 'Daily confirmed sales' : 'Confirmed sales grouped across the period'} className="dashboard-trend">
    <div className="dashboard-chart-tools">
      <div className="dashboard-legend"><span>Selected period</span><span>Previous period</span></div>
      <select aria-label="Chart metric" value={metric} onChange={event => setMetric(event.target.value)}>
        {metrics.slice(0, 3).map(item => <option value={item.key} key={item.key}>{item.short}</option>)}
      </select>
    </div>
    {!max ? <Empty>No {metric === 'revenue' ? 'revenue' : metric} recorded in either period.</Empty> : <>
      <div className="dashboard-chart">
        <div className="dashboard-chart-scale" aria-hidden="true">
          <span>{formatAxis(max)}</span><span>{max >= 2 && formatAxis(max / 2)}</span><span>{formatAxis(0)}</span>
        </div>
        <div className="dashboard-chart-groups" style={{ gridTemplateColumns: 'repeat(' + stats.buckets.length + ', minmax(0, 1fr))' }}>
          {stats.buckets.map((bucket, index) => {
            const label = range(dayDate(bucket.first), dayDate(bucket.last));
            return <button key={bucket.first} type="button" className="dashboard-chart-group"
              aria-pressed={active === index}
              aria-label={label + ', selected ' + format(bucket.current[metric]) + ', previous ' + format(bucket.prior[metric])}
              onClick={() => setActive(active === index ? null : index)}>
              <span className="dashboard-chart-bars" aria-hidden="true">
                <span style={{ height: bucket.current[metric] / max * 100 + '%' }} />
                <span style={{ height: bucket.prior[metric] / max * 100 + '%' }} />
              </span>
              <span className="dashboard-chart-date" aria-hidden="true">{shortDate.format(dayDate(bucket.first))}</span>
            </button>;
          })}
        </div>
      </div>
      <p className="dashboard-chart-detail" aria-live="polite">
        {selectedBucket ? <><strong>{range(dayDate(selectedBucket.first), dayDate(selectedBucket.last))}</strong> · {format(selectedBucket.current[metric])} selected · {format(selectedBucket.prior[metric])} previous</>
          : 'Select a bar group to see exact values.'}
      </p>
    </>}
  </DashboardPanel>;
}

function DashboardTable({ label, columns, rows, empty, limit = 5 }) {
  const [expanded, setExpanded] = useState(false);
  if (!rows.length) return <Empty>{empty}</Empty>;
  return <>
    <div className="dashboard-table-wrap" tabIndex={0} role="region" aria-label={label}>
      <table className="dashboard-table">
        <thead><tr>{columns.map(column => <th key={column.label} scope="col" className={column.numeric ? 'dashboard-number' : undefined}>{column.label}</th>)}</tr></thead>
        <tbody>{(expanded ? rows : rows.slice(0, limit)).map(row => <tr key={row.id}>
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

function SalesBreakdowns({ stats }) {
  const columns = [orderColumn, unitColumn, revenueColumn, changeColumn];
  return <>
    <DashboardPanel title="Kiosk performance" subtitle="Ranked by confirmed revenue" link="#locations" linkLabel="Locations">
      <DashboardTable label="Kiosk performance" rows={stats.kiosks} empty="No kiosk sales in either period."
        columns={[{ label: 'Kiosk', render: nameCell }, ...columns]} />
    </DashboardPanel>
    <DashboardPanel title="Promoter performance" subtitle="Ranked by confirmed revenue" link="#promoters" linkLabel="Promoters">
      <DashboardTable label="Promoter performance" rows={stats.promoters} empty="No promoter sales in either period."
        columns={[{ label: 'Promoter', render: nameCell }, ...columns]} />
    </DashboardPanel>
    <DashboardPanel title="Product performance" subtitle="Ranked by units sold on confirmed order lines" link="#products" linkLabel="Products" className="dashboard-products">
      <DashboardTable label="Product performance" rows={stats.products} empty="No product line items in the selected period."
        columns={[{ label: 'Product', render: nameCell }, unitColumn, orderColumn, revenueColumn]} />
    </DashboardPanel>
  </>;
}

function SalesHighlights({ stats }) {
  const top = stats.kiosks.find(row => row.orders);
  const total = [...stats.statuses.values()].reduce((sum, value) => sum + value, 0);
  return <DashboardPanel title="Period highlights" className="dashboard-highlights">
    <dl className="dashboard-insights">
      <div><dt>Highest revenue day</dt><dd>{stats.peak ? money(stats.peak[1]) : '—'}</dd><small>{stats.peak ? date(dayDate(stats.peak[0])) : 'No confirmed orders'}</small></div>
      <div><dt>Days with confirmed sales</dt><dd>{count(stats.sellingDays)} / {count(stats.length)}</dd></div>
      <div><dt>Leading kiosk by revenue</dt><dd>{top?.name || '—'}</dd>{top && stats.current.revenue > 0 && <small>{percent.format(top.revenue / stats.current.revenue)} of confirmed revenue</small>}</div>
    </dl>
    <div className="dashboard-order-mix">
      <h3>Order status</h3>
      {total ? <ul>{[...stats.statuses].sort(([a, n], [b, m]) => Number(b === 'CONFIRMED') - Number(a === 'CONFIRMED') || m - n)
        .map(([status, value]) => <li key={status} data-status={status}><span>{statusLabel(status)}</span><strong>{count(value)} <small>({percent.format(value / total)})</small></strong></li>)}</ul>
        : <p>No orders recorded in this period.</p>}
    </div>
  </DashboardPanel>;
}

function Operations({ stock, presence, today, loading }) {
  return <>
    <DashboardPanel title="Kiosk stock watch" subtitle="Current stock for active products by kiosk" link="#inventory-kiosk" linkLabel="Inventory">
      {!stock ? <Empty>{loading ? 'Loading stock…' : 'Stock data is unavailable.'}</Empty> : <>
        <p className="dashboard-stock-summary"><strong>{count(stock.out)}</strong> out of stock <span aria-hidden="true">·</span> <strong>{count(stock.rows.length - stock.out)}</strong> below minimum</p>
        <DashboardTable label="Kiosk stock exceptions" rows={stock.rows} empty="No stock exceptions in this selection." columns={[
          { label: 'Product', render: row => <><strong>{row.name}</strong><small>{row.kiosk}</small></> },
          { label: 'In stock', numeric: true, render: row => <strong className={row.stock === 0 ? 'dashboard-stock-out' : undefined}>{count(row.stock)}</strong> },
          { label: 'Minimum', numeric: true, render: row => count(row.minimum) },
        ]} />
      </>}
    </DashboardPanel>
    <DashboardPanel title="Promoter presence" subtitle={'Recorded workdays on ' + date(today)} link="#presence" linkLabel="Presence">
      {!presence ? <Empty>{loading ? 'Loading presence…' : 'Presence data is unavailable.'}</Empty> :
        <dl className="dashboard-insights dashboard-presence">
          <div><dt>Active promoters assigned</dt><dd>{count(presence.active)}</dd></div>
          <div><dt>Promoters with recorded presence</dt><dd>{count(presence.recorded)}</dd></div>
          <div><dt>Recorded kiosk time</dt><dd>{count(Math.floor(presence.minutes / 60))}h {count(presence.minutes % 60)}m</dd></div>
          <div><dt>Ended shifts below target</dt><dd>{count(presence.belowTarget)}</dd><small>Among workdays with saved presence</small></div>
        </dl>}
    </DashboardPanel>
  </>;
}

function RecentSales({ rows }) {
  return <DashboardPanel title="Recent confirmed orders" subtitle="Latest orders in the selected period" link="#sales" linkLabel="Sales" className="dashboard-recent">
    <DashboardTable label="Recent confirmed orders" rows={rows} limit={8} empty="No confirmed orders in the selected period." columns={[
      { label: 'Order', render: row => <strong className="dashboard-order-id" title={row.order}>{row.order || '—'}</strong> },
      { label: 'Date', render: row => date(dayDate(row.day)) },
      { label: 'Kiosk', render: row => row.location },
      { label: 'Promoter', render: row => row.promoter },
      { label: 'Products', render: row => row.product || '—' },
      unitColumn, revenueColumn,
    ]} />
  </DashboardPanel>;
}

const initialRange = () => {
  const to = todayKey();
  return { from: offsetDate(to, -29), to, preset: 30 };
};

export default function AnalyticsDashboard({ revision }) {
  const [period, setPeriod] = useState(initialRange);
  const [kiosk, setKiosk] = useState('');
  const [data, setData] = useState({});
  const [loading, setLoading] = useState(true);
  const version = useRef(0);
  const load = useCallback(async () => {
    const attempt = ++version.current;
    const today = todayKey();
    setLoading(true);
    const feeds = ['sales', 'locations', 'promoters', 'products', 'attendance'];
    const results = await Promise.allSettled([
      ...feeds.slice(0, -1).map(feed => repository(feed).list()),
      request('/admin/attendance?from=' + today + '&to=' + today),
    ]);
    if (attempt !== version.current) return;
    const values = Object.fromEntries(feeds.map((feed, index) => [feed, results[index].status === 'fulfilled' ? results[index].value : null]));
    setData({ ...values, today, updated: new Date(), failed: feeds.filter(feed => values[feed] == null) });
    setLoading(false);
  }, []);
  useEffect(() => {
    load();
    window.addEventListener('kiosk-records-changed', load);
    return () => { version.current++; window.removeEventListener('kiosk-records-changed', load); };
  }, [load, revision]);

  const prepared = useMemo(() => data.sales && prepareDashboardSales(data.sales), [data.sales]);
  const locationNames = useMemo(() => new Map((data.locations || []).map(row => [row.id, row.name])), [data.locations]);
  const kioskOptions = useMemo(() => {
    const options = new Map(locationNames);
    for (const sale of prepared || []) if (!options.has(sale.locationId)) options.set(sale.locationId, sale.locationId === UNASSIGNED ? 'Unassigned kiosk' : sale.locationId);
    return [...options].sort(([, a], [, b]) => a.localeCompare(b));
  }, [locationNames, prepared]);
  const stats = useMemo(() => prepared && analyzeSales(prepared, {
    ...period, kiosk, locations: locationNames,
    promoters: new Map((data.promoters || []).map(row => [row.id, row])),
    products: new Map((data.products || []).map(row => [row.id, row])),
  }), [prepared, period, kiosk, locationNames, data.promoters, data.products]);
  const stock = useMemo(() => data.products && analyzeStock(data.products, kiosk), [data.products, kiosk]);
  const presence = useMemo(() => data.attendance && analyzePresence(data.attendance, data.promoters, kiosk), [data.attendance, data.promoters, kiosk]);
  const today = data.today || todayKey();
  const invalidPeriod = !period.from || !period.to || period.from > period.to;
  const scopeKey = period.from + '/' + period.to + '/' + kiosk;

  function selectPreset(days) {
    const to = todayKey();
    setPeriod({ from: offsetDate(to, 1 - days), to, preset: days });
  }

  return <div className="analysis-dashboard" aria-busy={loading}>
    <div className="pagehead dashboard-pagehead">
      <div><h1>Dashboard</h1><p>Sales performance and kiosk operations</p></div>
      <div className="dashboard-refresh">
        {data.updated && <small>Refreshed at {clock.format(data.updated)} IST</small>}
        <button type="button" className="plain" onClick={load} disabled={loading}>
          <RefreshCw className={loading ? 'spin' : undefined} aria-hidden="true" />{loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>
    </div>

    <section className="panel dashboard-filters" aria-label="Dashboard filters">
      <div className="dashboard-presets" role="group" aria-label="Sales reporting period">
        <CalendarDays size={17} aria-hidden="true" />
        {[7, 30, 90].map(days => <button type="button" key={days} aria-pressed={period.preset === days} onClick={() => selectPreset(days)}>Last {days} days</button>)}
      </div>
      <div className="dashboard-filter-fields">
        <label>From<input type="date" value={period.from} max={period.to || undefined}
          onChange={event => setPeriod({ ...period, from: event.target.value, preset: null })} /></label>
        <label>To<input type="date" value={period.to} min={period.from || undefined}
          onChange={event => setPeriod({ ...period, to: event.target.value, preset: null })} /></label>
        <label><span><MapPin size={13} aria-hidden="true" /> Kiosk</span>
          <select value={kiosk} onChange={event => setKiosk(event.target.value)}>
            <option value="">All kiosks</option>
            {kiosk && !kioskOptions.some(([id]) => id === kiosk) && <option value={kiosk}>{kiosk}</option>}
            {kioskOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
      </div>
    </section>
    {Boolean(data.failed?.length) && <p className="error" role="alert">Could not load {data.failed.join(', ')}. Use Refresh to try again.</p>}
    {invalidPeriod && <p className="error" role="alert">Select a start and end date in chronological order.</p>}
    {stats && <div className="dashboard-comparison">
      <strong>{range(period.from, period.to)}</strong>
      <span>Compared with {range(stats.previousFrom, stats.previousTo)} · IST</span>
    </div>}

    <div className="dashboard-kpis">
      {metrics.map(({ key, label, format, icon: Icon, tint }) => <section key={key} className={'panel dashboard-kpi ' + tint}>
        <div><h2>{label}</h2><span className="dashboard-kpi-icon"><Icon size={18} aria-hidden="true" /></span></div>
        <strong>{format(stats?.current[key])}</strong>
        {stats ? <small><Change value={stats.current[key]} prior={stats.prior.orders ? stats.prior[key] : null} /><span>vs {format(stats.prior[key])}</span></small>
          : <small>{invalidPeriod ? 'Select a date range' : loading ? 'Loading sales…' : 'Sales unavailable'}</small>}
      </section>)}
    </div>
    {stats && <>
      <div className="dashboard-grid dashboard-overview">
        <SalesTrend key={scopeKey} stats={stats} />
        <SalesHighlights stats={stats} />
      </div>
      <div className="dashboard-section-title"><BarChart3 size={19} aria-hidden="true" /><h2>Sales breakdown</h2></div>
      <div className="dashboard-grid dashboard-breakdowns" key={scopeKey}>
        <SalesBreakdowns stats={stats} />
        <RecentSales rows={stats.recent} />
      </div>
      {(stats.undated > 0 || stats.missingItems > 0) && <p className="dashboard-data-note" role="status">
        {stats.undated > 0 && <span>{count(stats.undated)} {stats.undated === 1 ? 'order has' : 'orders have'} no valid sale date and cannot be placed in a reporting period.</span>}
        {stats.missingItems > 0 && <span>{count(stats.missingItems)} confirmed {stats.missingItems === 1 ? 'order has' : 'orders have'} no product line items.</span>}
      </p>}
    </>}

    <div className="dashboard-section-title">
      <ClipboardCheck size={19} aria-hidden="true" /><h2>Operations snapshot</h2>
      <span>Current stock and today’s presence follow the kiosk filter.</span>
    </div>
    <div className="dashboard-grid dashboard-operations">
      <Operations stock={stock} presence={presence} today={today} loading={loading} />
    </div>
    <details className="dashboard-definitions">
      <summary>How metrics are calculated</summary>
      <ul>
        <li>Revenue, order count and average order value use confirmed orders. Average order value is confirmed revenue divided by confirmed orders.</li>
        <li>Units and product rankings count sold order lines. Pack contents are included with the pack.</li>
        <li>The comparison uses the same number of calendar days immediately before the selected period. The current day can be partial.</li>
        <li>Kiosk sales use the location recorded on the order. Orders without a location appear under Unassigned kiosk.</li>
        <li>Stock flags active products with zero stock or stock below the configured minimum. Presence only counts saved workday records.</li>
      </ul>
    </details>
  </div>;
}
