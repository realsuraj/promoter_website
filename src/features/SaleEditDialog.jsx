import React, { useEffect, useRef, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { repository } from '../core/api.js';
import { BUSINESS_ZONE, saleDateKey, saleTimestamp } from '../core/businessTime.js';
import { formatPrice, isProductAvailableAt, parentIdsFor, productRole } from './productPricing.js';
import './sale-edit.css';

const time = new Intl.DateTimeFormat('en-GB', {
  timeZone: BUSINESS_ZONE, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});
const subtotal = items => items.reduce((sum, item) => sum + Number(item.quantity) * Math.round(Number(item.unitPrice) * 100), 0) / 100;
const saleProduct = product => product.status === 'Active' && (!product.productType || product.productType === 'SALE');
const productOption = product => <option value={product.id} key={product.id}>{product.name}{product.sku ? ' (' + product.sku + ')' : ''}</option>;
const withSeconds = value => value.length === 16 ? value + ':00' : value;

function initialItems(sale) {
  return (sale.items || []).map(item => ({
    ...item, key: item.itemId, children: (item.children || []).map(child => ({ ...child, key: child.productId })),
  }));
}

export default function SaleEditDialog({ sale, onClose, onSaved }) {
  const dialog = useRef(null);
  const keys = useRef(0);
  const original = saleTimestamp(sale);
  const initialTime = Number.isFinite(original) ? saleDateKey(sale, original) + 'T' + time.format(original) : '';
  const [draft, setDraft] = useState(() => ({
    orderNumber: sale.orderNumber || sale.transactionId || '',
    promoterId: sale.promoterId || '',
    locationId: sale.locationId || '',
    localTime: initialTime,
    status: sale.status,
    totalAmount: sale.amount ?? sale.totalAmount ?? 0,
    useCustomTotal: Math.round(Number(sale.amount ?? sale.totalAmount ?? 0) * 100) !== Math.round(subtotal(sale.items || []) * 100),
    items: initialItems(sale),
  }));
  const [references, setReferences] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [loadingError, setLoadingError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => { dialog.current.showModal(); }, []);
  useEffect(() => {
    let active = true;
    Promise.all(['promoters', 'locations', 'products'].map(resource => repository(resource).list()))
      .then(([promoters, locations, products]) => {
        if (active) setReferences({ promoters, locations, products });
      })
      .catch(error => { if (active) setLoadingError(error.message); });
    return () => { active = false; };
  }, [attempt]);

  const change = (field, value) => setDraft(current => ({ ...current, [field]: value }));
  const lineChange = (key, update) => setDraft(current => ({
    ...current, items: current.items.map(item => item.key === key ? update(item) : item),
  }));
  const nextKey = () => 'new-' + ++keys.current;
  const products = references?.products || [];
  const localProducts = products.filter(product => saleProduct(product) && isProductAvailableAt(product, draft.locationId));
  const parents = localProducts.filter(product => productRole(product) === 'PARENT');
  const lineTotal = subtotal(draft.items);
  const effectiveTotal = draft.useCustomTotal ? Number(draft.totalAmount || 0) : lineTotal;

  async function save(event) {
    event.preventDefault();
    if (saving || !references) return;
    setSaving(true);
    setSubmitError('');
    try {
      await repository('sales').save({
        id: sale.id, editVersion: sale.editVersion, orderNumber: draft.orderNumber,
        promoterId: draft.promoterId, locationId: draft.locationId || null, status: draft.status,
        createdAt: withSeconds(draft.localTime) === initialTime ? new Date(original).toISOString() : withSeconds(draft.localTime) + '+05:30',
        totalAmount: draft.useCustomTotal ? draft.totalAmount : null,
        items: draft.items.map(item => ({
          itemId: item.itemId || null, productId: item.productId, quantity: item.quantity, unitPrice: item.unitPrice,
          children: item.children.map(child => ({ productId: child.productId, quantity: child.quantity })),
        })),
      });
      onSaved();
    } catch (error) {
      setSubmitError(error.message);
      setSaving(false);
    }
  }

  return <dialog className="dialog sale-edit-dialog" ref={dialog} aria-labelledby="sale-edit-title"
    onCancel={event => { if (saving) event.preventDefault(); }} onClose={onClose}>
    <header><h2 id="sale-edit-title">Edit sale</h2><button type="button" aria-label="Close" onClick={onClose} disabled={saving}><X /></button></header>
    {!references && (loadingError
      ? <div className="sale-edit-body"><p className="error" role="alert">{loadingError}</p><button type="button" className="plain"
        onClick={() => { setLoadingError(''); setAttempt(value => value + 1); }}>Retry</button></div>
      : <p className="sale-edit-body" role="status">Loading promoters, stores, and products…</p>)}
    <form onSubmit={save}>
      {references && <fieldset className="sale-edit-body" disabled={saving}>
        <div className="sale-edit-fields">
          <label>Order number<input required maxLength={80} value={draft.orderNumber} onChange={event => change('orderNumber', event.target.value)} /></label>
          <label>Promoter<select required value={draft.promoterId} onChange={event => change('promoterId', event.target.value)}>
            <option value="">Select promoter</option>
            {references.promoters.map(person => <option key={person.id} value={person.id}>{person.name} ({person.employeeCode})</option>)}
          </select></label>
          <label>Store name<select value={draft.locationId} onChange={event => change('locationId', event.target.value)}>
            <option value="">Unassigned</option>
            {references.locations.map(location => <option key={location.id} value={location.id}>{location.name}</option>)}
          </select></label>
          <label>Sale date and time (IST)<input type="datetime-local" step="1" required value={draft.localTime}
            onChange={event => change('localTime', event.target.value)} /></label>
          <label>Status<select value={draft.status} onChange={event => change('status', event.target.value)}>
            <option value="CONFIRMED">Confirmed</option>
            <option value="REJECTED">Rejected</option>
            <option value="REQUIRES_REVIEW">Requires review</option>
          </select></label>
        </div>
        <div className="sale-edit-items-heading">
          <h3>Products and pack contents</h3>
          <button type="button" className="plain" disabled={!draft.locationId || draft.items.length >= 50}
            onClick={() => change('items', [...draft.items, { key: nextKey(), productId: '', quantity: 1, unitPrice: '', children: [] }])}>
            <Plus />Add product
          </button>
        </div>
        {!draft.items.length && <p>No product lines recorded.</p>}
        {draft.items.map((item, index) => {
          const children = localProducts.filter(product => productRole(product) === 'CHILD' && parentIdsFor(product).includes(item.productId));
          const product = products.find(option => option.id === item.productId);
          return <fieldset className="sale-edit-line" key={item.key}>
            <legend>Product {index + 1}</legend>
            {item.children.map((child, childIndex) => {
              const patchChild = patch => lineChange(item.key, previous => ({
                ...previous, children: previous.children.map(entry => entry.key === child.key ? { ...entry, ...patch } : entry),
              }));
              return <div className="sale-edit-child-fields" key={child.key}>
                <label>Child product<select required value={child.productId} onChange={event => patchChild({ productId: event.target.value })}>
                  <option value="">Select child product</option>
                  {child.productId && !children.some(option => option.id === child.productId) &&
                    <option value={child.productId}>{child.productName || child.productId} (recorded)</option>}
                  {children.filter(option => option.id === child.productId || !item.children.some(entry => entry.productId === option.id)).map(productOption)}
                </select></label>
                <label>Pieces<input type="number" required min="1" max="1000000" value={child.quantity}
                  onChange={event => patchChild({ quantity: event.target.value })} /></label>
                <button type="button" className="plain" aria-label={'Remove child product ' + (childIndex + 1)}
                  onClick={() => lineChange(item.key, previous => ({ ...previous, children: previous.children.filter(entry => entry.key !== child.key) }))}><Trash2 /></button>
              </div>;
            })}
            {children.length > 0 && <button type="button" className="plain sale-edit-add-child" disabled={item.children.length >= children.length}
              onClick={() => lineChange(item.key, previous => ({
                ...previous, children: [...previous.children, { key: nextKey(), productId: '', quantity: 1 }],
              }))}><Plus />Add child product</button>}
            <div className="sale-edit-line-fields">
              <label>Product<select required value={item.productId} onChange={event => {
                const selected = parents.find(option => option.id === event.target.value);
                lineChange(item.key, previous => ({ ...previous, productId: selected?.id || '', children: [],
                  unitPrice: selected?.totalPrice ?? selected?.price ?? '' }));
              }}>
                <option value="">Select product</option>
                {item.productId && !parents.some(option => option.id === item.productId) &&
                  <option value={item.productId}>{product?.name || item.productName || item.productId} (recorded)</option>}
                {parents.map(productOption)}
              </select></label>
              <label>Quantity<input type="number" required min="1" max="1000000" value={item.quantity}
                onChange={event => lineChange(item.key, previous => ({ ...previous, quantity: event.target.value }))} /></label>
              <label>Unit price (₹)<input type="number" required min="0" max="9999999999.99" step=".01" value={item.unitPrice}
                onChange={event => lineChange(item.key, previous => ({ ...previous, unitPrice: event.target.value }))} /></label>
              <button type="button" className="plain" aria-label={'Remove product ' + (index + 1)}
                onClick={() => change('items', draft.items.filter(line => line.key !== item.key))}><Trash2 /></button>
            </div>
          </fieldset>;
        })}
        <div className="sale-edit-totals">
          <span>Item subtotal <strong>{formatPrice(lineTotal)}</strong></span>
          <label className="sale-edit-override"><input type="checkbox" checked={draft.useCustomTotal} onChange={event => {
            const checked = event.target.checked;
            setDraft(current => ({ ...current, useCustomTotal: checked, totalAmount: checked ? lineTotal : current.totalAmount }));
          }} />Set a custom sale total</label>
          {draft.useCustomTotal && <label>Sale total (₹)<input type="number" required min="0" max="9999999999.99" step=".01" value={draft.totalAmount}
            onChange={event => change('totalAmount', event.target.value)} /></label>}
          {draft.useCustomTotal && <span>Order adjustment <strong>{formatPrice(effectiveTotal - lineTotal)}</strong></span>}
          {!draft.useCustomTotal && <span>Sale total <strong>{formatPrice(effectiveTotal)}</strong></span>}
        </div>
      </fieldset>}
      {submitError && <p className="error" role="alert">{submitError}</p>}
      <footer>
        <button type="button" className="plain" disabled={saving} onClick={onClose}>Cancel</button>
        <button className="blue" disabled={saving || !references}>{saving ? 'Saving…' : 'Save changes'}</button>
      </footer>
    </form>
  </dialog>;
}
