import React, { useEffect, useRef, useState } from 'react';
import { Package, X } from 'lucide-react';
import { saleDisplayDate, saleTimeKey } from '../core/businessTime.js';

const money = new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2,
});
export const saleAmount = value => value == null || value === '' ? '—' : money.format(value);

export function SalesProductThumb({ product, child = false }) {
  const imageUrl = product?.imageUrl || '';
  const [failedUrl, setFailedUrl] = useState('');
  const className = `sales-product-thumb${child ? ' sales-child-thumb' : ''}`;
  return imageUrl && failedUrl !== imageUrl
    ? <img className={className} src={imageUrl} alt="" loading="lazy" onError={() => setFailedUrl(imageUrl)} />
    : <span className={`${className} sales-product-placeholder`} aria-hidden="true"><Package /></span>;
}

export default function SaleDetailsDialog({ sale, productsById, onClose }) {
  const dialog = useRef(null);
  useEffect(() => { dialog.current.showModal(); }, []);
  const fields = [
    ['Order no.', sale.orderNumber || sale.transactionId],
    ['Promoter', sale.promoter],
    ['Store name', sale.location],
    ['Date (IST)', saleDisplayDate(sale)],
    ['Time (IST)', saleTimeKey(sale)],
    ['Status', sale.status?.replaceAll('_', ' ')],
    ['Quantity', sale.quantity],
    ['Amount', saleAmount(sale.amount ?? sale.totalAmount)],
  ];

  return <dialog ref={dialog} className="dialog sale-details-dialog" aria-labelledby="sale-details-title" onClose={onClose}>
    <header>
      <h2 id="sale-details-title">Sale details</h2>
      <button type="button" aria-label="Close" autoFocus onClick={() => dialog.current.close()}><X /></button>
    </header>
    <div className="sale-details-body">
      <dl className="sale-details-summary">{fields.map(([label, value]) =>
        <div key={label}><dt>{label}</dt><dd>{value === '' || value == null ? '—' : value}</dd></div>)}</dl>
      <section aria-labelledby="sale-items-title">
        <h3 id="sale-items-title">Products and pack contents</h3>
        {!!sale.items?.length ? <ul className="sale-details-items">{sale.items.map((item, index) =>
          <li key={item.itemId || index}>
            <div className="sales-pack-main">
              <SalesProductThumb product={productsById[item.productId]} />
              <div><strong>{item.productName || item.name || 'Product'}</strong>{item.sku && <small>{item.sku}</small>}</div>
            </div>
            <dl className="sale-line-totals">
              <div><dt>Quantity</dt><dd>{item.quantity ?? '—'}</dd></div>
              <div><dt>Unit price</dt><dd>{saleAmount(item.unitPrice)}</dd></div>
              <div><dt>Line amount</dt><dd>{saleAmount(item.totalAmount)}</dd></div>
            </dl>
            {!!item.children?.length && <>
              <h4>Child products</h4>
              <ul className="sales-child-list">{item.children.map((child, childIndex) =>
                <li key={childIndex}>
                  <SalesProductThumb product={productsById[child.productId]} child />
                  <div>{child.productName || child.name || 'Child product'}{child.sku && <small>{child.sku}</small>}</div>
                  <span className="sale-child-quantity">{child.quantity ?? '—'} pcs</span>
                </li>)}</ul>
            </>}
          </li>)}</ul> : <p>{sale.product || 'No product lines recorded.'}</p>}
      </section>
    </div>
    <footer><button type="button" className="plain" onClick={() => dialog.current.close()}>Close</button></footer>
  </dialog>;
}
