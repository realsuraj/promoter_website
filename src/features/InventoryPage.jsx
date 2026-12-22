import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Pencil, RefreshCw, X } from 'lucide-react';
import { backOfficeInventory, repository, recordProductPhysicalCount, updateProductLocationStocks } from '../core/api.js';
import { childProductsFirst, isProductAvailableAt, MAX_UNITS_PER_BOX } from './productPricing.js';
import RowActions from '../shared/RowActions.jsx';
import { ProductImage } from './ProductTableCells.jsx';

const MAX_STOCK = 2147483647;
const productsRepo = repository('products');
const locationsRepo = repository('locations');
const kioskStock = (product, locationId) => product.locationStocks?.find(stock => stock.locationId === locationId)?.stock ?? 0;
const productUnit = product => product.role === 'CHILD' ? 'minis' : 'units';
const sealedUnits = (boxes, unitsPerBox) => BigInt(boxes) * BigInt(unitsPerBox);
const validQuantity = (value, min = 0, max = MAX_STOCK) => value !== '' &&
  Number.isInteger(Number(value)) && Number(value) >= min && Number(value) <= max;

function requestId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
}

export default function InventoryPage({ view }) {
  const [products, setProducts] = useState([]);
  const [locations, setLocations] = useState([]);
  const [inventory, setInventory] = useState({ stocks: [], unassignedBoxes: 0 });
  const [locationPreference, selectLocation] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [loadError, setLoadError] = useState('');
  const [officeError, setOfficeError] = useState('');
  const [message, setMessage] = useState('');
  const [action, setAction] = useState(null);
  const tableViewport = useRef(null);

  const showBackOffice = view === 'back-office';
  const location = locations.find(row => row.id === locationPreference) ?? locations[0];
  const locationProducts = location ? products.filter(product => isProductAvailableAt(product, location.id)) : [];
  const officeProducts = locationProducts.filter(product => product.unitsPerBox > 0 || product.role === 'CHILD');
  const stockAtOffice = new Map(inventory.stocks.filter(row => row.locationId === location?.id).map(row => [row.productId, row]));
  const kioskDisabled = loading || !!busy || !!loadError;
  const officeDisabled = kioskDisabled || !!officeError;

  useLayoutEffect(() => {
    tableViewport.current.scrollTop = 0;
  }, [view, location?.id]);

  async function load() {
    setLoading(true);
    const [catalog, inventoryResult] = await Promise.allSettled([
      Promise.all([productsRepo.list(), locationsRepo.list()]), backOfficeInventory.list(),
    ]);
    if (catalog.status === 'fulfilled') {
      const [productRows, locationRows] = catalog.value;
      setProducts([...productRows].sort(childProductsFirst));
      setLocations(locationRows);
      setLoadError('');
    } else setLoadError(catalog.reason.message);
    if (inventoryResult.status === 'fulfilled') {
      setInventory(inventoryResult.value);
      setOfficeError('');
    } else setOfficeError(inventoryResult.reason.message);
    setLoading(false);
  }

  useEffect(() => { void load(); }, []);

  function open(type, values = {}) {
    setMessage('');
    setAction({ type, ...values });
  }

  async function applyAction(count, pieces, unitsPerBox) {
    const { product, boxes, pcs } = action;
    setBusy('office');
    try {
      await backOfficeInventory.setStock(location.id, product.id, {
        boxes: count, expectedBoxes: boxes, pcs: pieces, expectedPcs: pcs,
        expectedUnitsPerBox: product.unitsPerBox, unitsPerBox,
      });
      setMessage(`Stock saved for ${product.name} at ${location.name}.`);
      setAction(null);
      await load();
    } finally {
      setBusy('');
    }
  }

  async function saveKiosk(quantity, submissionId) {
    const { product, stock } = action;
    const count = { locationId: location.id, expectedStock: stock };
    setBusy('kiosk');
    try {
      const saved = submissionId
        ? await recordProductPhysicalCount(product, { ...count, quantity, submissionId })
        : await updateProductLocationStocks(product, [{ ...count, stock: quantity }]);
      setProducts(rows => rows.map(row => row.id === saved.id ? saved : row));
      setAction(null);
      const result = submissionId ? 'Physical count recorded' : 'Stock saved';
      setMessage(`${result} for ${product.name} at ${location.name}.`);
    } finally {
      setBusy('');
    }
  }

  function refresh() {
    setMessage('');
    void load();
  }

  return <>
    <div className="pagehead">
      <h1 id="inventory-heading">{showBackOffice ? 'Back-office inventory' : 'Store inventory'}</h1>
      <button className="plain" disabled={loading || !!busy} onClick={refresh}><RefreshCw />Refresh</button>
    </div>
    <section className="panel table-panel inventory-panel" aria-labelledby="inventory-heading">
      <div className="table-controls">
        <div className="toolbar inventory-toolbar">
          <label className="location-picker">Store name
            <select value={location?.id ?? ''} disabled={!location || kioskDisabled}
              onChange={event => { selectLocation(event.target.value); setMessage(''); }}>
              {!location && <option value="">Select a store</option>}
              {locations.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
            </select>
          </label>
        </div>
        {loadError && <p className="error" role="alert">Unable to load inventory. {loadError}</p>}
        {showBackOffice && officeError && <p className="error" role="alert">Unable to load back-office inventory. {officeError}</p>}
        {showBackOffice && inventory.unassignedBoxes > 0 && <p className="error" role="status">{inventory.unassignedBoxes} cartons from the previous back-office setup still need a store.</p>}
        {message && <p className="inventory-success" role="status">{message}</p>}
      </div>

      <div ref={tableViewport} className="tablewrap" role="region" aria-label={showBackOffice ? 'Back-office stock table' : 'Store stock table'} tabIndex={0}>
        {showBackOffice ? <table>
          <thead><tr><th className="inventory-image-column">Image</th><th>Product</th><th>SKU</th><th>Units per carton</th><th>Cartons</th><th>Pcs</th><th>Total units</th><th>Actions</th></tr></thead>
          <tbody>
            {location && officeProducts.map(product => {
              const { boxes = 0, pcs = 0 } = stockAtOffice.get(product.id) ?? {};
              const size = product.unitsPerBox ?? 0;
              const unit = productUnit(product);
              const total = sealedUnits(boxes, size) + BigInt(pcs);
              const site = product.locationStocks?.find(row => row.locationId === location.id);
              const minimum = site?.minimumOverrides?.backOfficeMinimumStock ?? product.backOfficeMinimumStock ?? 0;
              return <tr key={product.id}>
                <td className="inventory-image-column"><ProductImage product={product} /></td>
                <td>{product.name}{product.status === 'Inactive' && <small className="inventory-inactive">Inactive</small>}</td>
                <td>{product.sku || '—'}</td>
                <td>{size > 0 ? `${size} ${unit}` : '—'}</td>
                <td>{size > 0 ? <strong>{boxes}</strong> : '—'}</td>
                <td>{pcs.toLocaleString()}</td>
                <td>{total.toLocaleString()} {unit}
                  {product.status === 'Active' && minimum > 0 && total <= BigInt(minimum) && <small className="inventory-inactive">Low stock</small>}
                </td>
                <td><RowActions label={`More actions for ${product.name}`} items={[
                  { label: 'Edit', icon: Pencil, disabled: officeDisabled, onSelect: () => open('stock', { product, boxes, pcs }) },
                ]} /></td>
              </tr>;
            })}
            {!officeProducts.length && <tr><td colSpan="8" className="empty">{loading ? 'Loading inventory…' : !location ? 'Add a store to manage stock.' : 'No boxed products or minis are available at this store.'}</td></tr>}
          </tbody>
        </table> : <table>
          <thead><tr><th className="inventory-image-column">Image</th><th>Product</th><th>SKU</th><th>Available at store</th><th>Actions</th></tr></thead>
          <tbody>
            {location && locationProducts.map(product => {
              const stock = kioskStock(product, location.id);
              const site = product.locationStocks?.find(row => row.locationId === location.id);
              const minimum = site?.minimumOverrides?.minimumStock ?? product.minimumStock ?? 0;
              const missing = site?.recorded === false;
              return <tr key={product.id}>
                <td className="inventory-image-column"><ProductImage product={product} /></td>
                <td>{product.name}{product.status === 'Inactive' && <small className="inventory-inactive">Inactive</small>}</td>
                <td>{product.sku || '—'}</td>
                <td><strong>{missing ? 'Not entered' : stock + ' ' + productUnit(product)}</strong>
                  {!missing && product.status === 'Active' && minimum > 0 && stock <= minimum && <small className="inventory-inactive">Low stock</small>}
                </td>
                <td><RowActions label={`More actions for ${product.name}`} items={[
                  { label: 'Edit', icon: Pencil, disabled: kioskDisabled, onSelect: () => open('kiosk', { product, stock, missing }) },
                ]} /></td>
              </tr>;
            })}
            {!locationProducts.length && <tr><td colSpan="5" className="empty">{loading ? 'Loading inventory…' : !location ? 'Add a store to manage store inventory.' : 'No products are available at this store.'}</td></tr>}
          </tbody>
        </table>}
      </div>
    </section>

    {action?.type === 'kiosk' ? <KioskStockDialog action={action} location={location}
      busy={busy === 'kiosk'} onClose={() => setAction(null)} onSave={saveKiosk} /> :
      action && <InventoryDialog key={action.type} action={action} location={location}
        busy={busy === 'office'} onClose={() => setAction(null)} onSave={applyAction} />}
  </>;
}

export function KioskStockDialog({ action, location, busy, onClose, onSave, correctionOnly = false }) {
  const { product, stock, missing } = action;
  const dialog = useRef(null);
  const countRequest = useRef(null);
  const [value, setValue] = useState(missing ? '' : String(stock));
  const [error, setError] = useState('');
  const valid = validQuantity(value);
  const canSave = valid && (missing || Number(value) !== stock);
  useEffect(() => { dialog.current.showModal(); }, []);

  async function submit(event) {
    event.preventDefault();
    const physical = correctionOnly || event.nativeEvent.submitter?.value === 'physical';
    if (busy || !valid || (!physical && !canSave)) return;
    setError('');
    const quantity = Number(value);
    if (physical && countRequest.current?.quantity !== quantity) {
      countRequest.current = { quantity, id: requestId().replace(/^(........)(....)(....)(....)(............)$/, '$1-$2-$3-$4-$5') };
    }
    try { await onSave(quantity, physical ? countRequest.current.id : undefined); }
    catch (failure) { setError(failure.message); }
  }

  return <dialog ref={dialog} className="dialog inventory-dialog" aria-labelledby="kiosk-stock-title"
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <header><h2 id="kiosk-stock-title">{correctionOnly ? 'Add stock correction' : 'Edit quantity'}</h2>
      <button type="button" aria-label="Close" disabled={busy} onClick={onClose}><X /></button></header>
    <form onSubmit={submit}>
      <div className="inventory-dialog-fields">
        <p><strong>{product.name}</strong> · {location.name}</p>
        {correctionOnly && <p className="dashboard-neutral">Current stock: {missing ? 'Not entered' : stock}. The correction is recorded today.</p>}
        <label>{correctionOnly ? 'Physical count' : 'Quantity'} ({productUnit(product)})
          <input autoFocus type="number" required min="0" max={MAX_STOCK} step="1" value={value} disabled={busy}
            onChange={event => setValue(event.target.value)} />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
      </div>
      <footer><button type="button" className="plain" disabled={busy} onClick={onClose}>Cancel</button>
        {!correctionOnly && <button type="submit" className="blue" disabled={busy || !canSave}>Save stock</button>}
        <button type="submit" className={correctionOnly ? 'blue' : 'plain'} value="physical" disabled={busy || !valid}>{correctionOnly ? 'Save correction' : 'Record physical count'}</button>
      </footer>
    </form>
  </dialog>;
}

function InventoryDialog({ action, location, busy, onClose, onSave }) {
  const { product, boxes, pcs } = action;
  const unit = productUnit(product);
  const dialog = useRef(null);
  const [sizeValue, setSizeValue] = useState(() => String(product.unitsPerBox ?? ''));
  const [value, setValue] = useState(() => String(boxes));
  const [pcsValue, setPcsValue] = useState(() => String(pcs));
  const [error, setError] = useState('');
  useEffect(() => { dialog.current.showModal(); }, []);

  const needsSize = product.unitsPerBox != null || Number(value) > 0;
  const validSize = (!needsSize && sizeValue === '') || validQuantity(sizeValue, 1, MAX_UNITS_PER_BOX);
  const canSave = validSize && validQuantity(value) && validQuantity(pcsValue);
  const total = canSave ? sealedUnits(Number(value), Number(sizeValue)) + BigInt(Number(pcsValue)) : null;

  async function submit(event) {
    event.preventDefault();
    if (busy || !canSave) return;
    setError('');
    try { await onSave(Number(value), Number(pcsValue), sizeValue === '' ? undefined : Number(sizeValue)); }
    catch (failure) { setError(failure.message); }
  }

  return <dialog ref={dialog} className="dialog inventory-dialog" aria-labelledby="inventory-dialog-title"
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <header><h2 id="inventory-dialog-title">Edit quantity</h2><button type="button" aria-label="Close" disabled={busy} onClick={onClose}><X /></button></header>
    <form onSubmit={submit}>
      <div className="inventory-dialog-fields">
        <p><strong>{product.name}</strong> · {location.name}</p>
        <label>Units per carton
          <input type="number" required={needsSize} min="1" max={MAX_UNITS_PER_BOX} step="1" value={sizeValue} disabled={busy}
            onChange={event => setSizeValue(event.target.value)} />
          <small>Applies at all stores.</small>
        </label>
        <label>Cartons
          <input autoFocus type="number" required min="0" max={MAX_STOCK} step="1" value={value} disabled={busy}
            onChange={event => setValue(event.target.value)} />
        </label>
        <label>Pcs
          <input type="number" required min="0" max={MAX_STOCK} step="1" value={pcsValue} disabled={busy}
            onChange={event => setPcsValue(event.target.value)} />
        </label>
        {total !== null && <p><strong>Total: {total.toLocaleString()} {unit}</strong></p>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <footer><button type="button" className="plain" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="submit" className="blue" disabled={busy || !canSave}>{busy ? 'Saving…' : 'Save'}</button></footer>
    </form>
  </dialog>;
}
