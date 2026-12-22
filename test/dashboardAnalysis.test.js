import assert from 'node:assert/strict';
import test from 'node:test';
import { saleDateKey, saleTimeKey } from '../src/core/businessTime.js';
import { analyzePresence, analyzeSales, analyzeStock, analyzeStockHistory, analyzeUnitsSold, analyzeProductTrend, productPerformancePacks, dashboardLocationScope, inventoryProductStock, dayDate, latestProductSaleDate, offsetDate, prepareDashboardSales, rangeLength, shareBreakdown } from '../src/features/dashboardAnalysis.js';

test('stock chart legend can rank location balances from lowest to highest', () => {
  const rows = [
    { id: 'pack/a', name: 'Pack', detail: 'Kiosk A', value: 30 },
    { id: 'pack/b', name: 'Pack', detail: 'Kiosk B', value: 2 },
    { id: 'mini/a', name: 'Mini', detail: 'Kiosk A', value: 5 },
  ];
  const { slices } = shareBreakdown(rows, undefined, true);
  assert.deepEqual(slices.map(row => [row.id, row.value]), [['pack/b', 2], ['mini/a', 5], ['pack/a', 30]]);
});

test('inventory pie totals available quantity and identifies low stock and recorded zeros', () => {
  const products = [{ id: 'p', name: 'Mini', role: 'CHILD', status: 'Active', unitsPerBox: 10,
    minimumStock: 5, backOfficeMinimumStock: 15, locationStocks: [
      { locationId: 'a', stock: 4 }, { locationId: 'b', stock: 0, recorded: false }, { locationId: 'c', stock: 6 },
      { locationId: 'd', stock: 3 }, { locationId: 'e', stock: 0, recorded: true },
    ] }];
  const [total] = inventoryProductStock(products, {});
  assert.equal(total.value, 13);
  assert.equal(total.low, true);
  assert.equal(inventoryProductStock(products, { kiosk: 'e' })[0].value, 0);
  assert.equal(inventoryProductStock(products, { kiosk: 'b' }).length, 0);
  const [withoutMinimum] = inventoryProductStock([{ ...products[0], minimumStock: 0 }], { kiosk: 'c' });
  assert.equal(withoutMinimum.value, 6);
  assert.equal(withoutMinimum.low, false);
  const officeStocks = [{ productId: 'p', locationId: 'a', boxes: 1, pcs: 5 },
    { productId: 'p', locationId: 'b', boxes: 1, pcs: 6 }];
  const [office] = inventoryProductStock(products, { officeStocks, locationIds: new Set(['a', 'b']) });
  assert.equal(office.value, 31);
  assert.equal(office.low, true);
  assert.equal(office.balances[0].stock, 15n);
});

test('location stock minimums override defaults independently in each stock area', () => {
  const products = [{ id: 'pack', name: 'Pack', status: 'Active', unitsPerBox: 10,
    minimumStock: 10, backOfficeMinimumStock: 8, locationStocks: [
      { locationId: 'a', stock: 9, minimumOverrides: { minimumStock: 0, backOfficeMinimumStock: 10 } },
      { locationId: 'b', stock: 9 },
    ] }];
  const officeStocks = ['a', 'b'].map(locationId => ({ locationId, productId: 'pack', pcs: 9 }));
  assert.deepEqual(analyzeStock(products).balances.map(row => [row.minimum, row.status]), [[0, 'in'], [10, 'low']]);
  assert.equal(inventoryProductStock(products, { kiosk: 'a', officeStocks })[0].low, true);
  assert.equal(inventoryProductStock(products, { kiosk: 'b', officeStocks })[0].low, false);
});

test('stock lists show child products before parent products', () => {
  const products = [
    { id: 'parent', name: 'Assorted pack', status: 'Active', role: 'PARENT', locationStocks: [{ locationId: 'a', stock: 0 }] },
    { id: 'child', name: 'Vanilla mini', status: 'Active', role: 'CHILD', minimumStock: 5, locationStocks: [{ locationId: 'a', stock: 2 }] },
  ];
  const stock = analyzeStock(products, 'a');
  assert.deepEqual(stock.balances.map(row => row.productId), ['child', 'parent']);
  assert.deepEqual(stock.rows.map(row => row.productId), ['child', 'parent']);
});

