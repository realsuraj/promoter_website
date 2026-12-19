import React, { useEffect, useState } from 'react';
import { request } from '../core/api.js';
import { todayKey } from './dashboardAnalysis.js';
import { stockPeriod } from './stockPeriod.js';

const number = new Intl.NumberFormat('en-IN').format;
const timestamp = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
const signed = value => `${value > 0 ? '+' : ''}${number(value)}`;

export default function DailyStockReconciliation({ locations, revision, managerView = false, period, setPeriod }) {
  const today = todayKey();
  const [mode, setMode] = useState('Daily');
  const [anchor, setAnchor] = useState(period.to);
  function selectPeriod(nextMode, date) {
    setMode(nextMode);
    setAnchor(date);
    setPeriod(stockPeriod(nextMode, date, today));
  }
  const [location, setLocation] = useState('');
  const [report, setReport] = useState(null);
  const [search, setSearch] = useState('');
  const [varianceOnly, setVarianceOnly] = useState(false);
  const locationId = locations.some(row => row.id === location) ? location : locations[0]?.id;
  const { from, to } = period;
  const valid = from && to && from <= to && to <= today && locationId;
  const path = valid && (managerView ? '/admin/inventory-dashboard/reconciliation?' : '/admin/inventory-management/reconciliation?') + new URLSearchParams({ from, to, locationId });
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    request(path, 'GET', undefined, true, { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setReport({ path, revision, data }); })
      .catch(failure => { if (!controller.signal.aborted) setReport({ path, revision, error: failure.message }); });
    return () => controller.abort();
  }, [path, revision]);
  const current = report && path && report.path === path && report.revision === revision ? report : null;
  const data = current?.data;
  const error = current?.error;
  const matches = row => `${row.name} ${row.sku}`.toLowerCase().includes(search.trim().toLowerCase());
  const earlier = (data?.earlierSales || []).filter(matches);
  const rows = (data?.rows || []).filter(row => matches(row) &&
    (!varianceOnly || !!row.unexplainedDifference || !!row.countVariances || !!row.latestTally?.variance || !!row.tallyAdjustment));
  return <section className="panel dashboard-panel inventory-review-section">
    <header className="dashboard-panel-heading"><div><h2>Stock reconciliation</h2><p>Opening stock is the previous day’s closing balance. Stock in adds units, sales take units out, and corrections update the balance.</p></div></header>
    <div className="dashboard-filter-fields inventory-review-tools">
      <div className="dashboard-presets" role="group" aria-label="Reconciliation period">
        {['Daily', 'Weekly', 'Monthly'].map(label => <button key={label} type="button"
          aria-pressed={mode === label}
          onClick={() => selectPeriod(label, anchor || today)}>{label}</button>)}
      </div>
      {mode === 'Monthly'
        ? <label>Month (IST)<input type="month" value={anchor.slice(0, 7)} max={today.slice(0, 7)}
            onChange={event => selectPeriod(mode, event.target.value ? event.target.value + '-01' : '')} /></label>
        : <label>{mode === 'Weekly' ? 'Any day in week (Mon–Sun)' : 'Date (IST)'}<input type="date" value={anchor} max={today}
            onChange={event => selectPeriod(mode, event.target.value)} /></label>}
      <label>Kiosk<select value={locationId || ''} onChange={event => setLocation(event.target.value)}><option value="" disabled>Select kiosk</option>{locations.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
      <label>Product or SKU<input value={search} placeholder="Search products" onChange={event => setSearch(event.target.value)} /></label>
      <label className="inventory-review-checkbox"><input type="checkbox" checked={varianceOnly} onChange={event => setVarianceOnly(event.target.checked)} />Variance only</label>
    </div>
    {valid && <p className="dashboard-neutral" aria-live="polite">{from === to ? from : from + ' to ' + to} (IST)
      {to === today && ' · Through now'}{data?.available && ' · ' + number(rows.length) + ' products'}</p>}
    {error && <p className="error" role="alert">{error}</p>}
    {data && (!data.available || data.partial) && !varianceOnly && <>
      <h3>Confirmed sales before stock tracking</h3>
      <p className="dashboard-neutral">Only sales dated within this selection before {timestamp.format(new Date(data.trackingStartedAt))} IST are shown here. They are excluded from the calculation below to avoid deducting stock twice.</p>
      {earlier.length ? <div className="inventory-review-table inventory-reconciliation-table">
        <table aria-label="Sales before stock tracking"><thead><tr><th>Product / SKU</th><th>Units sold</th><th>Pieces in packs</th></tr></thead>
          <tbody>{earlier.map(row => <tr key={row.productId}><td><strong>{row.name}</strong><small>{row.sku}</small></td>
            <td>{number(row.units)}</td><td>{number(row.pieces)}</td></tr>)}</tbody>
          <tfoot><tr><th>Total</th><td>{number(earlier.reduce((n, r) => n + r.units, 0))}</td><td>{number(earlier.reduce((n, r) => n + r.pieces, 0))}</td></tr></tfoot>
        </table></div> : <p className="dashboard-empty">No matching confirmed sales before tracking in this selection.</p>}
    </>}
    {!valid ? <p className="dashboard-empty">Select a kiosk and valid date range.</p> : !data ? <p className="dashboard-empty">{error ? 'Reconciliation unavailable.' : 'Loading reconciliation…'}</p> : !data.available ?
      <p className="dashboard-empty">Detailed tracking began {timestamp.format(new Date(data.trackingStartedAt))}. Opening stock and movements cannot be reconciled for this period. Check the stock trend for any recorded balances.</p> : <>
        {data.partial && <p className="dashboard-neutral">Tracking started at {timestamp.format(new Date(data.trackingStartedAt))}. Opening is the balance at that time, and movements are recorded from then onward.</p>}
        <div className="inventory-review-table inventory-reconciliation-table" role="region" aria-label="Stock reconciliation for selected range" tabIndex={0}>
          <table><thead><tr><th>Product / SKU</th><th>{data.partial ? 'Opening at tracking start' : 'Opening stock'}</th><th>Stock in</th><th>Stock out (sales)</th><th>Sale reversals</th><th>Other adjustments</th><th>Expected closing</th><th>Count corrections</th><th>Closing stock</th><th>Latest physical count</th><th>Latest count variance</th><th>Unexplained difference</th></tr></thead><tbody>
            {rows.map(row => row.recorded === false ? <tr key={row.productId}>
              <td><strong>{row.name}</strong><small>{row.sku}</small></td><td colSpan={11}>No stock entered by the end of this period</td>
            </tr> : <tr key={row.productId}>
              <td><strong>{row.name}</strong><small>{row.sku}</small></td><td>{number(row.opening)}</td><td>{number(row.inward)}</td><td>{number(row.salesOutward)}</td><td>{number(row.reversals)}</td><td>{signed(row.adjustments)}</td><td><strong>{number(row.expectedClosing)}</strong></td><td className={row.tallyAdjustment ? 'inventory-review-low' : ''}>{signed(row.tallyAdjustment)}</td><td><strong>{number(row.systemClosing)}</strong></td>
              <td>{row.latestTally ? <><strong>{number(row.latestTally.physical)}</strong><small>Expected at count {number(row.latestTally.expected)}</small><small>{row.latestTally.actor} · {timestamp.format(new Date(row.latestTally.at))}</small><small>{number(row.countEvents ?? 1)} counts · {number(row.countVariances ?? (row.latestTally.variance ? 1 : 0))} with variance</small></> : 'Not counted'}</td>
              <td className={row.latestTally?.variance ? 'inventory-review-low' : ''}>{row.latestTally ? signed(row.latestTally.variance) : '—'}</td><td className={row.unexplainedDifference ? 'inventory-review-low' : ''}>{signed(row.unexplainedDifference)}</td>
            </tr>)}
            {!rows.length && <tr><td className="empty" colSpan={12}>No products match the filters.</td></tr>}
          </tbody></table>
        </div>
        <p className="dashboard-neutral">Stock in includes transfers to this kiosk and increases entered manually. Offline sales reduce stock when imported. A physical count corrects only the difference from the recorded balance.</p>
      </>}
  </section>;
}
