import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownRight, ArrowUpRight, Boxes, CircleDollarSign,
  MapPin, RefreshCw, ShoppingBag, Wallet,
} from 'lucide-react';
import { repository, request } from '../core/api.js';
import { BUSINESS_ZONE } from '../core/businessTime.js';
import { analyzePresence, analyzeSales, analyzeProductTrend, productPerformancePacks, dashboardLocationScope, inventoryProductStock, dayDate, MAX_REPORT_DAYS, offsetDate, prepareDashboardSales, rangeLength, todayKey, UNASSIGNED } from './dashboardAnalysis.js';
import { ShareChart, Timeline } from './DashboardCharts.jsx';
import { dashboardChartColor } from './dashboardChartColors.js';
import { productRole } from './productPricing.js';
import KioskPresenceCharts from './KioskPresenceCharts.jsx';
import './analytics-dashboard.css';

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2 });
const compactInr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', notation: 'compact', maximumFractionDigits: 1 });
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
  { key: 'revenue', label: 'Revenue', short: 'Revenue', format: money, icon: CircleDollarSign, tint: 'mint' },
  { key: 'orders', label: 'Orders', short: 'Orders', format: count, icon: ShoppingBag, tint: 'sky' },
  { key: 'units', label: 'Units sold', short: 'Units sold', format: count, icon: Boxes, tint: 'lilac' },
  { key: 'average', label: 'Average order value', short: 'Average order value', format: money, icon: Wallet, tint: 'gold' },
  { key: 'multiUnitRate', label: 'Multi-unit order rate', short: 'Multi-unit order rate', format: rate, icon: Boxes, tint: 'lilac' },
];
const headlineMetrics = ['revenue', 'orders', 'locations', 'average'].map(key => key === 'locations'
  ? { key, label: 'Total stores', format: count, icon: MapPin, tint: 'lilac' }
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

function DashboardPanel({ title, subtitle, link, linkLabel, className = '', headerControl, children }) {
  return <section className={'panel dashboard-panel ' + className}>
    <header className="dashboard-panel-heading">
      <div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
      {(headerControl || link) && <div className="dashboard-panel-actions">
        {headerControl}
        {link && <a href={link}>{linkLabel}<ArrowUpRight size={14} aria-hidden="true" /></a>}
      </div>}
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

function SalesTrend({ stats, onDrill, showZeroDays }) {
  const metric = 'revenue';
  const [active, setActive] = useState(null);
  const chartScroll = useRef(null);
  const format = money;
  const showPrior = stats.prior.orders > 0;
  const timeline = showPrior ? [...stats.priorBuckets, ...stats.buckets] : stats.buckets;
  const peak = Math.max(0, ...timeline.map(bucket => bucket.total[metric]));
  const showChart = peak > 0 || showZeroDays;
  const ticks = showChart ? salesAxis(peak || 1, false) : [];
  const max = ticks[0];
  const formatAxis = value => value >= 1000 ? compactInr.format(value) : money(value);
  const selectedBucket = timeline.find(bucket => bucket.first === active);
  const grouped = timeline.some(bucket => bucket.first !== bucket.last);
  useEffect(() => {
    const chart = chartScroll.current;
    if (chart) chart.scrollLeft = chart.scrollWidth - chart.clientWidth;
  }, [showPrior, showChart]);
  return <DashboardPanel title="Sales trend" subtitle={grouped ? 'Confirmed sales by date range (IST)' : 'Confirmed sales by day (IST)'} className="dashboard-trend">
    <div className="dashboard-chart-tools">
      <div className="dashboard-legend"><span>Selected period</span>{showPrior && <span>Previous period</span>}</div>
      <span className="dashboard-neutral">Revenue</span>
    </div>
    {!showChart ? <Empty>No revenue recorded in the displayed periods.</Empty> : <>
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
                ? compactInr.format(value)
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
      {selectedBucket && <div className="dashboard-chart-detail" aria-live="polite">
          <SalesBucketDetails key={selectedBucket.first} name={selectedBucket.previous ? 'Previous period' : 'Selected period'}
              first={selectedBucket.first} last={selectedBucket.last} total={selectedBucket.total} daily={selectedBucket.daily}
              metric={metric} format={format} />
      </div>}
      {selectedBucket && (selectedBucket.previous || selectedBucket.last - selectedBucket.first + 1 < stats.length) &&
        <button className="plain dashboard-expand" type="button" onClick={() =>
          onDrill(dayDate(selectedBucket.first).toISOString().slice(0, 10), dayDate(selectedBucket.last).toISOString().slice(0, 10))}>Use these dates</button>}
    </>}
  </DashboardPanel>;
}

function PromoterSales({ stats, onPromoter, promoterId }) {
  const rows = [...stats.promoters].filter(row => row.revenue > 0).sort((a, b) =>
    a.revenue - b.revenue || a.name.localeCompare(b.name));
  if (!rows.length) return <Empty>No sales for this selection.</Empty>;
  const width = Math.max(480, rows.length * 145);
  const height = 250;
  const margin = { top: 32, right: 34, bottom: 54, left: 54 };
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const max = Math.max(1, ...rows.map(row => row.revenue)) * 1.18;
  const points = rows.map((row, index) => ({
    ...row,
    x: margin.left + (rows.length === 1 ? plotWidth / 2 : index * plotWidth / (rows.length - 1)),
    y: margin.top + plotHeight * (1 - row.revenue / max),
  }));
  const line = points.map(point => `${point.x},${point.y}`).join(' ');
  const area = `${margin.left},${margin.top + plotHeight} ${line} ${margin.left + plotWidth},${margin.top + plotHeight}`;
  const ticks = Array.from({ length: 5 }, (_, index) => max * (4 - index) / 4);

  return <div className="dashboard-promoter-revenue-scroll" role="region" aria-label="Promoter revenue line chart" tabIndex={0}>
    <svg className="dashboard-promoter-revenue" viewBox={`0 0 ${width} ${height}`} role="img"
      aria-label={'Revenue by promoter, from ' + money(rows[0].revenue) + ' to ' + money(rows.at(-1).revenue)}>
      {ticks.map((tick, index) => {
        const y = margin.top + index * plotHeight / 4;
        return <g key={index}>
          <line x1={margin.left} x2={width - margin.right} y1={y} y2={y} className="dashboard-promoter-gridline" />
          <text x={margin.left - 8} y={y + 4} textAnchor="end" className="dashboard-promoter-axis-label">{compactInr.format(tick)}</text>
        </g>;
      })}
      <polygon points={area} className="dashboard-promoter-area" />
      <polyline points={line} className="dashboard-promoter-line" />
      {points.map(point => <g key={point.id} className="dashboard-promoter-point"
        role={!promoterId && point.id !== UNASSIGNED ? 'button' : undefined}
        tabIndex={!promoterId && point.id !== UNASSIGNED ? 0 : undefined}
        aria-label={point.name + ', ' + money(point.revenue)}
        onClick={() => !promoterId && point.id !== UNASSIGNED && onPromoter(point.id)}
        onKeyDown={event => {
          if ((event.key === 'Enter' || event.key === ' ') && !promoterId && point.id !== UNASSIGNED) onPromoter(point.id);
        }}>
        <text x={point.x + (point === points[0] ? 10 : 0)} y={point.y - 14}
          textAnchor={point === points[0] ? 'start' : 'middle'} className="dashboard-promoter-value">{money(point.revenue)}</text>
        <circle cx={point.x} cy={point.y} r="5" className="dashboard-promoter-dot" />
        <text x={point.x} y={height - 27} textAnchor="middle" className="dashboard-promoter-name">{point.name}</text>
      </g>)}
    </svg>
  </div>;
}

function ProductSales({ stats, products, view, onView, colorFor, scope }) {
  const packs = stats.products.filter(row => row.children.length);
  const showParents = view === 'parent';
  const rows = showParents ? stats.products.filter(row => {
    const product = products.get(row.id);
    return product ? productRole(product) === 'PARENT' : row.children.length > 0;
  }) : stats.variants;
  const chartRows = rows.map(row => {
    const piecesPerPack = Number(products.get(row.id)?.totalQuantity);
    const capacity = showParents && Number.isInteger(piecesPerPack) && piecesPerPack > 0
      ? count(piecesPerPack) + ' pcs per packet'
      : null;
    return { ...row, value: row.units, detail: showParents ? capacity : null };
  });
  const orders = stats.current.orders;
  const title = showParents ? 'Parent product sales' : 'Child product sales';
  const empty = showParents ? 'No parent packs were sold on confirmed orders in this period.'
    : 'No child pieces were recorded on confirmed orders in this period.';
  return <DashboardPanel title={title}
    subtitle={showParents ? 'Share of parent packs sold on confirmed orders' : 'Share of pieces sold in confirmed packs'}
    headerControl={<select aria-label="Product sales view" value={view} onChange={event => onView(event.target.value)}>
      <option value="child">Child pieces sold</option>
      <option value="parent">Parent packs sold</option>
    </select>}>
    <ShareChart key={scope + '/' + view} rows={chartRows}
      label={title + ' pie chart'} totalLabel={showParents ? 'parent packs' : 'child pieces'} empty={empty}
      colorFor={showParents ? undefined : colorFor}
      renderDetail={row => <>
        <p>Appeared in {count(row.orders)} of {count(orders)} confirmed orders.</p>
        {!showParents && <ul className="dashboard-share-members">
          {packs.flatMap(parent => {
            const child = parent.children.find(item => item.id === row.id);
            return child ? [<li key={parent.id}>
              <span>{parent.name}</span>
              <strong>{count(child.units)} pieces</strong>
            </li>] : [];
          })}
        </ul>}
      </>} />
  </DashboardPanel>;
}


function ProductGroupedChart({ buckets, series }) {
  const [picked, setPicked] = useState(null);
  const value = (bucket, id) => bucket.values.get(id)?.units ?? 0;
  const peak = Math.max(1, ...buckets.flatMap(bucket => series.map(product => value(bucket, product.id))));
  const active = buckets.find(bucket => bucket.first === picked);
  const label = bucket => shortDate.formatRange(dayDate(bucket.first), dayDate(bucket.last));

  return <div className="dashboard-grouped-frame">
    <div className="dashboard-grouped-caption">Pieces sold · {series.length} {series.length === 1 ? 'variant' : 'variants'}</div>
    <div className="dashboard-heatmap-scroll" role="region" aria-label="Pieces sold by variant and date" tabIndex={0}>
      <table className="dashboard-sales-heatmap">
        <thead><tr><th scope="col">Variant</th>{buckets.map(bucket => <th scope="col" key={bucket.first}>
          <button type="button" aria-pressed={picked === bucket.first}
            onClick={() => setPicked(previous => previous === bucket.first ? null : bucket.first)}>{label(bucket)}</button>
        </th>)}</tr></thead>
        <tbody>{series.map(product => <tr key={product.id}>
          <th scope="row"><span><i style={{ background: product.color }} />{product.name}</span></th>
          {buckets.map(bucket => {
            const amount = value(bucket, product.id);
            const intensity = amount ? 12 + Math.round(amount / peak * 34) : 0;
            return <td key={bucket.first} data-selected={picked === bucket.first}
              style={amount ? { background: `color-mix(in srgb, var(--mint-bar) ${intensity}%, var(--surface))` } : undefined}
              aria-label={label(bucket) + ', ' + product.name + ', ' + count(amount) + ' pieces'}>
              {amount ? count(amount) : '—'}
            </td>;
          })}
        </tr>)}</tbody>
      </table>
    </div>
    {active && <div className="dashboard-product-chart-detail">
      <strong>{label(active)}</strong>
      <div>{series.map(product => <span key={product.id}><i style={{ background: product.color }} />{product.name}<b>{count(value(active, product.id))}</b></span>)}</div>
    </div>}
  </div>;
}

function ProductPerformance({ stats, catalog, sales, period, kiosk, promoterId, colorFor, scope }) {
  const [packId, setPackId] = useState('');
  const packs = productPerformancePacks(catalog, stats.products);
  const pack = packs.find(product => product.id === packId) ?? packs[0];
  const series = (pack?.children || []).map((child, index) =>
    ({ ...child, color: colorFor?.(child.id) || dashboardChartColor(index) }));
  const buckets = pack ? analyzeProductTrend(sales, { ...period, kiosk, promoterId, parentId: pack.id }) : [];
  return <DashboardPanel title="Product performance" subtitle="Child pieces sold by parent product"
    link="#products" linkLabel="Products" className="dashboard-paired-chart"
    headerControl={pack && <select aria-label="Parent product" value={pack.id} onChange={event => setPackId(event.target.value)}>
      {packs.map(product => <option key={product.id} value={product.id}>{product.name}</option>)}
    </select>}>
    {pack ? <ProductGroupedChart key={scope + '/' + pack.id} buckets={buckets} series={series} />
      : <Empty>No parent packs with child variants available.</Empty>}
  </DashboardPanel>;
}

function TopLocationSales({ kiosks, onSelect }) {
  const top = kiosks.filter(row => row.id !== UNASSIGNED && row.orders > 0).slice(0, 5);
  const max = Math.max(0, top[0]?.revenue ?? 0) || 1;
  return <DashboardPanel title="Top store sales" subtitle="Top 5 stores by confirmed revenue in the selected period"
    link="#sales" linkLabel="Sales">
    {top.length ? <ol className="dashboard-location-sales" aria-label="Stores ranked by confirmed revenue">
      {top.map(row => <li key={row.id}>
        <button type="button" className="dashboard-text-button" onClick={() => onSelect(row.id)}
          title={'Filter dashboard to ' + row.name}>{row.name}</button>
        <strong>{money(row.revenue)}</strong>
        <span className="dashboard-location-bar" aria-hidden="true">
          <span style={{ width: Math.max(0, row.revenue / max) * 100 + '%' }} />
        </span>
        <small>{count(row.orders)} {row.orders === 1 ? 'order' : 'orders'}</small>
      </li>)}
    </ol> : <Empty>No confirmed sales assigned to a store in this selection.</Empty>}
  </DashboardPanel>;
}

function LowStockChart({ products, kiosk, locations, locationIds, revision, loading }) {
  const [source, setSource] = useState('kiosk');
  const [location, setLocation] = useState('');
  const [productType, setProductType] = useState('');
  const [warningsOnly, setWarningsOnly] = useState(false);
  const [result, setResult] = useState(null);
  const [pagination, setPagination] = useState(null);
  const office = source === 'office';
  useEffect(() => {
    if (!office) return;
    const controller = new AbortController();
    request('/admin/inventory-dashboard/snapshot', 'GET', undefined, true, { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setResult({ revision, data }); })
      .catch(() => { if (!controller.signal.aborted) setResult({ revision, error: true }); });
    return () => controller.abort();
  }, [office, revision]);
  const current = office && result?.revision === revision ? result : null;
  const stockProducts = office ? current?.data?.products : products;
  const officeStocks = current?.data?.office.stocks;
  const locationOptions = locations.filter(([id]) => !locationIds || locationIds.has(id));
  const selectedLocation = kiosk || (locationOptions.some(([id]) => id === location) ? location : '');
  const rows = useMemo(() => stockProducts
    ? inventoryProductStock(stockProducts.filter(product => !productType || productRole(product) === productType),
      { kiosk: selectedLocation, locationIds, officeStocks })
      .flatMap(product => product.balances.map(balance => ({
        ...balance, detail: balance.kiosk || balance.detail, value: Number(balance.stock),
      })))
    : null, [stockProducts, selectedLocation, locationIds, officeStocks, productType]);
  const subtitle = office ? 'Current back-office inventory' : 'Current store inventory';
  const ranked = (rows ?? []).filter(row => !warningsOnly || row.low)
    .sort((a, b) => a.value - b.value || a.name.localeCompare(b.name) || a.detail.localeCompare(b.detail));
  const pageSize = 4;
  const listKey = JSON.stringify([source, warningsOnly, selectedLocation, productType, locationIds && [...locationIds]]);
  const lastPage = Math.max(0, Math.ceil(ranked.length / pageSize) - 1);
  const page = pagination?.key === listKey ? Math.min(pagination.page, lastPage) : 0;
  const visible = ranked.slice(page * pageSize, (page + 1) * pageSize);
  const stockPeak = Math.max(1, ...visible.map(row => row.value));
  return <DashboardPanel title="Low stock by product" subtitle={subtitle} link={office ? '#inventory-back-office' : '#inventory-kiosk'} linkLabel="Inventory">
    <div className="dashboard-filter-fields dashboard-chart-tools dashboard-inventory-toolbar dashboard-low-stock-filters">
      <label>Stock source<select value={source} onChange={event => setSource(event.target.value)}>
        <option value="kiosk">Store</option><option value="office">Back office</option>
      </select></label>
      <label>Store name<select value={selectedLocation} disabled={Boolean(kiosk)} onChange={event => setLocation(event.target.value)}>
        {!kiosk && <option value="">All stores</option>}
        {kiosk && !locationOptions.some(([id]) => id === kiosk) && <option value={kiosk}>{locations.find(([id]) => id === kiosk)?.[1] || kiosk}</option>}
        {locationOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select></label>
      <label>Product type<select value={productType} onChange={event => setProductType(event.target.value)}>
        <option value="">All products</option>
        <option value="CHILD">Child products</option>
        <option value="PARENT">Parent products</option>
      </select></label>
      <label className="dashboard-stock-warning-toggle">
        <input type="checkbox" checked={warningsOnly} onChange={event => setWarningsOnly(event.target.checked)} />
        Below minimum only
      </label>
    </div>
    {current?.error ? <Empty>Stock data is unavailable. Use Refresh to retry.</Empty>
      : rows ? <>
        {visible.length > 0 && <div className="dashboard-low-stock-bars" role="list" aria-label="Remaining stock by product and store">
          {visible.map((row, index) => <div className="dashboard-low-stock-row" role="listitem" key={row.id}>
            <div className="dashboard-low-stock-label">
              <strong>{row.name}</strong><small>{row.kiosk}</small>
            </div>
            <div className="dashboard-low-stock-track" aria-hidden="true">
              <span style={{ width: row.value / stockPeak * 100 + '%', background: dashboardChartColor(index) }} />
            </div>
            <strong className="dashboard-low-stock-value" aria-label={count(row.value) + ' units remaining'}>{count(row.value)}</strong>
          </div>)}
        </div>}
        {ranked.length > 0 && <div className="dashboard-stock-pagination">
          <p className="dashboard-inventory-caption" aria-live="polite">
            {count(page * pageSize + 1)}–{count(page * pageSize + visible.length)} of {count(ranked.length)} balances · Lowest first
          </p>
          {page > 0 && <button type="button" className="plain" onClick={() => setPagination({ key: listKey, page: page - 1 })}>Previous</button>}
          {page < lastPage && <button type="button" className="plain" onClick={() => setPagination({ key: listKey, page: page + 1 })}>See more</button>}
        </div>}
        {!rows.length ? <Empty>No inventory balances recorded in this selection.</Empty>
          : !ranked.length && <Empty>No stock warnings in this selection.</Empty>}
      </>
      : <Empty>{loading || (office && !current) ? 'Loading stock…' : 'Stock data is unavailable.'}</Empty>}
  </DashboardPanel>;
}

function UnitsSold({ stats }) {
  const buckets = stats.buckets.map(bucket => ({ ...bucket, units: bucket.total.units }));
  return <>
    <div className="dashboard-chart-tools dashboard-inventory-toolbar">
      <span className="dashboard-stock-balance dashboard-units-total"><strong>{count(stats.current.units)} units sold</strong></span>
    </div>
    <div className="dashboard-inventory-plot">
      <Timeline kind="units" metric="units" buckets={buckets} label="Units sold bar chart" format={count} />
    </div>
    <div className="dashboard-stock-legend"><span>Units sold</span></div>
  </>;
}

const preferencesKey = 'kiosk-dashboard-preferences-v1';
const defaultPreferences = {
  grouping: 'auto',
};

function readPreferences() {
  try {
    const saved = JSON.parse(localStorage.getItem(preferencesKey));
    if (!saved) return defaultPreferences;
    return {
      grouping: ['auto', '1', '7', '30'].includes(saved.grouping) ? saved.grouping : defaultPreferences.grouping,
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
  const [productSalesView, setProductSalesView] = useState('child');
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
  const oneDay = period.preset === 1 || period.singleDay === true;
  const salesGrouping = grouping;
  const today = todayKey();
  const recentDays = Array.from({ length: 14 }, (_, index) => offsetDate(today, -index));
  if (oneDay && period.from && !recentDays.includes(period.from)) recentDays.push(period.from);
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
      if (!options.has(sale.locationId)) options.set(sale.locationId, sale.locationId === UNASSIGNED ? 'Unassigned store' : sale.locationId);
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
  const promoterColors = useMemo(() => new Map(promoterOptions.map(([id], index) => [id, dashboardChartColor(index)])), [promoterOptions]);
  const variantColors = useMemo(() => {
    const options = new Map((data.products || []).filter(product => product.role === 'CHILD').map(product => [product.id, product.name]));
    for (const variant of stats?.variants || []) if (!options.has(variant.id)) options.set(variant.id, variant.name);
    return new Map([...options].sort((a, b) => a[1].localeCompare(b[1]) || a[0].localeCompare(b[0])).map(([id], index) => [id, dashboardChartColor(index)]));
  }, [data.products, stats?.variants]);
  const presence = useMemo(() => attendance?.rows && analyzePresence(attendance.rows, {
    ...scopedPeriod, grouping: salesGrouping, kiosk, promoterId,
  }), [attendance, scopedPeriod, salesGrouping, kiosk, promoterId]);
  const locationScope = useMemo(() => valid && data.locations ? dashboardLocationScope(
    data.locations, prepared || [], attendance?.rows || [],
    { ...period, kiosk, promoterId, assignedLocationId: promoterNames.get(promoterId)?.locationId },
  ) : null, [valid, data.locations, prepared, attendance, period, kiosk, promoterId, promoterNames]);
  const scope = [period.from, period.to, kiosk, promoterId, grouping].join('/');
  const periodLabel = valid ? range(period.from, period.to) + ' · IST' : '';
  const selectRange = (from, to) => setPeriod({ from, to, preset: null });
  const selectDay = day => setPeriod({ from: day, to: day, preset: day === today ? 1 : null, singleDay: true });
  const setOption = (key, value) => setPreferences(current => ({ ...current, [key]: value }));
  const salesEmpty = !valid ? 'Select a valid reporting period.' : loading ? 'Loading sales…' : 'Sales data is unavailable.';
  const locationsStatus = locationScope ? (promoterId ? 'Stores for selected promoter' : 'Registered stores in selection') : loading ? 'Loading stores…' : 'Store data is unavailable.';
  const attendanceEmpty = !valid ? 'Select a valid reporting period.' : attendance?.error
    ? 'Attendance is unavailable. Use Refresh to try again.' : 'Loading attendance…';
  const salesWidget = (title, content) => stats ? content : <DashboardPanel title={title}><Empty>{salesEmpty}</Empty></DashboardPanel>;
  const panels = {
    sales: salesWidget('Sales trend', <SalesTrend key={[period.from, period.to, kiosk, promoterId, salesGrouping].join('/')} stats={stats} showZeroDays={lastSevenDays || oneDay}
      onDrill={selectRange} />),
    presence: <DashboardPanel title="Promoter sales" subtitle={periodLabel} link="#sales" linkLabel="Sales">
      {stats ? <PromoterSales key={scope} stats={stats} onPromoter={setPromoterId} promoterId={promoterId} />
        : <Empty>{salesEmpty}</Empty>}
    </DashboardPanel>,
    childSales: salesWidget(productSalesView === 'parent' ? 'Parent product sales' : 'Child product sales',
      <ProductSales stats={stats} products={productNames} view={productSalesView} onView={setProductSalesView}
        colorFor={id => variantColors.get(id)} scope={scope} />),
    highlights: salesWidget('Top store sales', <TopLocationSales kiosks={stats?.kiosks} onSelect={setKiosk} />),
    kioskPresence: <KioskPresenceCharts key={scope} presence={presence} unavailable={attendanceEmpty} colorFor={id => promoterColors.get(id)} />,
    products: salesWidget('Product performance', <ProductPerformance scope={scope} stats={stats} catalog={data.products || []}
      sales={prepared} period={scopedPeriod} kiosk={kiosk} promoterId={promoterId} colorFor={id => variantColors.get(id)} />),
    units: <DashboardPanel title="Units sold" subtitle={periodLabel} link="#sales" linkLabel="Sales">
      {stats ? <UnitsSold key={scope} stats={stats} /> : <Empty>{salesEmpty}</Empty>}
    </DashboardPanel>,
    lowStock: <LowStockChart products={data.products} kiosk={kiosk} locations={kioskOptions} locationIds={locationScope}
      revision={refresh} loading={loading} />,
  };

  return <div className="analysis-dashboard" aria-busy={loading}>
    <div className="pagehead dashboard-pagehead">
      <div><h1>Dashboard</h1><p>Sales, promoter activity and store inventory</p></div>
      <div className="dashboard-refresh">
        {data.updated && <small>{data.failed.length ? 'Refresh attempted' : 'Data refreshed'} {refreshDate.format(data.updated)} IST</small>}
        <button type="button" className="plain" onClick={load} disabled={loading}>
          <RefreshCw className={loading ? 'spin' : undefined} aria-hidden="true" />{loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>
    </div>
    <section className="panel dashboard-filters" aria-label="Dashboard filters">
      <div className="dashboard-filter-fields">
        <label>Reporting day<select value={oneDay ? period.from : ''} onChange={event => selectDay(event.target.value)}>
          <option value="" disabled>Select a day</option>
          {recentDays.map(day => <option key={day} value={day}>{day === today ? 'Today · ' + date(day) : date(day)}</option>)}
        </select></label>
      </div>
      <div className="dashboard-filter-fields">
        <label>Reporting range<select value={oneDay ? '' : period.preset ?? ''} onChange={event => setPeriod(presetRange(Number(event.target.value)))}>
          <option value="" disabled>Select a range</option>
          {[7, 30, 90].map(days => <option key={days} value={days}>Last {days} days</option>)}
        </select></label>
      </div>
      <div className="dashboard-filter-fields">
        <label>From<input type="date" value={period.from} max={today}
          onChange={event => oneDay ? selectDay(event.target.value) : selectRange(event.target.value, period.to)} /></label>
        {!oneDay && <label>To<input type="date" value={period.to} max={today} onChange={event => selectRange(period.from, event.target.value)} /></label>}
        <label><span><MapPin size={13} aria-hidden="true" /> Store name</span><select aria-label="Store name" value={kiosk} onChange={event => setKiosk(event.target.value)}>
          <option value="">All stores</option>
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
        <strong>{format(key === 'locations' ? locationScope?.size : stats?.current[key])}</strong>
        {key === 'locations' ? <small>{locationsStatus}</small>
          : stats ? <small><Change value={stats.current[key]} prior={stats.prior.orders ? stats.prior[key] : null} /><span>vs {format(stats.prior[key])}</span></small>
          : <small>{salesEmpty}</small>}
      </section>)}
    </div>
    <div className="dashboard-grid dashboard-widgets">
      {Object.entries(panels).map(([id, panel]) => <div key={id} className={'dashboard-widget dashboard-widget-' + id}>{panel}</div>)}
    </div>
    {stats && (stats.undated > 0 || stats.missingItems > 0) && <p className="dashboard-data-note" role="status">
      {stats.undated > 0 && <span>{count(stats.undated)} orders in this store and promoter scope have no valid sale date.</span>}
      {stats.missingItems > 0 && <span>{count(stats.missingItems)} confirmed orders in the reporting period have no product lines.</span>}
    </p>}
  </div>;
}
