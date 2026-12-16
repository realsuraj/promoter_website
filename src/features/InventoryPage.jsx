import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowRight, RefreshCw, Save, X } from 'lucide-react';
import { backOfficeInventory, repository, updateProductLocationStocks, updateProductMinimumStock } from '../core/api.js';
import { isProductAvailableAt, MAX_UNITS_PER_BOX } from './productPricing.js';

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
      setProducts(productRows);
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
        const sendLoose = type === 'send-loose';
        const quantity = sendLoose ? { looseUnits: count } : { boxes: count, expectedUnitsPerBox: product.unitsPerBox };
        const { unitsMoved } = await backOfficeInventory.send({ ...quantity, requestId: transferId,
          locationId: location.id, productId: product.id });
        setStockDrafts({});
        setMessage(sendLoose
          ? `Sent ${unitsMoved.toLocaleString()} loose ${unitsMoved === 1 ? 'unit' : 'units'} of ${product.name} to the kiosk at ${location.name}.`
          : `Moved ${count} ${count === 1 ? 'box' : 'boxes'} of ${product.name} to the kiosk at ${location.name}. Added ${unitsMoved} ${productUnit(product)}.`);
      }
      setAction(null);
      await load();
    } finally {
      setBusy('');
    }
  }

  async function saveKiosk(product, minimum = false) {
    const value = (minimum ? minimumDrafts : stockDrafts)[product.id];
    if (!validQuantity(minimum ? value : value?.stock)) {
      setError('Quantity must be a whole number from 0 to 2,147,483,647.');
      return;
    }
    setBusy(`${minimum ? 'minimum' : 'kiosk'}-${product.id}`);
    setError('');
    setMessage('');
    try {
      const saved = minimum ? await updateProductMinimumStock(product, Number(value)) :
        await updateProductLocationStocks(product, [{ locationId: location.id, stock: Number(value.stock), expectedStock: value.expectedStock }]);
      setProducts(rows => rows.map(row => row.id === saved.id ? saved : row));
      const clearDraft = minimum ? setMinimumDrafts : setStockDrafts;
      clearDraft(current => {
        const next = { ...current };
        delete next[product.id];
        return next;
      });
      setMessage(minimum ? `Minimum quantity saved for ${product.name}.` : `Stock saved for ${product.name} at ${location.name}.`);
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
        {loadError && <p className="error" role="alert">Unable to load inventory. {loadError}</p>}
        {showBackOffice && officeError && <p className="error" role="alert">Unable to load back-office inventory. {officeError}</p>}
        {showBackOffice && inventory.unassignedBoxes > 0 && <p className="error" role="status">{inventory.unassignedBoxes} boxes from the previous back-office setup still need a location.</p>}
        {error && <p className="error" role="alert">{error}</p>}
        {message && <p className="inventory-success" role="status">{message}</p>}
      </div>

      <div ref={tableViewport} className="tablewrap" role="region" aria-label={showBackOffice ? 'Back-office stock table' : 'Kiosk stock table'} tabIndex={0}>
        {showBackOffice ? <table>
          <thead><tr><th>Product</th><th>SKU</th><th>Units per box</th><th>Sealed boxes</th><th>Loose units</th><th>Total units</th><th>Actions</th></tr></thead>
          <tbody>
            {location && officeProducts.map(product => {
              const { boxes = 0, looseMinis = 0 } = stockAtOffice.get(product.id) ?? {};
              const size = product.unitsPerBox ?? 0;
              const unit = productUnit(product);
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
                <td>{(sealedUnits(boxes, size) + BigInt(looseMinis)).toLocaleString()} {unit}</td>
                <td><div className="inventory-actions">
                  <button className="plain" disabled={officeDisabled}
                    onClick={() => open('stock', { product, boxes, looseMinis })}>Edit stock</button>
                  {size > 0 && <button className="blue" disabled={transferDisabled || !boxes}
                    onClick={() => open('send', { product, boxes, looseMinis })}>Send to kiosk <ArrowRight /></button>}
                  <button className="plain" disabled={transferDisabled || !looseMinis}
                    onClick={() => open('send-loose', { product, looseMinis })}>Send loose units</button>
                </div></td>
              </tr>;
            })}
            {!officeProducts.length && <tr><td colSpan="7" className="empty">{loading ? 'Loading inventory…' : !location ? 'Add a location to manage stock.' : 'No boxed products or minis are available at this location.'}</td></tr>}
          </tbody>
        </table> : <table>
          <thead><tr><th>Product</th><th>SKU</th><th>Available at kiosk</th><th>Minimum quantity</th><th>Update stock</th><th>Action</th></tr></thead>
          <tbody>
            {location && locationProducts.map(product => {
              const stock = kioskStock(product, location.id);
              const minimum = product.minimumStock ?? 0;
              const draft = stockDrafts[product.id]?.stock ?? stock;
              const minimumDraft = minimumDrafts[product.id] ?? minimum;
              return <tr key={product.id}>
                <td>{product.name}{product.status === 'Inactive' && <small className="inventory-inactive">Inactive</small>}</td>
                <td>{product.sku || '—'}</td>
                <td><strong>{stock}</strong> {productUnit(product)}</td>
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
                <td><button className="blue" disabled={kioskDisabled || !validQuantity(draft) || Number(draft) === stock}
                  onClick={() => void saveKiosk(product)}><Save />{busy === `kiosk-${product.id}` ? 'Saving…' : 'Save stock'}</button></td>
              </tr>;
            })}
            {!locationProducts.length && <tr><td colSpan="6" className="empty">{loading ? 'Loading inventory…' : !location ? 'Add a location to manage kiosk inventory.' : 'No products are available at this location.'}</td></tr>}
          </tbody>
        </table>}
      </div>
    </section>

    {action && <InventoryDialog key={action.type} action={action} location={location}
      busy={busy === 'office'} onClose={() => setAction(null)} onSave={applyAction}
      onSendLoose={() => open('send-loose', { product: action.product, looseMinis: action.looseMinis })} />}
  </>;
}

function InventoryDialog({ action, location, busy, onClose, onSave, onSendLoose }) {
  const { type, product, boxes, looseMinis = 0 } = action;
  const sendBoxes = type === 'send';
  const sendLoose = type === 'send-loose';
  const send = sendBoxes || sendLoose;
  const editSize = type === 'box-size';
  const editStock = type === 'stock';
  const size = product.unitsPerBox ?? 0;
  const unit = productUnit(product);
  const showQuantity = !editStock || size > 0;
  const warnLoose = sendBoxes && looseMinis > 0;
  const dialog = useRef(null);
  const lastTransfer = useRef(null);
  const [value, setValue] = useState(() => String(sendLoose ? looseMinis : sendBoxes ? 1 : editSize ? size : boxes));
  const [looseValue, setLooseValue] = useState(() => String(looseMinis));
  const [error, setError] = useState('');
  useEffect(() => { dialog.current.showModal(); }, []);

  const title = sendLoose ? 'Send loose units to kiosk' : sendBoxes ? 'Send boxes to kiosk' : editSize ? 'Edit box size' : 'Edit stock';
  const boxSizeLabel = product.role === 'CHILD' ? 'Minis per box' : 'Units per box';
  const quantityLabel = sendLoose ? 'Loose units to send' : sendBoxes ? 'Boxes to send' : editSize ? boxSizeLabel : 'Sealed boxes';
  const submitLabel = sendLoose ? 'Send loose units' : sendBoxes ? 'Send boxes' : 'Save';
  const maximum = sendLoose ? looseMinis : sendBoxes ? Math.min(boxes, Math.floor(MAX_STOCK / size)) : editSize ? MAX_UNITS_PER_BOX : MAX_STOCK;
  const minimum = send || editSize ? 1 : 0;
  const canSave = validQuantity(value, minimum, maximum) && (!editSize || Number(value) !== product.unitsPerBox) &&
    (!editStock || validQuantity(looseValue));
  const sealed = editStock && validQuantity(value) ? sealedUnits(Number(value), size) : null;

  async function submit(event) {
    event.preventDefault();
    if (busy || !canSave) return;
    setError('');
    if (send) {
      const selection = Number(value);
      if (lastTransfer.current?.selection !== selection) lastTransfer.current = { selection, id: requestId() };
    }
    try { await onSave(value, lastTransfer.current?.id, looseValue); }
    catch (failure) { setError(failure.message); }
  }

  return <dialog ref={dialog} className="dialog inventory-dialog" aria-labelledby="inventory-dialog-title"
    aria-describedby={warnLoose ? 'inventory-loose-warning' : undefined}
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <header><h2 id="inventory-dialog-title">{title}</h2><button type="button" aria-label="Close" disabled={busy} onClick={onClose}><X /></button></header>
    <form onSubmit={submit}>
      <div className="inventory-dialog-fields">
        <p><strong>{product.name}</strong>{!editSize && <> · {location.name}</>}</p>
        {warnLoose && <div className="inventory-warning">
          <p id="inventory-loose-warning">{looseMinis.toLocaleString()} loose {looseMinis === 1 ? 'unit is' : 'units are'} available. Send all loose units before sending sealed boxes.</p>
          <button type="button" className="plain" disabled={busy} onClick={onSendLoose}>Send loose units first</button>
        </div>}
        {sendLoose && <p>Loose units available <strong>{looseMinis.toLocaleString()}</strong></p>}
        {showQuantity && <label>{quantityLabel}
          <input autoFocus type="number" required min={minimum} max={maximum} step="1" value={value} disabled={busy}
            onChange={event => setValue(event.target.value)} />
        </label>}
        {editStock && <>
          {showQuantity && sealed !== null && <p>{Number(value).toLocaleString()} × {size.toLocaleString()} {unit} per box = {sealed.toLocaleString()} {unit} in sealed boxes</p>}
          <label>Loose units
            <input autoFocus={!showQuantity} type="number" required min="0" max={MAX_STOCK} step="1" value={looseValue} disabled={busy}
              onChange={event => setLooseValue(event.target.value)} />
          </label>
          {canSave && <p><strong>Total: {(sealed + BigInt(Number(looseValue))).toLocaleString()} {unit}</strong></p>}
        </>}
        {editSize && <p>This size applies at all locations. It updates the total units in back-office stock and the units added by future transfers.</p>}
        {send && canSave && <p>{(Number(value) * (sendLoose ? 1 : size)).toLocaleString()} {unit} will be added to the kiosk at {location.name}.</p>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <footer><button type="button" className="plain" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="submit" className="blue" disabled={busy || !canSave}>{busy ? 'Saving…' : submitLabel}</button></footer>
    </form>
  </dialog>;
}
