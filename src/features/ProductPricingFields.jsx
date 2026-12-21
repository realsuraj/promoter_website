import React, { useState } from 'react';
import { Plus, Search, Package } from 'lucide-react';
import { formatPrice, MAX_UNITS_PER_BOX, parentIdsFor, productRole } from './productPricing.js';

export default function ProductPricingFields({ product, products, onChange, onCreateParent, readOnly, lockRole = false,
  creating = false, locations = [], locationsLoading = false, locationError = '' }) {
  const role = productRole(product);
  const fixedBoxSize = product.unitsPerBox > 0;
  const hasBox = fixedBoxSize || !!product.hasBox;
  const selected = parentIdsFor(product);
  const parents = products.filter(candidate => candidate.id !== product.id && productRole(candidate) === 'PARENT');
  const [search, setSearch] = useState('');
  const [prompt, setPrompt] = useState(false);
  const change = values => onChange({ ...product, ...values });
  const visible = parents.filter(parent => (parent.name + ' ' + (parent.sku || '')).toLowerCase().includes(search.toLowerCase()));
  return <section className="product-details" aria-label="Product details">
    <label>Product kind<select value={role} disabled={readOnly || lockRole} onChange={event => {
      change({ role: event.target.value });
      if (event.target.value === 'CHILD' && !parents.length) setPrompt(true);
    }}><option value="PARENT">Parent</option><option value="CHILD">Child</option></select></label>
    <div className="product-detail-grid">
      <label>Product name<input autoFocus required maxLength={160} value={product.name || ''} readOnly={readOnly} onChange={event => change({ name: event.target.value })} /></label>
      <label>Product image URL<input type="url" value={product.imageUrl || ''} readOnly={readOnly} placeholder="Paste the image URL" onChange={event => change({ imageUrl: event.target.value })} /></label>
      {product.imageUrl && <div className="product-detail-image"><img className="product-image-preview" src={product.imageUrl} alt={product.name || 'Product preview'} /></div>}
      {role === 'PARENT' && <>
        <label>Total price (₹)<input required type="number" min="0.01" max="9999999999.99" step="0.01" value={product.totalPrice ?? product.price ?? ''} readOnly={readOnly} onChange={event => change({ totalPrice: event.target.value === '' ? '' : Number(event.target.value), price: event.target.value === '' ? '' : Number(event.target.value) })} /></label>
        <label>Total quantity<input required type="number" min="1" max="1000000" step="1" value={product.totalQuantity ?? ''} readOnly={readOnly} onChange={event => change({ totalQuantity: event.target.value === '' ? '' : Number(event.target.value) })} /></label>
      </>}
    </div>
    {creating ? <fieldset className="product-location-fields">
      <legend>Inventory locations</legend>
      <label>Availability
        <select disabled={readOnly} value={product.locationIds == null ? 'all' : 'selected'}
          onChange={event => change({ locationIds: event.target.value === 'all' ? null : [] })}>
          <option value="all">All locations</option>
          <option value="selected">Selected locations</option>
        </select>
      </label>
      {product.locationIds != null && <div className="product-location-options">
        {locationError ? <p className="pricing-help">Unable to load locations. {locationError}</p> :
          locationsLoading ? <p className="pricing-help">Loading locations…</p> :
          locations.length ? locations.map(location => <label key={location.id}>
            <input type="checkbox" disabled={readOnly} checked={product.locationIds.includes(location.id)}
              onChange={event => change({ locationIds: event.target.checked ? [...product.locationIds, location.id] :
                product.locationIds.filter(id => id !== location.id) })} />
            {location.name}
          </label>) : <p className="pricing-help">Add a location in Locations first.</p>}
      </div>}
    </fieldset> : <p className="pricing-help"><strong>Inventory locations</strong> {product.locationIds == null ? 'All locations' :
      (locations.filter(location => product.locationIds.includes(location.id)).map(location => location.name).join(', ') ||
        (locationsLoading ? 'Loading…' : locationError ? 'Unavailable' : 'No assigned locations'))}</p>}
    <div className="product-box-fields">
      <label className="product-box-toggle">
        <input type="checkbox" checked={hasBox} disabled={readOnly || fixedBoxSize}
          onChange={event => change({ hasBox: event.target.checked })} />
        Has a carton
      </label>
      {hasBox && <>
        <label>{role === 'CHILD' ? 'Minis per carton' : 'Units per carton'}
          <input required type="number" min="1" max={MAX_UNITS_PER_BOX} step="1"
            value={fixedBoxSize ? product.unitsPerBox : (product.boxSizeDraft ?? '')}
            readOnly={readOnly || fixedBoxSize} onChange={event => change({ boxSizeDraft: event.target.value })} />
        </label>
        <p className="pricing-help">{fixedBoxSize ? 'Edit the carton size in Back-office inventory.' :
          'After saving, this product appears in Back-office inventory with zero cartons in stock.'}</p>
      </>}
    </div>
    {role === 'PARENT' ? <p className="pricing-help">Total quantity is the number of child units in this parent. Kiosk inventory stock is managed separately.</p> : <>
      <div className="parent-picker-heading"><div><strong>Linked parent products</strong><p>Choose any parents for this child. Each parent keeps its own total price and total quantity.</p></div>
        {!readOnly && <button type="button" className="plain" onClick={onCreateParent}><Plus />Create parent</button>}
      </div>
      {parents.length > 0 && <label className="parent-search"><Search size={16} /><input aria-label="Search parent products" placeholder="Search parents..." value={search} onChange={event => setSearch(event.target.value)} /></label>}
      <div className="parent-choices">
        {visible.map(parent => {
          const unavailable = !(Number(parent.totalPrice ?? parent.price) > 0) || !(Number(parent.totalQuantity) > 0) || (product.status !== 'Inactive' && parent.status !== 'Active');
          return <label key={parent.id} className={selected.includes(parent.id) ? 'parent-choice checked' : 'parent-choice'}>
            <input type="checkbox" disabled={readOnly || (unavailable && !selected.includes(parent.id))} checked={selected.includes(parent.id)}
              onChange={event => change({ parentIds: event.target.checked ? [...selected, parent.id] : selected.filter(id => id !== parent.id) })} />
            {parent.imageUrl ? <img src={parent.imageUrl} alt="" /> : <span className="parent-image-placeholder"><Package /></span>}
            <span className="parent-choice-copy"><strong>{parent.name}</strong><span>Total price: {formatPrice(parent.totalPrice ?? parent.price)} · Total quantity: {parent.totalQuantity ?? 1}</span>{unavailable && <small>Set price and quantity and activate this parent first.</small>}</span>
          </label>;
        })}
        {!visible.length && <p className="parent-empty">{parents.length ? 'No parents match this search.' : 'Create a parent product first, then link it to this child.'}</p>}
      </div>
      <p className="pricing-help">{selected.length} parent{selected.length === 1 ? '' : 's'} selected. This child has no separate price or quantity.</p>
    </>}
    {prompt && !readOnly && <div className="overlay pricing-prompt" onClick={() => setPrompt(false)}><section className="dialog" role="alertdialog" aria-modal="true" aria-label="Create parent product first" onClick={event => event.stopPropagation()}>
      <header><h2>Create a parent product first</h2></header><div className="price-source-body"><p>Create its parent with a name, image, total price and total quantity. Your child draft will be kept.</p></div>
      <footer><button type="button" className="plain" onClick={() => setPrompt(false)}>Close</button><button type="button" className="blue" onClick={() => { setPrompt(false); onCreateParent(); }}>Create parent</button></footer>
    </section></div>}
  </section>;
}
