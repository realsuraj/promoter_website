import React, { useEffect, useState } from 'react';
import { request } from '../core/api.js';
import { todayKey } from './dashboardAnalysis.js';

const number = new Intl.NumberFormat('en-IN').format;
const timestamp = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
const signed = value => `${value > 0 ? '+' : ''}${number(value)}`;

export default function DailyStockReconciliation({ locations, revision, managerView = false }) {
  const today = todayKey();
  const [date, setDate] = useState(today);
  const [location, setLocation] = useState('');
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [varianceOnly, setVarianceOnly] = useState(false);
  const locationId = locations.some(row => row.id === location) ? location : locations[0]?.id;
  const valid = date && date <= today && locationId;
  const path = valid && (managerView ? '/admin/inventory-dashboard/reconciliation?' : '/admin/inventory-management/reconciliation?') + new URLSearchParams({ date, locationId });
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    setReport(null); setError('');
    request(path, 'GET', undefined, true, { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setReport({ path, revision, data }); })
      .catch(failure => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [path, revision]);
  const data = report && path && report.path === path && report.revision === revision ? report.data : null;
  const rows = (data?.rows || []).filter(row => `${row.name} ${row.sku}`.toLowerCase().includes(search.trim().toLowerCase()) &&
    (!varianceOnly || !!row.unexplainedDifference || !!row.latestTally?.variance || !!row.tallyAdjustment));
  return <section className="panel dashboard-panel inventory-review-section">
    <header className="dashboard-panel-heading"><div><h2>Daily stock reconciliation</h2><p>Opening + inward − sales + reversals + adjustments = expected closing. Compare with the physical count and recorded kiosk balance.</p></div></header>
    <div className="dashboard-filter-fields inventory-review-tools">
      <label>Date (IST)<input type="date" value={date} max={today} onChange={event => setDate(event.target.value)} /></label>
      <label>Kiosk<select value={locationId || ''} onChange={event => setLocation(event.target.value)}><option value="" disabled>Select kiosk</option>{locations.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
      <label>Product or SKU<input value={search} placeholder="Search products" onChange={event => setSearch(event.target.value)} /></label>
      <label className="inventory-review-checkbox"><input type="checkbox" checked={varianceOnly} onChange={event => setVarianceOnly(event.target.checked)} />Variance only</label>
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    {!valid ? <p className="dashboard-empty">Select a kiosk and valid date.</p> : !data ? <p className="dashboard-empty">{error ? 'Reconciliation unavailable.' : 'Loading reconciliation…'}</p> : !data.available ?
      <p className="dashboard-empty">Detailed movement tracking started {timestamp.format(new Date(data.trackingStartedAt))}. Earlier stock balance history is available in the stock trend below.</p> : <>
        {data.partial && <p className="dashboard-neutral">Tracking started at {timestamp.format(new Date(data.trackingStartedAt))}. Opening is the balance at that time, and movements are recorded from then onward.</p>}
        {date === today && <p className="dashboard-neutral">Today’s closing balance is the current stock so far.</p>}
        <div className="inventory-review-table inventory-reconciliation-table" role="region" aria-label="Daily stock reconciliation" tabIndex={0}>
          <table><thead><tr><th>Product / SKU</th><th>{data.partial ? 'Opening at tracking start' : 'Opening stock'}</th><th>Stock inward</th><th>Sales outward</th><th>Sale reversals</th><th>Other adjustments</th><th>Expected closing</th><th>Count corrections</th><th>System closing</th><th>Latest physical count</th><th>Count variance</th><th>Unexplained difference</th></tr></thead><tbody>
            {rows.map(row => <tr key={row.productId}>
              <td><strong>{row.name}</strong><small>{row.sku}</small></td><td>{number(row.opening)}</td><td>{number(row.inward)}</td><td>{number(row.salesOutward)}</td><td>{number(row.reversals)}</td><td>{signed(row.adjustments)}</td><td><strong>{number(row.expectedClosing)}</strong></td><td className={row.tallyAdjustment ? 'inventory-review-low' : ''}>{signed(row.tallyAdjustment)}</td><td><strong>{number(row.systemClosing)}</strong></td>
              <td>{row.latestTally ? <><strong>{number(row.latestTally.physical)}</strong><small>Expected at count {number(row.latestTally.expected)}</small><small>{row.latestTally.actor} · {timestamp.format(new Date(row.latestTally.at))}</small></> : 'Not counted'}</td>
              <td className={row.latestTally?.variance ? 'inventory-review-low' : ''}>{row.latestTally ? signed(row.latestTally.variance) : '—'}</td><td className={row.unexplainedDifference ? 'inventory-review-low' : ''}>{signed(row.unexplainedDifference)}</td>
            </tr>)}
            {!rows.length && <tr><td className="empty" colSpan={12}>No products match the filters.</td></tr>}
          </tbody></table>
        </div>
        <p className="dashboard-neutral">Inward records transfers from back-office stock. Sales outward is posted when stock is deducted, including offline sales when imported. Count variance compares physical quantity with the system balance at the time of the count.</p>
      </>}
  </section>;
}
