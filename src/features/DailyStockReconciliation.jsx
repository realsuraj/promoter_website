import React, { useEffect, useState } from 'react';
import { Pencil } from 'lucide-react';
import { recordProductPhysicalCount, request } from '../core/api.js';
import RowActions from '../shared/RowActions.jsx';
import { todayKey } from './dashboardAnalysis.js';
import { stockPeriod } from './stockPeriod.js';
import { ProductImage } from './ProductTableCells.jsx';
import { KioskStockDialog } from './InventoryPage.jsx';
import { isProductAvailableAt } from './productPricing.js';

const number = new Intl.NumberFormat('en-IN').format;
const timestamp = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
const signed = value => `${value > 0 ? '+' : ''}${number(value)}`;

export default function DailyStockReconciliation({ locations, products = [], revision, managerView = false, onCorrected }) {
  const today = todayKey();
  const [period, setPeriod] = useState({ from: today, to: today });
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
  const [correction, setCorrection] = useState(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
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
  const productsById = new Map(products.map(product => [product.id, product]));

  function productCell(row) {
    return <div className="catalog-identity"><ProductImage product={productsById.get(row.productId) || row} />
      <div><strong>{row.name}</strong><small>{row.sku}</small></div></div>;
  }

  function actions(row) {
    const product = productsById.get(row.productId);
    const site = product?.locationStocks?.find(stock => stock.locationId === locationId);
    return <RowActions label={`More actions for ${row.name}`} items={[
      { label: 'Add correction', icon: Pencil, disabled: saving || !product || !isProductAvailableAt(product, locationId), onSelect: () => {
        setMessage('');
        setCorrection({ product, location: locations.find(store => store.id === locationId), stock: site?.stock ?? 0, missing: !site || site.recorded === false });
      } },
    ]} />;
  }

  async function saveCorrection(quantity, submissionId) {
    setSaving(true);
    try {
      await recordProductPhysicalCount(correction.product, {
        locationId: correction.location.id, expectedStock: correction.stock, quantity, submissionId,
      });
      setMessage(`Correction saved for ${correction.product.name} at ${correction.location.name}.`);
      setCorrection(null);
      onCorrected?.();
    } finally {
      setSaving(false);
    }
  }
  return <>
    <div className="dashboard-filter-fields inventory-review-tools">
      <label>Period<select value={mode} onChange={event => selectPeriod(event.target.value, anchor || today)}>
        {['Daily', 'Weekly', 'Monthly'].map(label => <option key={label} value={label}>{label}</option>)}
      </select></label>
      {mode === 'Monthly'
        ? <label>Month (IST)<input type="month" value={anchor.slice(0, 7)} max={today.slice(0, 7)}
            onChange={event => selectPeriod(mode, event.target.value ? event.target.value + '-01' : '')} /></label>
        : <label>{mode === 'Weekly' ? 'Any day in week (Mon–Sun)' : 'Date (IST)'}<input type="date" value={anchor} max={today}
            onChange={event => selectPeriod(mode, event.target.value)} /></label>}
      <label>Store name<select value={locationId || ''} onChange={event => setLocation(event.target.value)}><option value="" disabled>Select store</option>{locations.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
      <label>Product or SKU<input value={search} placeholder="Search products" onChange={event => setSearch(event.target.value)} /></label>
      <label className="inventory-review-checkbox"><input type="checkbox" checked={varianceOnly} onChange={event => setVarianceOnly(event.target.checked)} />Variance only</label>
    </div>
    {message && <p className="inventory-success" role="status">{message}</p>}
    {valid && <p className="dashboard-neutral" aria-live="polite">{from === to ? from : from + ' to ' + to} (IST)
      {to === today && ' · Through now'}{data?.available && ' · ' + number(rows.length) + ' products'}</p>}
    {error && <p className="error" role="alert">{error}</p>}
    {data && (!data.available || data.partial) && !varianceOnly && <>
      <h3>Confirmed sales before stock tracking</h3>
      <p className="dashboard-neutral">Only sales dated within this selection before {timestamp.format(new Date(data.trackingStartedAt))} IST are shown here. They are excluded from the calculation below to avoid deducting stock twice.</p>
      {earlier.length ? <div className="inventory-review-table inventory-reconciliation-table">
        <table aria-label="Sales before stock tracking"><thead><tr><th>Product / SKU</th><th>Units sold</th><th>Pieces in packs</th></tr></thead>
          <tbody>{earlier.map(row => <tr key={row.productId}><td>{productCell(row)}</td>
            <td>{number(row.units)}</td><td>{number(row.pieces)}</td></tr>)}</tbody>
          <tfoot><tr><th>Total</th><td>{number(earlier.reduce((n, r) => n + r.units, 0))}</td><td>{number(earlier.reduce((n, r) => n + r.pieces, 0))}</td></tr></tfoot>
        </table></div> : <p className="dashboard-empty">No matching confirmed sales before tracking in this selection.</p>}
    </>}
    {!valid ? <p className="dashboard-empty">Select a store and valid date range.</p> : !data ? <p className="dashboard-empty">{error ? 'Reconciliation unavailable.' : 'Loading reconciliation…'}</p> : !data.available ?
      <p className="dashboard-empty">Detailed tracking began {timestamp.format(new Date(data.trackingStartedAt))}. Opening stock and movements are unavailable for this period.</p> : <>
        {data.partial && <p className="dashboard-neutral">Tracking started at {timestamp.format(new Date(data.trackingStartedAt))}. Opening is the balance at that time, and movements are recorded from then onward.</p>}
        <div className="inventory-review-table inventory-reconciliation-table" role="region" aria-label="Stock reconciliation for selected range" tabIndex={0}>
          <table><thead><tr><th>Product / SKU</th><th>{data.partial ? 'Opening at tracking start' : 'Opening stock'}</th><th>Stock in</th><th>Stock out (sales)</th><th>Closing stock</th><th>Net change</th><th>Other adjustments</th><th>Expected closing</th><th>Count corrections</th><th>Latest physical count</th><th>Actions</th></tr></thead><tbody>
            {rows.map(row => row.recorded === false ? <tr key={row.productId}>
              <td>{productCell(row)}</td><td colSpan={9}>No stock entered by the end of this period</td><td>{actions(row)}</td>
            </tr> : <tr key={row.productId}>
              <td>{productCell(row)}</td><td>{number(row.opening)}</td><td>{number(row.inward)}</td><td>{number(row.salesOutward)}</td>
              <td><strong>{number(row.systemClosing)}</strong></td><td>{signed(row.systemClosing - row.opening)}</td>
              <td>{signed(row.reversals + row.adjustments)}</td><td><strong>{number(row.expectedClosing)}</strong></td><td className={row.tallyAdjustment ? 'inventory-review-low' : ''}>{signed(row.tallyAdjustment)}</td>
              <td>{row.latestTally ? <strong>{number(row.latestTally.physical)}</strong> : 'Not counted'}</td>
              <td>{actions(row)}</td>
            </tr>)}
            {!rows.length && <tr><td className="empty" colSpan={11}>No products match the filters.</td></tr>}
          </tbody></table>
        </div>
        <p className="dashboard-neutral">Stock in includes transfers to this store and increases entered manually. Offline sales reduce stock when imported. A physical count corrects only the difference from the recorded balance.</p>
      </>}
    {correction && <KioskStockDialog action={correction} location={correction.location} correctionOnly busy={saving}
      onClose={() => setCorrection(null)} onSave={saveCorrection} />}
  </>;
}
