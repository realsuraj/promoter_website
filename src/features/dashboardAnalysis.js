import { businessDateKey, saleDateKey } from '../core/businessTime.js';
import { childProductsFirst, productRole } from './productPricing.js';

const DAY = 86_400_000;
const dayNumber = value => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? time / DAY : NaN;
};
export const dayDate = day => new Date(day * DAY);
const dayKey = day => dayDate(day).toISOString().slice(0, 10);
export const todayKey = businessDateKey;
export const offsetDate = (date, days) => dayKey(dayNumber(date) + days);
export const rangeLength = (from, to) => dayNumber(to) - dayNumber(from) + 1;
export const MAX_REPORT_DAYS = 366;
export const UNASSIGNED = '__unassigned__';

const statusOf = row => String(row.status || '').trim().toUpperCase();
const numeric = value => Number.isFinite(Number(value)) ? Number(value) : 0;
const salesKiosk = sale => sale.locationId || UNASSIGNED;
const totals = () => ({ revenue: 0, orders: 0, units: 0, quantifiedOrders: 0, multiUnitOrders: 0 });
const average = row => row.orders ? row.revenue / row.orders : null;
const salesMetrics = row => ({
  ...row,
  average: average(row),
  multiUnitRate: row.quantifiedOrders ? row.multiUnitOrders / row.quantifiedOrders : null,
});
const withinKiosk = (id, kiosk) => !kiosk || id === kiosk;

function addSale(target, sale) {
  target.revenue += sale.revenue;
  target.orders += 1;
  target.units += sale.units;
  if (sale.units > 0) target.quantifiedOrders++;
  if (sale.units > 1) target.multiUnitOrders++;
}

function namedRow(rows, id, name, detail = '') {
  if (!rows.has(id)) rows.set(id, { id, name, detail, ...totals(), prior: totals() });
  return rows.get(id);
}

export function prepareDashboardSales(sales) {
  return sales.map(sale => {
    const day = dayNumber(saleDateKey(sale));
    const items = Array.isArray(sale.items) ? sale.items : [];
    return {
      day, items,
      locationId: salesKiosk(sale),
      promoterId: sale.promoterId || sale.promoter || UNASSIGNED,
      promoter: sale.promoter || 'Unassigned promoter',
      status: statusOf(sale),
      units: numeric(sale.quantity ?? items.reduce((sum, item) => sum + numeric(item.quantity), 0)),
      revenue: numeric(sale.amount ?? sale.totalAmount),
    };
  });
}

export function reportBuckets({ from, to, grouping }) {
  const start = dayNumber(from);
  const end = dayNumber(to);
  const length = end - start + 1;
  if (!Number.isFinite(length) || length < 1 || length > MAX_REPORT_DAYS) return [];
  const size = Number(grouping) || Math.ceil(length / 10);
  return Array.from({ length: Math.ceil(length / size) }, (_, index) => {
    const first = start + index * size;
    return { first, last: Math.min(first + size - 1, end) };
  });
}

export function analyzeUnitsSold(sales, { kiosk, promoterId, productId, ...period }) {
  const buckets = reportBuckets(period).map(bucket => ({ ...bucket, units: 0 }));
  if (!buckets.length) return buckets;
  const start = buckets[0].first;
  const size = buckets[0].last - start + 1;
  for (const sale of sales) {
    if (sale.status !== 'CONFIRMED' || !withinKiosk(sale.locationId, kiosk) ||
        (promoterId && sale.promoterId !== promoterId) || !Number.isFinite(sale.day)) continue;
    const bucket = buckets[Math.floor((sale.day - start) / size)];
    if (!bucket || sale.day > bucket.last) continue;
    if (!productId) {
      bucket.units += sale.units;
      continue;
    }
    for (const item of sale.items) {
      if ((item.productId || item.sku || item.productName || item.name) === productId) bucket.units += numeric(item.quantity);
      for (const child of Array.isArray(item.children) ? item.children : []) {
        if ((child.productId || child.sku || child.productName || child.name) === productId) bucket.units += numeric(child.quantity);
      }
    }
  }
  return buckets;
}

