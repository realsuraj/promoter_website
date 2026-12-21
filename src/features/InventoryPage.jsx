import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowRight, RefreshCw, Save, X } from 'lucide-react';
import { backOfficeInventory, repository, request, recordProductPhysicalCount, updateProductLocationStocks, updateProductMinimumStock } from '../core/api.js';
import { childProductsFirst, isProductAvailableAt, MAX_UNITS_PER_BOX } from './productPricing.js';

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

function PromoterInventoryPolicy() {
  const [policy, setPolicy] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    request('/admin/inventory-policy', 'GET', undefined, true, { signal: controller.signal })
      .then(setPolicy)
      .catch(failure => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, []);

  async function update(mondayOnly) {
    setSaving(true);
    setError('');
    setMessage('');
    try {
      setPolicy(await request('/admin/inventory-policy', 'PUT', { mondayOnly }));
      setMessage('Promoter inventory schedule saved.');
    } catch (failure) {
      setError(failure.message);
    } finally {
      setSaving(false);
    }
  }

  return <div className="inventory-policy">
    <label><input type="checkbox" checked={policy?.mondayOnly ?? false} disabled={!policy || saving}
      onChange={event => void update(event.target.checked)} />
      Allow promoter inventory updates only on Mondays (IST)
    </label>
    {error && <p className="error" role="alert">{error}</p>}
    {message && <span role="status">{message}</span>}
  </div>;
}