test('stock watch distinguishes missing balances, zero and the minimum at each cutoff', () => {
  const products = [{ id: 'p', name: 'Pack', status: 'Active', minimumStock: 5, locationStocks: [
    { locationId: 'a', stock: 0, recorded: false }, { locationId: 'b', stock: 0, recorded: true },
    { locationId: 'c', stock: 5 }, { locationId: 'd', stock: 6 },
  ] }];
  const today = analyzeStock(products, '');
  assert.deepEqual(today.balances.map(r => r.status), ['missing', 'out', 'low', 'in']);
  assert.deepEqual([today.out, today.missing, today.rows.length], [1, 1, 3]);
  const past = analyzeStock(products, '', [
    { productId: 'p', locationId: 'a', stock: 7 }, { productId: 'p', locationId: 'd', stock: 0 },
  ]);
  assert.deepEqual(past.balances.map(r => r.stock), [7, null, null, 0]);
  assert.deepEqual(past.balances.map(r => r.current), [null, 0, 5, 6]);
  assert.equal(analyzeStock(products, 'b', []).missing, 1);
});

const period = { from: '2026-12-17', to: '2026-12-18', grouping: '1' };
const maps = { locations: new Map(), promoters: new Map(), products: new Map() };
const pack = (id, pieces) => ({
  productId: id, productName: id, quantity: 1, totalAmount: 100,
  children: [{ productId: 'mini', productName: 'Mini', quantity: pieces }],
});
const sale = (id, createdAt, items) => ({
  id, createdAt, items, status: 'CONFIRMED', promoterId: 'p', locationId: 'k',
  amount: items.reduce((sum, item) => sum + item.totalAmount, 0),
});

test('units sold trend uses confirmed sales and filters kiosk, promoter and pack children', () => {
  const first = sale('first', '2026-12-17T09:00:00Z', [pack('box', 3)]);
  const second = sale('second', '2026-12-18T09:00:00Z', [pack('box', 5)]);
  const rows = prepareDashboardSales([first, second, { ...second, locationId: 'other' },
    { ...second, promoterId: 'other' }, { ...first, status: 'PENDING' }]);
  const scope = { ...period, kiosk: 'k', promoterId: 'p' };
  assert.deepEqual(analyzeUnitsSold(rows, scope).map(row => row.units), [1, 1]);
  assert.deepEqual(analyzeUnitsSold(rows, { ...scope, productId: 'mini' }).map(row => row.units), [3, 5]);
  assert.deepEqual(analyzeUnitsSold(rows, { ...scope, productId: 'unknown' }).map(row => row.units), [0, 0]);
});

test('product trends aggregate recorded pack variants by day and reconcile allocated revenue cents', () => {
  const item = { ...pack('box', 1), totalAmount: 100.01, children: [
    { productId: 'mini', quantity: 1 }, { productId: 'other', quantity: 2 },
  ] };
  const first = sale('first', '2026-12-17T09:00:00Z', [item]);
  const second = sale('second', '2026-12-18T09:00:00Z', [item, pack('unrelated', 9)]);
  const rows = prepareDashboardSales([first, second, { ...first, locationId: 'other' }, { ...first, status: 'PENDING' }]);
  const buckets = analyzeProductTrend(rows, { ...period, kiosk: 'k', promoterId: 'p', parentId: 'box' });
  assert.deepEqual(buckets.map(bucket => [...bucket.values]), [
    [['mini', { units: 1, revenueCents: 3334 }], ['other', { units: 2, revenueCents: 6667 }]],
    [['mini', { units: 1, revenueCents: 3334 }], ['other', { units: 2, revenueCents: 6667 }]],
  ]);
});

