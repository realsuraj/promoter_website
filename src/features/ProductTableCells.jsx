import React, { useState } from 'react';
import { ImageOff, Link2, X } from 'lucide-react';
import { formatPrice, productRole } from './productPricing.js';

export function ProductImage({ product }) {
  const [failedUrl, setFailedUrl] = useState(null);
  return product.imageUrl && failedUrl !== product.imageUrl
    ? <img className="catalog-image" src={product.imageUrl} alt="" loading="lazy" onError={() => setFailedUrl(product.imageUrl)} />
    : <span className="catalog-image catalog-image-empty" aria-label="No product image"><ImageOff /></span>;
}

export function ProductTableCell({ product, field, onShowParents }) {
  const child = productRole(product) === 'CHILD';
  if (field === 'name') return <div className="catalog-identity"><ProductImage product={product} /><strong>{product.name}</strong></div>;
  if (field === 'role') return <span className={`catalog-kind ${child ? 'catalog-child' : ''}`}>{child ? 'Child' : 'Parent'}</span>;
  if (field === 'totalPrice') return child
    ? <span className="catalog-muted">Parent price</span>
    : <strong className="catalog-price">{formatPrice(product.totalPrice ?? product.price)}</strong>;
  if (field === 'totalQuantity') return child ? <span className="catalog-muted">—</span> : <span>{product.totalQuantity} pcs</span>;
  if (field === 'parents') return child ? ((product.parents || []).length
    ? <button className="catalog-parent-button" onClick={() => onShowParents(product)} aria-label={`View linked parents for ${product.name}`}><Link2 />{product.parents.length} parents</button>
    : <span className="catalog-muted">No parents</span>) : <span className="catalog-muted">—</span>;
  if (field === 'stockByLocation') return product.locationStocks?.length
    ? <div className="catalog-stock">{product.locationStocks.map(location => <span key={location.locationId}><span>{location.locationName}</span><b>{location.recorded === false ? 'Not entered' : location.stock}</b></span>)}</div>
    : <span className="catalog-muted">No store assigned</span>;
  if (field === 'status') return <span className={`status ${String(product.status).toLowerCase()}`}>{product.status}</span>;
  return product[field] ?? '—';
}

export function LinkedParentsDialog({ product, onClose }) {
  return <div className="overlay" onClick={onClose}>
    <section className="dialog catalog-parent-dialog" role="dialog" aria-modal="true" aria-label={`Linked parents for ${product.name}`} onClick={event => event.stopPropagation()} onKeyDown={event => { if (event.key === 'Escape') onClose(); }}>
      <header><div><h2>Linked parents</h2><p>{product.name}</p></div><button aria-label="Close linked parents" onClick={onClose} autoFocus><X /></button></header>
      <div className="catalog-parent-list">{(product.parents || []).map(parent => <div className="catalog-parent-row" key={parent.id}>
        <div className="catalog-identity"><ProductImage product={parent} /><strong>{parent.name}</strong></div>
        <div className="catalog-parent-amount"><strong>{formatPrice(parent.totalPrice)}</strong><span>{parent.totalQuantity} pieces</span></div>
      </div>)}</div>
      <footer><button className="plain" onClick={onClose}>Close</button></footer>
    </section>
  </div>;
}