export function analyzeProductTrend(sales, { kiosk, promoterId, parentId, ...period }) {
  const buckets = reportBuckets(period).map(bucket => ({ ...bucket, values: new Map() }));
  if (!buckets.length) return buckets;
  const start = buckets[0].first;
  const size = buckets[0].last - start + 1;
  const identity = item => item.productId || item.sku || item.productName || item.name || item.product || 'Unnamed product';
  for (const sale of sales) {
    if (sale.status !== 'CONFIRMED' || !withinKiosk(sale.locationId, kiosk) ||
        (promoterId && sale.promoterId !== promoterId) || !Number.isFinite(sale.day)) continue;
    const bucket = buckets[Math.floor((sale.day - start) / size)];
    if (!bucket || sale.day > bucket.last) continue;
    for (const item of sale.items) {
      if (identity(item) !== parentId) continue;
      const children = Array.isArray(item.children) ? item.children : [];
      const totalPieces = children.reduce((sum, child) => sum + Math.max(0, numeric(child.quantity)), 0);
      const cents = Math.round(numeric(item.totalAmount ?? item.amount ?? numeric(item.unitPrice ?? item.price) * numeric(item.quantity)) * 100);
      let allocated = 0;
      let cumulativePieces = 0;
      const entries = totalPieces > 0 ? children : [item];
      for (const entry of entries) {
        const id = identity(entry);
        const pieces = Math.max(0, numeric(entry.quantity));
        cumulativePieces += pieces;
        // Round cumulative shares so the allocated cents reconcile to the recorded pack price.
        const cumulativeCents = totalPieces > 0 ? Math.round(cents * cumulativePieces / totalPieces) : cents;
        const value = bucket.values.get(id) || { units: 0, revenueCents: 0 };
        value.units += pieces;
        value.revenueCents += cumulativeCents - allocated;
        allocated = cumulativeCents;
        bucket.values.set(id, value);
      }
    }
  }
  return buckets;
}

export function productPerformancePacks(catalog, soldProducts) {
  const parents = new Map();
  const sold = new Map(soldProducts.map(product => [product.id, product]));
  for (const product of catalog) {
    if (productRole(product) !== 'CHILD' && statusOf(product) === 'ACTIVE') {
      parents.set(product.id, { id: product.id, name: product.name, children: new Map() });
    }
  }
  for (const parent of soldProducts) {
    if (!parents.has(parent.id)) parents.set(parent.id, { id: parent.id, name: parent.name, children: new Map() });
    for (const child of parent.children) parents.get(parent.id).children.set(child.id, child);
  }
  for (const child of catalog) {
    if (productRole(child) !== 'CHILD' || statusOf(child) !== 'ACTIVE') continue;
    for (const parentId of child.parentIds || []) {
      const parent = parents.get(parentId);
      if (parent && !parent.children.has(child.id)) parent.children.set(child.id, { id: child.id, name: child.name, detail: child.sku });
    }
  }
  return [...parents.values()].filter(parent => parent.children.size)
    .map(parent => ({ ...parent, children: [...parent.children.values()].sort((a, b) => a.name.localeCompare(b.name)) }))
    .sort((a, b) => (sold.get(b.id)?.units ?? 0) - (sold.get(a.id)?.units ?? 0) || a.name.localeCompare(b.name));
}

export function dashboardLocationScope(locations, sales, attendance, { from, to, kiosk, promoterId, assignedLocationId }) {
  const registered = new Set(locations.map(location => location.id));
  if (!promoterId) return new Set([...registered].filter(id => !kiosk || id === kiosk));
  const first = dayNumber(from);
  const last = dayNumber(to);
  const activity = new Set();
  for (const sale of sales) {
    if (sale.promoterId === promoterId && sale.status === 'CONFIRMED' && sale.day >= first && sale.day <= last) activity.add(sale.locationId);
  }
  for (const row of attendance) {
    const day = dayNumber(row.date);
    if (row.promoterId === promoterId && day >= first && day <= last) activity.add(row.locationId);
  }
  if (!activity.size && to === todayKey() && assignedLocationId) activity.add(assignedLocationId);
  return new Set([...registered].filter(id => activity.has(id) && (!kiosk || id === kiosk)));
}

function addProduct(rows, seen, item, products, hasRevenue, saleDay) {
  const name = item.productName || item.name || item.product || 'Unnamed product';
  const id = item.productId || item.sku || name;
  const product = products.get(id);
  const row = namedRow(rows, id, product?.name || name, product?.sku || item.sku);
  const units = numeric(item.quantity);
  row.lastSold = Math.max(row.lastSold ?? saleDay, saleDay);
  row.units += units;
  if (hasRevenue) row.revenue += numeric(item.totalAmount ?? item.amount ?? numeric(item.unitPrice ?? item.price) * units);
  if (!seen.has(row)) row.orders++;
  seen.add(row);
  return row;
}

