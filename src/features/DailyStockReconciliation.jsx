import React, { useEffect, useState } from 'react';
import { request } from '../core/api.js';
import { offsetDate, todayKey } from './dashboardAnalysis.js';

const number = new Intl.NumberFormat('en-IN').format;
const timestamp = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
const signed = value => `${value > 0 ? '+' : ''}${number(value)}`;

export default function DailyStockReconciliation({ locations, revision, managerView = false }) {
  const today = todayKey();
  const [period, setPeriod] = useState({ from: today, to: today });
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
  const rows = (data?.rows || []).filter(row => `${row.name} ${row.sku}`.toLowerCase().includes(search.trim().toLowerCase()) &&
    (!varianceOnly || !!row.unexplainedDifference || !!row.countVariances || !!row.latestTally?.variance || !!row.tallyAdjustment));
  return <section className="panel dashboard-panel inventory-review-section">
    <header className="dashboard-panel-heading"><div><h2>Stock reconciliation</h2><p>Opening + inward − sales + reversals + adjustments = expected closing. Compare with the physical count and recorded kiosk balance.</p></div></header>
    <div className="dashboard-filter-fields inventory-review-tools">
      <div className="dashboard-presets" role="group" aria-label="Reconciliation period">
        {[[1, 'Today'], [7, 'Last 7 days'], [30, 'Last 30 days']].map(([days, label]) => <button key={days} type="button"
          aria-pressed={from === offsetDate(today, 1 - days) && to === today}
          onClick={() => setPeriod({ from: offsetDate(today, 1 - days), to: today })}>{label}</button>)}
      </div>
      <label>From (IST)<input type="date" value={from} max={today} onChange={event => setPeriod(current => ({ ...current, from: event.target.value }))} /></label>
      <label>To (IST)<input type="date" value={to} max={today} onChange={event => setPeriod(current => ({ ...current, to: event.target.value }))} /></label>
      <label>Kiosk<select value={locationId || ''} onChange={event => setLocation(event.target.value)}><option value="" disabled>Select kiosk</option>{locations.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
      <label>Product or SKU<input value={search} placeholder="Search products" onChange={event => setSearch(event.target.value)} /></label>
      <label className="inventory-review-checkbox"><input type="checkbox" checked={varianceOnly} onChange={event => setVarianceOnly(event.target.checked)} />Variance only</label>
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    {!valid ? <p className="dashboard-empty">Select a kiosk and valid date range.</p> : !data ? <p className="dashboard-empty">{error ? 'Reconciliation unavailable.' : 'Loading reconciliation…'}</p> : !data.available ?
      <p className="dashboard-empty">Detailed movement tracking started {timestamp.format(new Date(data.trackingStartedAt))}. Earlier stock balance history is available in the stock trend below.</p> : <>
        {data.partial && <p className="dashboard-neutral">Tracking started at {timestamp.format(new Date(data.trackingStartedAt))}. Opening is the balance at that time, and movements are recorded from then onward.</p>}
        <p className="dashboard-neutral">{from} to {to} (IST) · {number(rows.length)} products. Movement quantities are totals for the selected range.</p>
        {to === today && <p className="dashboard-neutral">Today’s closing balance is the current stock so far.</p>}
        <div className="inventory-review-table inventory-reconciliation-table" role="region" aria-label="Stock reconciliation for selected range" tabIndex={0}>
          <table><thead><tr><th>Product / SKU</th><th>{data.partial ? 'Opening at tracking start' : 'Opening stock'}</th><th>Stock inward</th><th>Sales outward</th><th>Sale reversals</th><th>Other adjustments</th><th>Expected closing</th><th>Count corrections</th><th>System closing</th><th>Latest physical count</th><th>Latest count variance</th><th>Unexplained difference</th></tr></thead><tbody>
            {rows.map(row => <tr key={row.productId}>
              <td><strong>{row.name}</strong><small>{row.sku}</small></td><td>{number(row.opening)}</td><td>{number(row.inward)}</td><td>{number(row.salesOutward)}</td><td>{number(row.reversals)}</td><td>{signed(row.adjustments)}</td><td><strong>{number(row.expectedClosing)}</strong></td><td className={row.tallyAdjustment ? 'inventory-review-low' : ''}>{signed(row.tallyAdjustment)}</td><td><strong>{number(row.systemClosing)}</strong></td>
              <td>{row.latestTally ? <><strong>{number(row.latestTally.physical)}</strong><small>Expected at count {number(row.latestTally.expected)}</small><small>{row.latestTally.actor} · {timestamp.format(new Date(row.latestTally.at))}</small><small>{number(row.countEvents ?? 1)} counts · {number(row.countVariances ?? (row.latestTally.variance ? 1 : 0))} with variance</small></> : 'Not counted'}</td>
              <td className={row.latestTally?.variance ? 'inventory-review-low' : ''}>{row.latestTally ? signed(row.latestTally.variance) : '—'}</td><td className={row.unexplainedDifference ? 'inventory-review-low' : ''}>{signed(row.unexplainedDifference)}</td>
            </tr>)}
            {!rows.length && <tr><td className="empty" colSpan={12}>No products match the filters.</td></tr>}
          </tbody></table>
        </div>
        <p className="dashboard-neutral">Inward records transfers from back-office stock. Sales outward is posted when stock is deducted, including offline sales when imported. Count variance compares physical quantity with the system balance at the time of the count.</p>
      </>}
  </section>;
}