test('pack graphs retain catalog variants and include packs with zero sales in the selected period', () => {
  const catalog = [
    { id: 'small', name: 'Small Bag', status: 'Active', role: 'PARENT' },
    { id: 'medium', name: 'Medium Bag', status: 'Active', role: 'PARENT' },
    { id: 'large', name: 'Large Bag', status: 'Active', role: 'PARENT' },
    { id: 'tin', name: 'Small Tin', status: 'Active', role: 'PARENT' },
    { id: 'mini', name: 'Mini', status: 'Active', role: 'CHILD', parentIds: ['small', 'medium', 'large', 'tin'] },
    { id: 'other', name: 'Other', status: 'Active', role: 'CHILD', parentIds: ['small'] },
  ];
  const sales = prepareDashboardSales([sale('first', '2026-12-17T09:00:00Z', [pack('small', 3)])]);
  const stats = analyzeSales(sales, { ...period, ...maps });
  const packs = productPerformancePacks(catalog, stats.products);
  assert.equal(packs.length, 4);
  assert.equal(packs.find(parent => parent.id === 'small').children.length, 2);
  assert.equal(packs.find(parent => parent.id === 'medium').children.length, 1);
  assert.deepEqual(analyzeProductTrend(sales, { ...period, parentId: 'medium' }).map(bucket => bucket.values.size), [0, 0]);
});

test('top kiosk and promoter filters scope registered locations and stock to recorded activity', () => {
  const locations = [{ id: 'k' }, { id: 'j' }, { id: 'other' }];
  const sales = prepareDashboardSales([sale('first', '2026-12-17T09:00:00Z', [pack('box', 3)]),
    { ...sale('second', '2026-12-18T09:00:00Z', [pack('box', 3)]), promoterId: 'other', locationId: 'other' }]);
  const attendance = [{ date: '2026-12-18', promoterId: 'p', locationId: 'j' }];
  const scope = dashboardLocationScope(locations, sales, attendance, { ...period, promoterId: 'p' });
  assert.deepEqual([...scope], ['k', 'j']);
  assert.deepEqual([...dashboardLocationScope(locations, sales, attendance, { ...period, promoterId: 'p', kiosk: 'other' })], []);
  const products = [{ id: 'product', name: 'Product', status: 'ACTIVE', locationStocks: locations.map(location => ({ locationId: location.id, stock: 1 })) }];
  assert.equal(analyzeStock(products, '', null, scope).balances.length, 2);
});

test('Sales and dashboard put the same UTC timestamp on the IST side of midnight', () => {
  const before = sale('before', '2026-12-16T18:29:59Z', [pack('box', 2)]);
  const after = sale('after', '2026-12-16T18:30:00Z', [pack('box', 3)]);
  assert.equal(saleDateKey(before), '2026-12-16');
  assert.equal(saleDateKey(after), '2026-12-17');
  assert.equal(saleTimeKey(after), '00:00');
  const stats = analyzeSales(prepareDashboardSales([before, after]), { ...period, ...maps });
  assert.equal(stats.current.orders, 1);
  assert.equal(stats.prior.orders, 1);
  assert.equal(stats.current.revenue, after.amount);
  assert.equal(stats.current.units, after.items[0].quantity);
  assert.equal(stats.variants[0].units, 3);
});