export function latestProductSaleDate(sales, { before, kiosk, promoterId }) {
  const cutoff = dayNumber(before);
  if (!Number.isFinite(cutoff)) return null;
  let latest = -Infinity;
  for (const sale of sales) {
    if (sale.status !== 'CONFIRMED' || !sale.items.length || !Number.isFinite(sale.day) || sale.day >= cutoff) continue;
    if (!withinKiosk(sale.locationId, kiosk) || (promoterId && sale.promoterId !== promoterId)) continue;
    latest = Math.max(latest, sale.day);
  }
  return Number.isFinite(latest) ? dayKey(latest) : null;
}

export function analyzeSales(sales, { from, to, kiosk, promoterId, locations, promoters, products, grouping }) {
  const start = dayNumber(from);
  const end = dayNumber(to);
  const length = end - start + 1;
  const ranges = reportBuckets({ from, to, grouping });
  if (!ranges.length) return null;
  const bucketSize = ranges[0].last - start + 1;
  const buckets = ranges.map(({ first, last }) => ({
    first, last, previous: false, total: totals(), daily: new Map(),
  }));
  const priorBuckets = ranges.map(({ first, last }) => ({
    first: first - length, last: last - length, previous: true, total: totals(), daily: new Map(),
  }));
  const previousStart = start - length;
  const current = totals();
  const prior = totals();
  const kioskRows = new Map();
  const promoterRows = new Map();
  const productRows = new Map();
  const variantRows = new Map();
  let undated = 0;
  let missingItems = 0;
  const kioskName = id => id === UNASSIGNED ? 'Unassigned store' : locations.get(id) || id;

  for (const sale of sales) {
    if (!withinKiosk(sale.locationId, kiosk) || (promoterId && sale.promoterId !== promoterId)) continue;
    if (!Number.isFinite(sale.day)) { undated++; continue; }
    if (sale.day < previousStart || sale.day > end) continue;
    const selected = sale.day >= start;
    if (sale.status !== 'CONFIRMED') continue;

    const index = Math.floor((sale.day - (selected ? start : previousStart)) / bucketSize);
    const bucket = (selected ? buckets : priorBuckets)[index];
    addSale(selected ? current : prior, sale);
    addSale(bucket.total, sale);
    const { daily } = bucket;
    if (!daily.has(sale.day)) daily.set(sale.day, totals());
    addSale(daily.get(sale.day), sale);
    const location = kioskName(sale.locationId);
    const kioskRow = namedRow(kioskRows, sale.locationId, location);
    const promoter = promoters.get(sale.promoterId);
    const promoterRow = namedRow(promoterRows, sale.promoterId, promoter?.name || sale.promoter, promoter?.employeeCode);
    addSale(selected ? kioskRow : kioskRow.prior, sale);
    addSale(selected ? promoterRow : promoterRow.prior, sale);
    if (!selected) continue;

    if (!sale.items.length) missingItems++;
    const seenProducts = new Set();
    for (const item of sale.items) {
      const row = addProduct(productRows, seenProducts, item, products, true, sale.day);
      for (const child of Array.isArray(item.children) ? item.children : []) {
        row.children ??= new Map();
        const variant = addProduct(variantRows, seenProducts, child, products, false, sale.day);
        const inPack = addProduct(row.children, seenProducts, child, products, false, sale.day);
        variant.parents ??= new Set();
        variant.parents.add(row.name);
        inPack.revenue = null;
        variant.revenue = null;
      }
    }
  }

  const byRevenue = (a, b) => b.revenue - a.revenue || b.orders - a.orders || b.prior.revenue - a.prior.revenue || a.name.localeCompare(b.name);
  const byUnits = (a, b) => b.units - a.units || byRevenue(a, b);
  return {
    current: salesMetrics(current), prior: salesMetrics(prior),
    previousFrom: dayKey(previousStart), previousTo: dayKey(start - 1),
    buckets, priorBuckets, undated, missingItems,
    kiosks: [...kioskRows.values()].sort(byRevenue).map(row => ({ ...salesMetrics(row), prior: salesMetrics(row.prior) })),
    promoters: [...promoterRows.values()].sort(byRevenue).map(row => ({ ...salesMetrics(row), prior: salesMetrics(row.prior) })),
    products: [...productRows.values()].sort(byUnits).map(row => ({ ...row, children: [...(row.children?.values() || [])].sort(byUnits) })),
    variants: [...variantRows.values()].sort(byUnits).map(row => ({ ...row, parents: [...row.parents].sort() })),
    length,
  };
}

