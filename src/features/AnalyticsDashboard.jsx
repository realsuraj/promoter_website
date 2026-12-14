import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Award, Boxes, CalendarDays, CircleDollarSign, Package, RefreshCw, ShoppingBag, Users } from 'lucide-react';
import { repository } from '../core/api.js';

const money = value => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(value || 0);
const number = value => new Intl.NumberFormat('en-IN').format(value || 0);
const isConfirmed = sale => String(sale.status || '').toLowerCase() === 'confirmed';
const chartDate = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const chartWeekday = new Intl.DateTimeFormat('en-IN', { weekday: 'short', timeZone: 'UTC' });
const chartMoney = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', notation: 'compact', maximumFractionDigits: 1 });

function SalesTrend({ sales, loading }) {
  const days = useMemo(() => {
    const totals = new Map();
    let latestDate = '';
    for (const sale of sales) {
      const day = String(sale.date || sale.createdAt || '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(day))) continue;
      totals.set(day, (totals.get(day) || 0) + (Number(sale.amount ?? sale.totalAmount) || 0));
      if (day > latestDate) latestDate = day;
    }
    if (!latestDate) return [];
    const end = Date.parse(latestDate);
    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(end - (6 - index) * 86_400_000);
      const key = date.toISOString().slice(0, 10);
      return { date, key, total: totals.get(key) || 0 };
    });
  }, [sales]);
  const high = Math.max(0, ...days.map(day => day.total));
  const low = Math.min(0, ...days.map(day => day.total));
  const span = high - low || 1;

  return <section className="panel analytics-panel trend-panel">
    <div className="section-heading">
      <div><h2>Sales activity</h2><p>Daily revenue from confirmed orders</p></div>
      {!loading && days.length > 0 && <span className="trend-period">
        <CalendarDays size={15} aria-hidden="true" />
        {chartDate.formatRange(days[0].date, days.at(-1).date)}
      </span>}
    </div>
    {loading ? <div className="analytics-empty">Loading sales activity…</div> :
      days.length ? <div className="trend-chart" role="img" aria-label={days.map(day => `${chartDate.format(day.date)}: ${money(day.total)}`).join(', ')}>
        <div className="trend-scale" aria-hidden="true">
          {[high, (high + low) / 2, low].map((value, index) => <span key={index}>{high === low && index < 2 ? '' : chartMoney.format(value)}</span>)}
        </div>
        <div className="trend-days" aria-hidden="true">
          {days.map(({ date, key, total }) => <div className="trend-day" key={key} title={`${chartDate.format(date)} · ${money(total)}`}>
            <div className="trend-track"><span className="trend-bar" style={{
              height: `${Math.abs(total) / span * 100}%`,
              bottom: `${(Math.min(0, total) - low) / span * 100}%`,
            }} /></div>
            <span>{chartWeekday.format(date)}</span>
          </div>)}
        </div>
      </div> : <div className="analytics-empty"><ShoppingBag /><strong>No dated sales yet</strong><span>Daily revenue appears when confirmed sales have a date.</span></div>}
  </section>;
}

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
        repository('sales').list(),
        repository('promoters').list(),
        repository('products').list(),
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
    { label: 'Sales revenue', value: money(stats.revenue), icon: CircleDollarSign, tint: 'mint' },
    { label: 'Completed orders', value: number(stats.orders), icon: ShoppingBag, tint: 'sky' },
    { label: 'Items sold', value: number(stats.units), icon: Boxes, tint: 'lilac' },
    { label: 'Active promoters', value: number(stats.activePromoters), note: `${number(data.promoters.length)} total promoters`, icon: Users, tint: 'gold' },
  ];

  return <div className="analytics">
    <div className="pagehead dashboard-heading">
      <div><h1>Dashboard</h1><p>Sales and promoter performance across your kiosks</p></div>
      <button className="plain dashboard-refresh" onClick={load} disabled={loading}><RefreshCw className={loading ? 'spin' : ''} />Refresh</button>
    </div>
    {error && <div className="error" role="alert">{error}</div>}
    <div className="stat-grid">{cards.map(({ label, value, note, icon: Icon, tint }) =>
      <section className={`panel stat-card ${tint}`} key={label}>
        <div className="stat-head"><span>{label}</span><span className="stat-icon"><Icon aria-hidden="true" /></span></div>
        <strong>{loading ? '—' : value}</strong>
        {note && <small>{note}</small>}
      </section>)}
    </div>
    <div className="analytics-grid">
      <SalesTrend sales={stats.sales} loading={loading} />
      <section className="panel analytics-panel product-panel">
        <div className="section-heading">
          <div><h2>Top selling products</h2><p>Ranked by units sold</p></div>
          <span className="heading-icon"><Package aria-hidden="true" /></span>
        </div>
        {loading ? <div className="analytics-empty">Loading product performance…</div> : stats.products.length ?
          <ol className="product-rankings">{stats.products.map((product, index) => <li className="product-ranking" key={product.name}>
            <span className={`rank-number rank-${index + 1}`}>{index + 1}</span>
            <div className="product-meta">
              <strong title={product.name}>{product.name}</strong>
              <div className="bar-track"><span className={`bar-fill bar-${index + 1}`} style={{ width: `${Math.max(5, product.units / maxProduct * 100)}%` }} /></div>
              <small>{number(product.orders)} {product.orders === 1 ? 'sale' : 'sales'} recorded</small>
            </div>
            <b>{number(product.units)} <small>{product.units === 1 ? 'unit' : 'units'}</small></b>
          </li>)}</ol> : <div className="analytics-empty"><Package /><strong>No product sales yet</strong><span>Product rankings appear after confirmed sales are recorded.</span></div>}
      </section>
      <section className="panel analytics-panel recent-panel">
        <div className="section-heading">
          <div><h2>Recent confirmed sales</h2></div>
          <a href="#sales" className="section-link">All sales <ArrowUpRight size={15} aria-hidden="true" /></a>
        </div>
        {loading ? <div className="analytics-empty">Loading recent sales…</div> : lastSales.length ?
          <div className="tablewrap"><table className="recent-table">
            <thead><tr><th>Order</th><th>Promoter</th><th>Product</th><th>Date</th><th>Items</th><th className="number-cell">Amount</th></tr></thead>
            <tbody>{lastSales.map(sale => {
              const order = sale.orderNumber || sale.transactionId || '—';
              const promoter = sale.promoter || '—';
              const product = sale.product || sale.items?.map(item => item.productName || item.name).join(', ') || '—';
              const date = sale.date || (sale.createdAt ? String(sale.createdAt).slice(0, 10) : '—');
              const amount = money(Number(sale.amount ?? sale.totalAmount) || 0);
              return <tr key={sale.id || sale.orderNumber}>
                <td title={order}>{order}</td>
                <td title={promoter}>{promoter}</td>
                <td title={product}>{product}</td>
                <td title={date}>{date}</td>
                <td>{number(Number(sale.quantity) || (sale.items || []).reduce((sum, item) => sum + (Number(item.quantity) || 0), 0))}</td>
                <td className="number-cell" title={amount}>{amount}</td>
              </tr>;
            })}</tbody>
          </table></div> : <div className="analytics-empty compact-empty"><ShoppingBag /><span>Confirmed sales will show here.</span></div>}
      </section>
      <section className="panel analytics-panel leader-panel">
        <div className="section-heading">
          <div><h2>Top promoters</h2><p>Ranked by confirmed sales revenue</p></div>
          <span className="heading-icon"><Award aria-hidden="true" /></span>
        </div>
        {loading ? <div className="analytics-empty">Loading sales performance…</div> : stats.promoters.length ?
          <ol className="leader-list">{stats.promoters.slice(0, 4).map((promoter, index) => <li className="leader-row" key={promoter.name}>
            <span className="rank-number">{index + 1}</span>
            <div className="leader-name">
              <strong title={promoter.name}>{promoter.name}</strong>
              <small>{number(promoter.orders)} {promoter.orders === 1 ? 'order' : 'orders'} · {number(promoter.units)} {promoter.units === 1 ? 'item' : 'items'}</small>
            </div>
            <b>{money(promoter.revenue)}</b>
          </li>)}</ol> : <div className="analytics-empty"><Users /><strong>No confirmed sales yet</strong><span>Promoter rankings appear here after sales are recorded.</span></div>}
      </section>
    </div>
    {!loading && stats.sales.length > 0 && <div className="analytics-footnote">Revenue, orders and item totals reflect confirmed sales.</div>}
    {!loading && !data.products.length && <div className="analytics-footnote"><Package size={14} /> No products are configured yet.</div>}
  </div>;
}