test('a sale retains its IST date across the 90-, 30- and 7-day trend presets', () => {
  const day = value => dayDate(value).toISOString().slice(0, 10);
  for (const [from, expectedFirst, expectedLast] of [
    ['2026-09-19', '2026-12-09', '2026-12-17'],
    ['2026-11-18', '2026-12-15', '2026-12-17'],
    ['2026-12-11', '2026-12-16', '2026-12-16'],
  ]) {
    const to = '2026-12-17';
    const priorOffset = -rangeLength(from, to);
    const priorDate = offsetDate('2026-12-16', priorOffset);
    const rows = prepareDashboardSales([
      { ...sale('current', '2026-12-15T18:30:00Z', [pack('box', 1)]), amount: 817 },
      sale('prior', priorDate + 'T04:00:00Z', [pack('box', 1)]),
    ]);
    const stats = analyzeSales(rows, { ...maps, from, to, grouping: 'auto' });
    const bucket = stats.buckets.find(item => item.total.orders);
    const priorBucket = stats.priorBuckets.find(item => item.total.orders);
    assert.deepEqual([day(bucket.first), day(bucket.last)], [expectedFirst, expectedLast]);
    assert.deepEqual([day(priorBucket.first), day(priorBucket.last)],
      [offsetDate(expectedFirst, priorOffset), offsetDate(expectedLast, priorOffset)]);
    assert.deepEqual([...bucket.daily].map(([key, value]) => [day(key), value.revenue]), [['2026-12-16', 817]]);
    assert.deepEqual([...priorBucket.daily].map(([key, value]) => [day(key), value.revenue]), [[priorDate, 100]]);
  }
});

test('today and yesterday have separate calendar dates and totals in the trend', () => {
  const day = value => dayDate(value).toISOString().slice(0, 10);
  const yesterday = { ...sale('yesterday', '2026-12-15T18:30:00Z', [pack('box', 1)]), amount: 817 };
  const stats = analyzeSales(prepareDashboardSales([yesterday]), {
    ...maps, from: '2026-12-17', to: '2026-12-17', grouping: 'auto',
  });
  assert.deepEqual([...stats.priorBuckets, ...stats.buckets].map(bucket => [day(bucket.first), day(bucket.last), bucket.total.revenue, bucket.previous]), [
    ['2026-12-16', '2026-12-16', 817, true],
    ['2026-12-17', '2026-12-17', 0, false],
  ]);
});

test('location sales rank current confirmed revenue above prior-only and non-confirmed sales', () => {
  const rows = [
    sale('confirmed', '2026-12-17T04:00:00Z', [pack('box', 1)]),
    { ...sale('higher', '2026-12-18T04:00:00Z', [pack('box', 1)]), locationId: 'higher', amount: 200 },
    { ...sale('prior', '2026-12-16T04:00:00Z', [pack('box', 1)]), locationId: 'prior-only', amount: 300 },
    { ...sale('review', '2026-12-18T04:00:00Z', [pack('box', 1)]), locationId: 'review', amount: 400, status: 'REQUIRES_REVIEW' },
    { ...sale('old', '2026-12-14T04:00:00Z', [pack('box', 1)]), locationId: 'too-early' },
  ];
  const stats = analyzeSales(prepareDashboardSales(rows), { ...period, ...maps });
  assert.deepEqual(stats.kiosks.map(row => [row.id, row.revenue, row.prior.revenue]), [
    ['higher', 200, 0], ['k', 100, 0], ['prior-only', 0, 300],
  ]);
});

test('child pieces across packs count once per order without changing sold units or revenue', () => {
  const rows = prepareDashboardSales([
    sale('order', '2026-12-17T04:00:00Z', [pack('box', 2), pack('carton', 3), pack('box', 4)]),
    { ...sale('other', '2026-12-17T04:00:00Z', [pack('box', 2)]), promoterId: 'other' },
  ]);
  const stats = analyzeSales(rows, { ...period, ...maps, kiosk: 'k', promoterId: 'p' });
  assert.deepEqual([stats.current.units, stats.current.revenue], [3, 300]);
  assert.deepEqual(stats.variants.map(row => [row.units, row.orders, row.revenue, row.parents]), [[9, 1, null, ['box', 'carton']]]);
  assert.deepEqual(stats.products[0].children.map(row => [row.units, row.orders]), [[6, 1]]);
});