export function analyzeStock(products, kiosk, closing = null, locationIds = null) {
  const historical = closing && new Map(closing.map(row => [JSON.stringify([row.productId, row.locationId]), row.stock]));
  const rows = [];
  const balances = [];
  for (const product of [...products].sort(childProductsFirst)) {
    if (statusOf(product) !== 'ACTIVE') continue;
    for (const site of product.locationStocks || []) {
      if (!withinKiosk(site.locationId, kiosk) || (locationIds && !locationIds.has(site.locationId))) continue;
      const minimum = numeric(site.minimumOverrides?.minimumStock ?? product.minimumStock);
      const current = site.recorded === false || site.stock == null ? null : numeric(site.stock);
      const stock = historical ? historical.get(JSON.stringify([product.id, site.locationId])) ?? null : current;
      const status = stock == null ? 'missing' : stock === 0 ? 'out' : stock <= minimum ? 'low' : 'in';
      const row = { id: `${product.id}/${site.locationId}`, productId: product.id, locationId: site.locationId,
        kiosk: site.locationName, name: product.name, detail: product.sku, stock, current, minimum, status, role: productRole(product) };
      balances.push(row);
      if (status !== 'in') rows.push(row);
    }
  }
  const rank = { out: 0, low: 1, missing: 2 };
  rows.sort((a, b) => childProductsFirst(a, b) || rank[a.status] - rank[b.status] ||
    (b.minimum - b.stock) - (a.minimum - a.stock) || a.name.localeCompare(b.name));
  return { rows, balances, out: rows.filter(row => row.status === 'out').length,
    missing: rows.filter(row => row.status === 'missing').length };
}

export function inventoryProductStock(products, { kiosk, locationIds, closing, officeStocks }) {
  let balances;
  if (officeStocks == null) {
    balances = analyzeStock(products, kiosk, closing, locationIds).balances
      .filter(row => row.stock != null)
      .map(row => ({ ...row, low: row.status === 'out' || row.status === 'low' }));
  } else {
    const office = new Map(officeStocks.map(row => [JSON.stringify([row.productId, row.locationId]), row]));
    balances = products.flatMap(product => {
      const size = numeric(product.unitsPerBox);
      if (statusOf(product) !== 'ACTIVE' || (size <= 0 && productRole(product) !== 'CHILD')) return [];
      return (product.locationStocks || []).flatMap(site => {
        if (!withinKiosk(site.locationId, kiosk) || (locationIds && !locationIds.has(site.locationId))) return [];
        const minimum = numeric(site.minimumOverrides?.backOfficeMinimumStock ?? product.backOfficeMinimumStock);
        const balance = office.get(JSON.stringify([product.id, site.locationId]));
        const stock = BigInt(balance?.boxes ?? 0) * BigInt(size) + BigInt(balance?.pcs ?? balance?.looseMinis ?? 0);
        return [{ id: JSON.stringify([product.id, site.locationId]), productId: product.id, name: product.name,
            detail: product.sku, kiosk: site.locationName, stock, minimum,
          low: stock === 0n || (minimum > 0 && stock <= BigInt(minimum)) }];
      });
    });
  }
  const byProduct = new Map();
  for (const row of balances) {
    if (!byProduct.has(row.productId)) byProduct.set(row.productId,
      { id: row.productId, name: row.name, detail: row.detail, value: 0, low: false, balances: [] });
    const product = byProduct.get(row.productId);
    product.value += Number(row.stock);
    product.low ||= row.low;
    product.balances.push(row);
  }
  return [...byProduct.values()];
}