export default function InventoryPage({ view }) {
  const [products, setProducts] = useState([]);
  const [locations, setLocations] = useState([]);
  const [inventory, setInventory] = useState({ stocks: [], unassignedBoxes: 0 });
  const [locationPreference, selectLocation] = useState('');
  const [stockDrafts, setStockDrafts] = useState({});
  const [minimumDrafts, setMinimumDrafts] = useState({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [loadError, setLoadError] = useState('');
  const [officeError, setOfficeError] = useState('');
  const [error, setError] = useState('');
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
    setError('');
    setMessage('');
    setAction({ type, ...values });
  }

  async function applyAction(value, transferId, looseValue) {
    const { type, product, boxes, looseMinis } = action;
    const count = Number(value);
    setBusy('office');
    try {
      if (type === 'stock') {
        await backOfficeInventory.setStock(location.id, product.id, {
          boxes: count, expectedBoxes: boxes, looseMinis: Number(looseValue), expectedLooseMinis: looseMinis,
          expectedUnitsPerBox: product.unitsPerBox,
        });
        setMessage(`Stock saved for ${product.name} at ${location.name}.`);
      } else if (type === 'box-size') {
        await backOfficeInventory.setBoxSize(product.id, count, product.unitsPerBox);
        setMessage(`Box size saved for ${product.name}. Each box contains ${count.toLocaleString()} ${productUnit(product)}.`);
      } else {
        const { unitsMoved } = await backOfficeInventory.send({
          boxes: count || undefined, looseUnits: Number(looseValue) || undefined,
          expectedUnitsPerBox: count ? product.unitsPerBox : undefined, requestId: transferId,
          locationId: location.id, productId: product.id });
        setStockDrafts({});
        setMessage(`Sent ${unitsMoved.toLocaleString()} ${productUnit(product)} of ${product.name} to the kiosk at ${location.name}.`);
      }
      setAction(null);
      await load();
    } finally {
      setBusy('');
    }
  }

  async function saveKiosk(product, minimum = false, physical = false) {
    let value = (minimum ? minimumDrafts : stockDrafts)[product.id];
    if (physical) {
      const stock = kioskStock(product, location.id);
      const draft = value || { stock, expectedStock: stock };
      const submissionId = draft.submissionId || requestId().replace(/^(........)(....)(....)(....)(............)$/, '$1-$2-$3-$4-$5');
      value = { ...draft, submissionId };
      setStockDrafts(current => ({ ...current, [product.id]: value }));
    }
    if (!validQuantity(minimum ? value : value?.stock)) {
      setError('Quantity must be a whole number from 0 to 2,147,483,647.');
      return;
    }
    setBusy(`${minimum ? 'minimum' : 'kiosk'}-${product.id}`);
    setError('');
    setMessage('');
    try {
      const saved = minimum ? await updateProductMinimumStock(product, Number(value)) :
        physical ? await recordProductPhysicalCount(product, { locationId: location.id, quantity: Number(value.stock), expectedStock: value.expectedStock, submissionId: value.submissionId }) :
        await updateProductLocationStocks(product, [{ locationId: location.id, stock: Number(value.stock), expectedStock: value.expectedStock }]);
      setProducts(rows => rows.map(row => row.id === saved.id ? saved : row));
      const clearDraft = minimum ? setMinimumDrafts : setStockDrafts;
      clearDraft(current => {
        const next = { ...current };
        delete next[product.id];
        return next;
      });
      setMessage(minimum ? `Minimum quantity saved for ${product.name}.` : physical ? `Physical count recorded for ${product.name} at ${location.name}.` : `Stock saved for ${product.name} at ${location.name}.`);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy('');
    }
  }

  function refresh() {
    setError('');
    setMessage('');
    setStockDrafts({});
    setMinimumDrafts({});
    void load();
  }

  return <>
    <div className="pagehead">
      <h1 id="inventory-heading">{showBackOffice ? 'Back-office inventory' : 'Kiosk inventory'}</h1>
      <button className="plain" disabled={loading || !!busy} onClick={refresh}><RefreshCw />Refresh</button>
    </div>
    <section className="panel table-panel inventory-panel" aria-labelledby="inventory-heading">
      <div className="table-controls">
        <div className="toolbar inventory-toolbar">
          <label className="location-picker">Location
            <select value={location?.id ?? ''} disabled={!location || kioskDisabled}
              onChange={event => { selectLocation(event.target.value); setStockDrafts({}); setMessage(''); setError(''); }}>
              {!location && <option value="">Select a location</option>}
              {locations.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
            </select>
          </label>
        </div>
        <PromoterInventoryPolicy />
        {loadError && <p className="error" role="alert">Unable to load inventory. {loadError}</p>}
        {showBackOffice && officeError && <p className="error" role="alert">Unable to load back-office inventory. {officeError}</p>}
        {showBackOffice && inventory.unassignedBoxes > 0 && <p className="error" role="status">{inventory.unassignedBoxes} boxes from the previous back-office setup still need a location.</p>}
        {error && <p className="error" role="alert">{error}</p>}
        {message && <p className="inventory-success" role="status">{message}</p>}
      </div>

      <div ref={tableViewport} className="tablewrap" role="region" aria-label={showBackOffice ? 'Back-office stock table' : 'Kiosk stock table'} tabIndex={0}>
        {showBackOffice ? <table>
          <thead><tr><th>Product</th><th>SKU</th><th>Units per box</th><th>Sealed boxes</th><th>Loose units</th><th>Total units</th><th>Minimum quantity</th><th>Actions</th></tr></thead>
          <tbody>
            {location && officeProducts.map(product => {
              const { boxes = 0, looseMinis = 0 } = stockAtOffice.get(product.id) ?? {};
              const size = product.unitsPerBox ?? 0;
              const unit = productUnit(product);
              const total = sealedUnits(boxes, size) + BigInt(looseMinis);
              const minimum = product.backOfficeMinimumStock ?? 0;
              const transferDisabled = officeDisabled || product.status === 'Inactive';
              return <tr key={product.id}>
                <td>{product.name}{product.status === 'Inactive' && <small className="inventory-inactive">Inactive</small>}</td>
                <td>{product.sku || '—'}</td>
                <td>{size > 0 ? <div className="inventory-box-size">
                  <span>{size} {unit}</span>
                  <button type="button" className="plain" aria-label={`Edit box size for ${product.name}`}
                    disabled={officeDisabled} onClick={() => open('box-size', { product })}>Edit size</button>
                </div> : '—'}</td>
                <td>{size > 0 ? <strong>{boxes}</strong> : '—'}</td>
                <td>{looseMinis.toLocaleString()}</td>
                <td>{total.toLocaleString()} {unit}</td>
                <td>{minimum.toLocaleString()} {unit}
                  {product.status === 'Active' && minimum > 0 && total <= BigInt(minimum) && <small className="inventory-inactive">Low stock</small>}
                </td>
                <td><div className="inventory-actions">
                  <button className="plain" disabled={officeDisabled}
                    onClick={() => open('stock', { product, boxes, looseMinis })}>Edit stock</button>
                  <button className="blue" disabled={transferDisabled || !(boxes || looseMinis)}
                    onClick={() => open('send', { product, boxes, looseMinis })}>Send to kiosk <ArrowRight /></button>
                </div></td>
              </tr>;
            })}
            {!officeProducts.length && <tr><td colSpan="8" className="empty">{loading ? 'Loading inventory…' : !location ? 'Add a location to manage stock.' : 'No boxed products or minis are available at this location.'}</td></tr>}
          </tbody>
        </table> : <table>
          <thead><tr><th>Product</th><th>SKU</th><th>Available at kiosk</th><th>Minimum quantity</th><th>Stock / physical count</th><th>Actions</th></tr></thead>
          <tbody>
            {location && locationProducts.map(product => {
              const stock = kioskStock(product, location.id);
              const minimum = product.minimumStock ?? 0;
              const missing = product.locationStocks?.find(site => site.locationId === location.id)?.recorded === false;
              const draft = stockDrafts[product.id]?.stock ?? (missing ? '' : stock);
              const minimumDraft = minimumDrafts[product.id] ?? minimum;
              return <tr key={product.id}>
                <td>{product.name}{product.status === 'Inactive' && <small className="inventory-inactive">Inactive</small>}</td>
                <td>{product.sku || '—'}</td>
                <td><strong>{missing ? 'Not entered' : stock + ' ' + productUnit(product)}</strong></td>
                <td><div className="minimum-stock-edit"><input aria-label={`Minimum quantity for ${product.name}`}
                  type="number" min="0" max={MAX_STOCK} step="1" value={minimumDraft} disabled={kioskDisabled}
                  onChange={event => setMinimumDrafts(current => ({ ...current, [product.id]: event.target.value }))} />
                  <button className="plain" disabled={kioskDisabled || !validQuantity(minimumDraft) || Number(minimumDraft) === minimum}
                    onClick={() => void saveKiosk(product, true)}>{busy === `minimum-${product.id}` ? 'Saving…' : 'Save minimum'}</button>
                </div></td>
                <td><input aria-label={`Stock for ${product.name}`} type="number" min="0" max={MAX_STOCK} step="1" value={draft} disabled={kioskDisabled}
                  onChange={event => {
                    const value = event.target.value;
                    setStockDrafts(current => ({ ...current, [product.id]: { stock: value, expectedStock: current[product.id]?.expectedStock ?? stock } }));
                  }} /></td>
                <td><div className="inventory-actions"><button className="blue" disabled={kioskDisabled || !validQuantity(draft) || (!missing && Number(draft) === stock)}
                  onClick={() => void saveKiosk(product)}><Save />{busy === `kiosk-${product.id}` ? 'Saving…' : 'Save stock'}</button>
                  <button className="plain" disabled={kioskDisabled || !validQuantity(draft)} onClick={() => void saveKiosk(product, false, true)}>Record physical count</button></div></td>
              </tr>;
            })}
            {!locationProducts.length && <tr><td colSpan="6" className="empty">{loading ? 'Loading inventory…' : !location ? 'Add a location to manage kiosk inventory.' : 'No products are available at this location.'}</td></tr>}
          </tbody>
        </table>}
      </div>
    </section>

    {action && <InventoryDialog key={action.type} action={action} location={location}
      busy={busy === 'office'} onClose={() => setAction(null)} onSave={applyAction} />}
  </>;
}

function InventoryDialog({ action, location, busy, onClose, onSave }) {
  const { type, product, boxes, looseMinis = 0 } = action;
  const send = type === 'send';
  const editSize = type === 'box-size';
  const editStock = type === 'stock';
  const size = product.unitsPerBox ?? 0;
  const unit = productUnit(product);
  const showQuantity = editSize || size > 0;
  const dialog = useRef(null);
  const lastTransfer = useRef(null);
  const [value, setValue] = useState(() => String(editSize ? size : send ? Math.min(boxes, 1) : boxes));
  const [looseValue, setLooseValue] = useState(() => String(send && boxes > 0 ? 0 : looseMinis));
  const [error, setError] = useState('');
  useEffect(() => { dialog.current.showModal(); }, []);

  const title = send ? 'Send stock to kiosk' : editSize ? 'Edit box size' : 'Edit stock';
  const boxSizeLabel = product.role === 'CHILD' ? 'Minis per box' : 'Units per box';
  const quantityLabel = send ? 'Boxes to send' : editSize ? boxSizeLabel : 'Sealed boxes';
  const maximum = send ? boxes : editSize ? MAX_UNITS_PER_BOX : MAX_STOCK;
  const minimum = editSize ? 1 : 0;
  const validBoxes = validQuantity(value, minimum, maximum);
  const looseMaximum = send ? looseMinis : MAX_STOCK;
  const validLoose = validQuantity(looseValue, 0, looseMaximum);
  const sealed = !editSize && validBoxes ? sealedUnits(Number(value), size) : null;
  const total = sealed !== null && validLoose ? sealed + BigInt(Number(looseValue)) : null;
  const overTransferLimit = send && total !== null && total > BigInt(MAX_STOCK);
  const canSave = editSize ? validBoxes && Number(value) !== size
    : total !== null && (!send || (total > 0n && !overTransferLimit));

  async function submit(event) {
    event.preventDefault();
    if (busy || !canSave) return;
    setError('');
    if (send) {
      const selection = `${Number(value)}:${Number(looseValue)}`;
      if (lastTransfer.current?.selection !== selection) lastTransfer.current = { selection, id: requestId() };
    }
    try { await onSave(value, lastTransfer.current?.id, looseValue); }
    catch (failure) { setError(failure.message); }
  }

  return <dialog ref={dialog} className="dialog inventory-dialog" aria-labelledby="inventory-dialog-title"
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <header><h2 id="inventory-dialog-title">{title}</h2><button type="button" aria-label="Close" disabled={busy} onClick={onClose}><X /></button></header>
    <form onSubmit={submit}>
      <div className="inventory-dialog-fields">
        <p><strong>{product.name}</strong>{!editSize && <> · {location.name}</>}</p>
        {showQuantity && <label>{quantityLabel}
          <input autoFocus type="number" required min={minimum} max={maximum} step="1" value={value} disabled={busy}
            aria-describedby={send ? 'inventory-boxes-available' : undefined}
            onChange={event => setValue(event.target.value)} />
          {send && <small id="inventory-boxes-available">{boxes.toLocaleString()} available · {size.toLocaleString()} {unit} per box</small>}
        </label>}
        {!editSize && <>
          {editStock && showQuantity && sealed !== null && <p>{Number(value).toLocaleString()} × {size.toLocaleString()} {unit} per box = {sealed.toLocaleString()} {unit} in sealed boxes</p>}
          <label>{send ? 'Loose units to send' : 'Loose units'}
            <input autoFocus={!showQuantity} type="number" required min="0" max={looseMaximum} step="1" value={looseValue} disabled={busy}
              aria-describedby={send ? 'inventory-loose-available' : undefined}
              onChange={event => setLooseValue(event.target.value)} />
            {send && <small id="inventory-loose-available">
              {looseMinis.toLocaleString()} available{looseMinis === 0 && '. Add loose stock through Edit stock.'}
            </small>}
          </label>
          {editStock && canSave && <p><strong>Total: {total.toLocaleString()} {unit}</strong></p>}
        </>}
        {editSize && <p>This size applies at all locations. It updates the total units in back-office stock and the units added by future transfers.</p>}
        {overTransferLimit && <p className="error" role="alert">Reduce the quantities. The transfer exceeds the kiosk stock limit.</p>}
        {send && canSave && <p>{total.toLocaleString()} {unit} will be added to the kiosk at {location.name}.</p>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <footer><button type="button" className="plain" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="submit" className="blue" disabled={busy || !canSave}>{busy ? 'Saving…' : send ? 'Send stock' : 'Save'}</button></footer>
    </form>
  </dialog>;
}