test('earlier product sales are available for navigation but excluded from empty periods', () => {
  const rows = prepareDashboardSales([
    sale('latest', '2026-12-15T18:30:00Z', [pack('box', 1)]),
    sale('older', '2026-12-15T04:00:00Z', [pack('box', 1)]),
    sale('after-cutoff', '2026-12-17T04:00:00Z', [pack('box', 1)]),
    sale('no-items', '2026-12-16T13:00:00Z', []),
    { ...sale('other-kiosk', '2026-12-16T13:00:00Z', [pack('box', 1)]), locationId: 'other' },
    { ...sale('other-promoter', '2026-12-16T13:00:00Z', [pack('box', 1)]), promoterId: 'other' },
    { ...sale('review', '2026-12-16T13:00:00Z', [pack('box', 1)]), status: 'REQUIRES_REVIEW' },
  ]);
  const scope = { kiosk: 'k', promoterId: 'p' };
  const empty = analyzeSales(rows, { ...maps, ...scope, from: '2026-12-18', to: '2026-12-18', grouping: '1' });
  assert.deepEqual(empty.products, []);
  assert.deepEqual(empty.variants, []);
  assert.equal(latestProductSaleDate(rows, { ...scope, before: '2026-12-17' }), '2026-12-16');
  assert.equal(latestProductSaleDate(rows, { ...scope, before: '2026-12-16' }), '2026-12-15');
  assert.equal(latestProductSaleDate(rows, { ...scope, before: '2026-12-15' }), null);
  const stats = analyzeSales(rows, { ...maps, ...scope, from: '2026-12-15', to: '2026-12-16', grouping: '1' });
  assert.equal(dayDate(stats.products[0].lastSold).toISOString().slice(0, 10), '2026-12-16');
  assert.equal(stats.variants[0].lastSold, stats.products[0].lastSold);
});

test('multi-unit rate ranks recorded order quantities and excludes missing quantities', () => {
  const single = pack('box', 12);
  const multi = { ...single, quantity: 3 };
  const rows = [
    sale('single', '2026-12-17T04:00:00Z', [single]),
    sale('bundle', '2026-12-17T05:00:00Z', [multi]),
    sale('missing', '2026-12-18T04:00:00Z', []),
    sale('prior', '2026-12-16T04:00:00Z', [single]),
    { ...sale('review', '2026-12-18T04:00:00Z', [multi]), status: 'REQUIRES_REVIEW' },
    { ...sale('other', '2026-12-17T04:00:00Z', [single]), promoterId: 'q', locationId: 'other' },
  ];
  const stats = analyzeSales(prepareDashboardSales(rows), { ...period, ...maps, kiosk: 'k' });
  assert.deepEqual([stats.current.orders, stats.current.units, stats.current.quantifiedOrders,
    stats.current.multiUnitOrders, stats.current.multiUnitRate], [3, 4, 2, 1, 0.5]);
  assert.equal(stats.prior.multiUnitRate, 0);
  assert.equal(stats.promoters[0].multiUnitRate, 0.5);
  assert.equal(stats.kiosks[0].multiUnitRate, 0.5);
  const missing = analyzeSales(prepareDashboardSales([rows[2]]), { ...period, ...maps });
  assert.equal(missing.current.multiUnitRate, null);
});

test('attendance aggregates only selected shift dates and distinguishes work from verified time', () => {
  const shift = { date: '2026-12-17', promoterId: 'p', promoter: 'Priya', locationId: 'k', workMinutes: 120,
    recordedMinutes: 60, expectedMinutes: 90, shiftEnded: true };
  const stats = analyzePresence([shift, { ...shift, date: '2026-12-18', recordedMinutes: 90 },
    { ...shift, date: '2026-12-16' }, { ...shift, locationId: 'other' }], { ...period, kiosk: 'k' });
  assert.deepEqual([stats.work, stats.verified, stats.recorded, stats.belowTarget], [240, 150, 1, 1]);
  assert.deepEqual(stats.buckets.map(bucket => bucket.verified), [60, 90]);
  assert.deepEqual(stats.promoters, [{
    id: 'p', name: 'Priya', detail: undefined, work: 240, verified: 150, kioskInSeconds: 0, kioskOutSeconds: 0,
    activeShifts: 2, endedShifts: 2, belowTarget: 1,
  }]);
  assert.equal(stats.endedShifts, 2);
});