export function analyzePresence(rows, { kiosk, promoterId, ...period }) {
  const buckets = reportBuckets(period).map(bucket => ({ ...bucket, work: 0, verified: 0, people: new Set(), records: 0 }));
  if (!buckets.length) return null;
  const start = buckets[0].first;
  const size = buckets[0].last - start + 1;
  const people = new Set();
  const promoters = new Map();
  const gpsByPromoter = new Map();
  let work = 0;
  let verified = 0;
  let kioskInSeconds = 0;
  let kioskOutSeconds = 0;
  let belowTarget = 0;
  let endedShifts = 0;
  for (const row of rows) {
    if (!withinKiosk(row.locationId || UNASSIGNED, kiosk) || (promoterId && row.promoterId !== promoterId)) continue;
    const day = dayNumber(row.date);
    const bucket = buckets[Math.floor((day - start) / size)];
    if (!bucket || day > bucket.last) continue;
    const workMinutes = numeric(row.workMinutes);
    const verifiedMinutes = numeric(row.recordedMinutes ?? row.verifiedMinutes);
    const inside = Math.max(0, numeric(row.kioskInSeconds));
    const outside = Math.max(0, numeric(row.kioskOutSeconds));
    bucket.records++;
    bucket.work += workMinutes;
    bucket.verified += verifiedMinutes;
    work += workMinutes;
    verified += verifiedMinutes;
    kioskInSeconds += inside;
    kioskOutSeconds += outside;
    const id = row.promoterId || UNASSIGNED;
    if (!promoters.has(id)) promoters.set(id, {
      id, name: row.promoter || 'Unassigned promoter', detail: row.employeeCode,
      work: 0, verified: 0, kioskInSeconds: 0, kioskOutSeconds: 0, activeShifts: 0, endedShifts: 0, belowTarget: 0,
    });
    const promoter = promoters.get(id);
    promoter.work += workMinutes;
    promoter.verified += verifiedMinutes;
    promoter.kioskInSeconds += inside;
    promoter.kioskOutSeconds += outside;
    const punchSeconds = numeric(row.punchSeconds ?? numeric(row.reportedMinutes) * 60);
    const missing = Math.max(0, punchSeconds - inside - outside);
    if (inside + outside + missing > 0) {
      if (!gpsByPromoter.has(id)) gpsByPromoter.set(id, new Map());
      const samples = gpsByPromoter.get(id);
      const point = samples.get(bucket.first) || { inside: 0, outside: 0, missing: 0 };
      point.inside += inside;
      point.outside += outside;
      point.missing += missing;
      samples.set(bucket.first, point);
    }
    if (workMinutes > 0 || verifiedMinutes > 0) {
      promoter.activeShifts++;
      if (row.promoterId) {
        bucket.people.add(id);
        people.add(id);
      }
    }
    const target = numeric(row.expectedMinutes);
    if (row.shiftEnded && target > 0) {
      promoter.endedShifts++;
      endedShifts++;
      if (target > verifiedMinutes) {
        promoter.belowTarget++;
        belowTarget++;
      }
    }
  }
  return {
    recorded: people.size, work, verified, kioskInSeconds, kioskOutSeconds, belowTarget, endedShifts,
    promoters: [...promoters.values()],
    gpsByPromoter,
    buckets: buckets.map(bucket => ({ ...bucket, people: bucket.people.size })),
  };
}

export function shareBreakdown(rows, limit = 5, ascending = false) {
  const ranked = rows.filter(row => Number.isFinite(row.value) && row.value > 0)
    .sort((a, b) => (ascending ? a.value - b.value : b.value - a.value) || a.name.localeCompare(b.name));
  const total = ranked.reduce((sum, row) => sum + row.value, 0);
  const remainder = ranked.length > limit + 1 ? ranked.slice(limit) : [];
  const visible = remainder.length ? [
    ...ranked.slice(0, limit),
    { id: null, name: `Other (${remainder.length})`, value: remainder.reduce((sum, row) => sum + row.value, 0), members: remainder },
  ] : ranked;
  let offset = 0;
  const slices = visible.map(row => {
    const share = row.value / total;
    const slice = { ...row, share, offset };
    offset += share;
    return slice;
  });
  return { total, slices };
}

export function analyzeStockHistory(history, period) {
  const days = new Map(history.days.map(row => [dayNumber(row.date), row]));
  let balance = history.opening;
  return reportBuckets(period).map(bucket => {
    let open = balance;
    let low = balance;
    let high = balance;
    let firstObserved = null;
    for (let day = bucket.first; day <= bucket.last; day++) {
      const row = days.get(day);
      if (!row) continue;
      if (open == null) {
        open = row.first;
        firstObserved = day;
      }
      low = Math.min(low ?? row.low, row.low);
      high = Math.max(high ?? row.high, row.high);
      balance = row.close;
    }
    return { ...bucket, open, low, high, close: balance, firstObserved };
  });
}
