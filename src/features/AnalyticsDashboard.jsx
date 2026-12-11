import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, ArrowDownRight, ArrowUpRight, Award, Boxes, CircleDollarSign, Package, RefreshCw, ShoppingBag, Users } from 'lucide-react';
import { repository } from '../core/api.js';
import { modules } from './modules.js';

const money = value => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(value || 0);
const number = value => new Intl.NumberFormat('en-IN').format(value || 0);
const isConfirmed = sale => String(sale.status || '').toLowerCase() === 'confirmed';

function salesItems(sale) {
  if (Array.isArray(sale.items) && sale.items.length) return sale.items.map(item => ({
    name: item.productName || item.name || item.product || 'Unknown product',
    quantity: Number(item.quantity) || 0,
    revenue: Number(item.totalAmount ?? item.amount ?? (Number(item.unitPrice || item.price || 0) * Number(item.quantity || 0))) || 0,
  }));
  const names = String(sale.product || '').split(',').map(name => name.trim()).filter(Boolean);
  if (names.length === 1) return [{ name: names[0], quantity: Number(sale.quantity) || 0, revenue: Number(sale.amount) || 0 }];
  return names.map(name => ({ name, quantity: 1, revenue: 0 }));
}

export default function AnalyticsDashboard({ revision }) {
  const [data, setData] = useState({ sales: [], promoters: [], products: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [sales, promoters, products] = await Promise.all([
        repository('sales', modules.sales.seed).list(),
        repository('promoters', modules.promoters.seed).list(),
        repository('products', modules.products.seed).list(),
      ]);
      setData({ sales, promoters, products });
    } catch (failure) { setError(failure.message || 'Unable to load dashboard data.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load, revision]);
  useEffect(() => {
    window.addEventListener('kiosk-records-changed', load);
    return () => window.removeEventListener('kiosk-records-changed', load);
  }, [load]);

  const stats = useMemo(() => {
    const sales = data.sales.filter(isConfirmed);
    const promoterTotals = new Map();
    const productTotals = new Map();
    let revenue = 0, units = 0;
    sales.forEach(sale => {
      const amount = Number(sale.amount ?? sale.totalAmount) || 0;
      const quantity = Number(sale.quantity) || (Array.isArray(sale.items) ? sale.items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0) : 0);
      revenue += amount; units += quantity;
      const promoter = sale.promoter || 'Unassigned';
      const promoterRow = promoterTotals.get(promoter) || { name: promoter, revenue: 0, units: 0, orders: 0 };
      promoterRow.revenue += amount; promoterRow.units += quantity; promoterRow.orders += 1; promoterTotals.set(promoter, promoterRow);
      salesItems(sale).forEach(item => {
        const productRow = productTotals.get(item.name) || { name: item.name, units: 0, revenue: 0, orders: 0 };
        productRow.units += item.quantity; productRow.revenue += item.revenue; productRow.orders += 1; productTotals.set(item.name, productRow);
      });
    });
    return {
      sales, revenue, units, orders: sales.length,
      promoters: [...promoterTotals.values()].sort((a, b) => b.revenue - a.revenue || b.units - a.units),
      products: [...productTotals.values()].sort((a, b) => b.units - a.units || b.orders - a.orders).slice(0, 3),
      activePromoters: data.promoters.filter(row => String(row.status || '').toLowerCase() === 'active').length,
    };
  }, [data]);

  const maxProduct = stats.products[0]?.units || 1;
  const lastSales = stats.sales.slice(0, 5);
  const cards = [
    { label: 'Sales revenue', value: money(stats.revenue), note: 'From confirmed sales', icon: CircleDollarSign, tint: 'blue' },
    { label: 'Completed orders', value: number(stats.orders), note: 'Confirmed transactions', icon: ShoppingBag, tint: 'green' },
    { label: 'Items sold', value: number(stats.units), note: 'Units across all sales', icon: Boxes, tint: 'violet' },
    { label: 'Active promoters', value: number(stats.activePromoters), note: `${number(data.promoters.length)} total promoters`, icon: Users, tint: 'orange' },
  ];

  return <div className="analytics">
    <div className="dashboard-heading"><div><div className="eyebrow"><Activity size={15} /> BUSINESS OVERVIEW</div><h1>Dashboard</h1><p>Sales performance across your kiosks and promoter team.</p></div><button className="plain dashboard-refresh" onClick={load} disabled={loading}><RefreshCw className={loading ? 'spin' : ''} />Refresh</button></div>
    {error && <div className="error" role="alert">{error}</div>}
    <div className="stat-grid">{cards.map(({ label, value, note, icon: Icon, tint }) => <section className="stat-card panel" key={label}><span className={`stat-icon ${tint}`}><Icon /></span><div className="stat-copy"><span>{label}</span><strong>{loading ? '—' : value}</strong><small>{note}</small></div></section>)}</div>
    <div className="analytics-grid">
      <section className="panel analytics-panel leader-panel"><div className="section-heading"><div><h2>Top promoter</h2><p>Ranked by confirmed sales revenue</p></div><span className="heading-icon gold"><Award /></span></div>
        {loading ? <div className="analytics-empty">Loading sales performance…</div> : stats.promoters.length ? <><div className="leader-highlight"><span className="leader-medal">1</span><div className="leader-name"><strong>{stats.promoters[0].name}</strong><small>{number(stats.promoters[0].orders)} confirmed {stats.promoters[0].orders === 1 ? 'order' : 'orders'} · {number(stats.promoters[0].units)} items sold</small></div><b>{money(stats.promoters[0].revenue)}</b></div><div className="leader-list">{stats.promoters.slice(1, 4).map((promoter, index) => <div className="leader-row" key={promoter.name}><span>{index + 2}</span><strong>{promoter.name}</strong><small>{number(promoter.units)} items</small><b>{money(promoter.revenue)}</b></div>)}</div></> : <div className="analytics-empty"><Users /><strong>No confirmed sales yet</strong><span>Promoter rankings appear here after sales are recorded.</span></div>}
      </section>
      <section className="panel analytics-panel product-panel"><div className="section-heading"><div><h2>Top 3 selling products</h2><p>Ranked by units sold</p></div><span className="heading-icon purple"><Package /></span></div>
        {loading ? <div className="analytics-empty">Loading product performance…</div> : stats.products.length ? <div className="product-rankings">{stats.products.map((product, index) => <div className="product-ranking" key={product.name}><div className="product-meta"><span className={`rank-number rank-${index + 1}`}>{index + 1}</span><strong title={product.name}>{product.name}</strong><b>{number(product.units)} <small>units</small></b></div><div className="bar-track"><span className={`bar-fill bar-${index + 1}`} style={{ width: `${Math.max(5, (product.units / maxProduct) * 100)}%` }} /></div><small className="product-sales">{number(product.orders)} {product.orders === 1 ? 'sale' : 'sales'} recorded</small></div>)}</div> : <div className="analytics-empty"><Package /><strong>No product sales yet</strong><span>Product rankings appear after confirmed sales are recorded.</span></div>}
      </section>
    </div>
    <section className="panel analytics-panel recent-panel"><div className="section-heading"><div><h2>Recent confirmed sales</h2><p>Latest transactions recorded in the system</p></div><span className="heading-icon blue"><ArrowUpRight /></span></div>
      {loading ? <div className="analytics-empty">Loading recent sales…</div> : lastSales.length ? <div className="tablewrap"><table className="recent-table"><thead><tr><th>Order</th><th>Promoter</th><th>Product</th><th>Date</th><th>Items</th><th className="number-cell">Amount</th></tr></thead><tbody>{lastSales.map(sale => <tr key={sale.id || sale.orderNumber}><td>{sale.orderNumber || sale.transactionId || '—'}</td><td>{sale.promoter || '—'}</td><td>{sale.product || sale.items?.map(item => item.productName || item.name).join(', ') || '—'}</td><td>{sale.date || (sale.createdAt ? String(sale.createdAt).slice(0, 10) : '—')}</td><td>{number(Number(sale.quantity) || (sale.items || []).reduce((sum, item) => sum + (Number(item.quantity) || 0), 0))}</td><td className="number-cell">{money(Number(sale.amount ?? sale.totalAmount) || 0)}</td></tr>)}</tbody></table></div> : <div className="analytics-empty compact-empty"><ShoppingBag /><span>Confirmed sales will show here.</span></div>}
    </section>
    {!loading && stats.sales.length > 0 && <div className="analytics-footnote"><ArrowDownRight size={14} /> Analytics include confirmed sales only. Pending and cancelled records are excluded.</div>}
    {!loading && !data.products.length && <div className="analytics-footnote"><Package size={14} /> No products are configured yet.</div>}
  </div>;
}