test('kiosk time aggregates by promoter and respects kiosk and period filters', () => {
  const shift = { date: '2026-12-17', locationId: 'k', promoterId: 'p', promoter: 'Priya',
    kioskInSeconds: 1400, kioskOutSeconds: 320 };
  const rows = [shift, { ...shift, date: '2026-12-18', kioskOutSeconds: 0 },
    { ...shift, promoterId: 'q', promoter: 'Asha', kioskInSeconds: 0, kioskOutSeconds: 200 },
    { ...shift, locationId: 'other' }, { ...shift, date: '2026-12-16' }];
  const stats = analyzePresence(rows, { ...period, kiosk: 'k' });
  assert.deepEqual(stats.promoters.map(row => [row.id, row.kioskInSeconds, row.kioskOutSeconds]),
    [['p', 2800, 320], ['q', 0, 200]]);
  assert.deepEqual([stats.kioskInSeconds, stats.kioskOutSeconds], [2800, 520]);
  assert.deepEqual(stats.buckets.map(bucket => stats.gpsByPromoter.get('p').get(bucket.first)),
    [{ inside: 1400, outside: 320 }, { inside: 1400, outside: 0 }]);
  assert.equal(stats.gpsByPromoter.get('q').has(stats.buckets[1].first), false);
  const person = analyzePresence(rows, { ...period, kiosk: 'k', promoterId: 'q' });
  assert.deepEqual([person.kioskInSeconds, person.kioskOutSeconds], [0, 200]);
});

test('promoter pie totals reconcile with work and verified minutes across promoters', () => {
  const shift = { date: '2026-12-17', locationId: 'k', expectedMinutes: 90 };
  const stats = analyzePresence([
    { ...shift, promoterId: 'p', promoter: 'Priya', workMinutes: 120, recordedMinutes: 90, shiftEnded: true },
    { ...shift, promoterId: 'q', promoter: 'Asha', workMinutes: 60, verifiedMinutes: 30, shiftEnded: false },
    { ...shift, promoterId: 'r', promoter: 'Vikram', workMinutes: 0, recordedMinutes: 0, shiftEnded: true },
    { ...shift, promoterId: 's', promoter: 'Dev', workMinutes: 30, recordedMinutes: 20, shiftEnded: true, expectedMinutes: 0 },
  ], { ...period, kiosk: 'k' });
  for (const metric of ['work', 'verified']) {
    const share = shareBreakdown(stats.promoters.map(row => ({ ...row, value: row[metric] })));
    assert.equal(share.total, stats[metric]);
    assert.deepEqual(share.slices.map(row => row.id), ['p', 'q', 's']);
  }
  assert.deepEqual([stats.endedShifts, stats.belowTarget], [2, 1]);
});

test('the pie groups small slices without dropping their quantities or individual records', () => {
  const values = [2, 4, 6, 8, 10, 12, 14, 0];
  const share = shareBreakdown(values.map((value, id) => ({ id, name: String(id), value })));
  assert.equal(share.total, 56);
  assert.deepEqual(share.slices.map(row => row.value), [14, 12, 10, 8, 6, 6]);
  assert.deepEqual(share.slices.at(-1).members.map(row => row.id), [1, 0]);
  assert.equal(share.slices.at(-1).offset + share.slices.at(-1).share, 1);
  assert.deepEqual(shareBreakdown([{ id: 'empty', name: 'Empty', value: 0 }]), { total: 0, slices: [] });
});

test('stock candles include the carried opening balance and leave pre-observation dates empty', () => {
  const days = [{ date: '2026-12-18', first: 5, low: 3, high: 7, close: 3 }];
  const ohlc = row => [row.open, row.high, row.low, row.close];
  assert.deepEqual(analyzeStockHistory({ opening: null, days }, period).map(ohlc),
    [[null, null, null, null], [5, 7, 3, 3]]);
  assert.deepEqual(analyzeStockHistory({ opening: 9, days }, period).map(ohlc),
    [[9, 9, 9, 9], [9, 9, 3, 3]]);
});
