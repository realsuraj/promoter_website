const DAY = 86_400_000;
const businessDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });
const dayNumber = value => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? time / DAY : NaN;
};
export const dayDate = day => new Date(day * DAY);
const dayKey = day => dayDate(day).toISOString().slice(0, 10);
export const todayKey = () => businessDate.format(new Date());
export const offsetDate = (date, days) => dayKey(dayNumber(date) + days);
export const UNASSIGNED = '__unassigned__';

const statusOf = row => String(row.status || '').trim().toUpperCase();
const numeric = value => Number.isFinite(Number(value)) ? Number(value) : 0;
const salesKiosk = sale => sale.locationId || UNASSIGNED;
const totals = () => ({ revenue: 0, orders: 0, units: 0 });
const average = row => row.orders ? row.revenue / row.orders : null;
const withinKiosk = (id, kiosk) => !kiosk || id === kiosk;

function addSale(target, sale) {
  target.revenue += sale.revenue;
  target.orders += 1;
  target.units += sale.units;
}

function namedRow(rows, id, name, detail = '') {
  if (!rows.has(id)) rows.set(id, { id, name, detail, ...totals(), prior: totals() });
  return rows.get(id);
}

export function prepareDashboardSales(sales) {
  return sales.map(sale => {
    const timestamp = sale.createdAt?.length > 10 ? Date.parse(sale.createdAt) : NaN;
    const day = dayNumber(Number.isFinite(timestamp) ? businessDate.format(timestamp) : (sale.date || sale.createdAt || ''));
    const items = Array.isArray(sale.items) ? sale.items : [];
    return {
      id: sale.id || sale.orderNumber || sale.transactionId,
      order: sale.orderNumber || sale.transactionId,
      day, timestamp, items,
      locationId: salesKiosk(sale),
      promoterId: sale.promoterId || sale.promoter || UNASSIGNED,
      promoter: sale.promoter || 'Unassigned promoter',
      status: statusOf(sale),
      product: sale.product || items.map(item => item.productName || item.name).filter(Boolean).join(', '),
      units: numeric(sale.quantity ?? items.reduce((sum, item) => sum + numeric(item.quantity), 0)),
      revenue: numeric(sale.amount ?? sale.totalAmount),
    };
  });
}

export function analyzeSales(sales, { from, to, kiosk, locations, promoters, products }) {
  const start = dayNumber(from);
  const end = dayNumber(to);
  const length = end - start + 1;
  if (!Number.isFinite(length) || length < 1) return null;

  const bucketSize = Math.ceil(length / 10);
  const previousStart = start - length;
  const buckets = Array.from({ length: Math.ceil(length / bucketSize) }, (_, index) => {
    const first = start + index * bucketSize;
    return { first, last: Math.min(first + bucketSize - 1, end), current: totals(), prior: totals() };
  });
  const current = totals();
  const prior = totals();
  const kioskRows = new Map();
  const promoterRows = new Map();
  const productRows = new Map();
  const statuses = new Map();
  const days = new Map();
  const recent = [];
  let undated = 0;
  let missingItems = 0;
  const kioskName = id => id === UNASSIGNED ? 'Unassigned kiosk' : locations.get(id) || id;

  for (const sale of sales) {
    if (!withinKiosk(sale.locationId, kiosk)) continue;
    if (!Number.isFinite(sale.day)) { undated++; continue; }
    if (sale.day < previousStart || sale.day > end) continue;
    const selected = sale.day >= start;
    if (selected) statuses.set(sale.status, (statuses.get(sale.status) || 0) + 1);
    if (sale.status !== 'CONFIRMED') continue;

    const bucket = buckets[Math.floor((sale.day - (selected ? start : previousStart)) / bucketSize)];
    addSale(selected ? current : prior, sale);
    addSale(selected ? bucket.current : bucket.prior, sale);
    const location = kioskName(sale.locationId);
    const kioskRow = namedRow(kioskRows, sale.locationId, location);
    const promoter = promoters.get(sale.promoterId);
    const promoterRow = namedRow(promoterRows, sale.promoterId, promoter?.name || sale.promoter, promoter?.employeeCode);
    addSale(selected ? kioskRow : kioskRow.prior, sale);
    addSale(selected ? promoterRow : promoterRow.prior, sale);
    if (!selected) continue;

    days.set(sale.day, (days.get(sale.day) || 0) + sale.revenue);
    recent.push({ ...sale, location });
    if (!sale.items.length) missingItems++;
    const seenProducts = new Set();
    for (const item of sale.items) {
      const name = item.productName || item.name || item.product || 'Unnamed product';
      const id = item.productId || item.sku || name;
      const product = products.get(id);
      const row = namedRow(productRows, id, product?.name || name, product?.sku || item.sku);
      const units = numeric(item.quantity);
      row.units += units;
      row.revenue += numeric(item.totalAmount ?? item.amount ?? numeric(item.unitPrice ?? item.price) * units);
      if (!seenProducts.has(id)) row.orders++;
      seenProducts.add(id);
    }
  }

  const byRevenue = (a, b) => b.revenue - a.revenue || b.orders - a.orders || b.prior.revenue - a.prior.revenue || a.name.localeCompare(b.name);
  return {
    current: { ...current, average: average(current) }, prior: { ...prior, average: average(prior) },
    previousFrom: dayKey(previousStart), previousTo: dayKey(start - 1),
    buckets, statuses, undated, missingItems,
    kiosks: [...kioskRows.values()].sort(byRevenue),
    promoters: [...promoterRows.values()].sort(byRevenue),
    products: [...productRows.values()].sort((a, b) => b.units - a.units || byRevenue(a, b)),
    recent: recent.sort((a, b) => b.day - a.day || (b.timestamp || 0) - (a.timestamp || 0)).slice(0, 8),
    peak: [...days.entries()].sort(([dayA, revenueA], [dayB, revenueB]) => revenueB - revenueA || dayB - dayA)[0],
    sellingDays: days.size, length,
  };
}

export function analyzeStock(products, kiosk) {
  const rows = [];
  for (const product of products) {
    if (statusOf(product) !== 'ACTIVE') continue;
    const minimum = numeric(product.minimumStock);
    for (const site of product.locationStocks || []) {
      if (!withinKiosk(site.locationId, kiosk) || site.stock == null) continue;
      const stock = numeric(site.stock);
      if (stock > 0 && stock >= minimum) continue;
      rows.push({ id: `${product.id}/${site.locationId}`, name: product.name, kiosk: site.locationName, stock, minimum });
    }
  }
  rows.sort((a, b) => Number(a.stock > 0) - Number(b.stock > 0) || (b.minimum - b.stock) - (a.minimum - a.stock) || a.name.localeCompare(b.name));
  return { rows, out: rows.filter(row => row.stock === 0).length };
}

export function analyzePresence(rows, promoters, kiosk) {
  const scoped = rows.filter(row => withinKiosk(row.locationId || UNASSIGNED, kiosk));
  return {
    recorded: new Set(scoped.map(row => row.promoterId)).size,
    active: promoters?.filter(row => statusOf(row) === 'ACTIVE' && withinKiosk(row.locationId || UNASSIGNED, kiosk)).length,
    minutes: scoped.reduce((sum, row) => sum + numeric(row.recordedMinutes ?? row.verifiedMinutes), 0),
    belowTarget: scoped.filter(row => row.shiftEnded && numeric(row.expectedMinutes) > 0 && numeric(row.recordedMinutes ?? row.verifiedMinutes) < numeric(row.expectedMinutes)).length,
  };
}
