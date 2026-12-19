import assert from 'node:assert/strict';
import test from 'node:test';
import { saleDateKey, saleTimeKey } from '../src/core/businessTime.js';
import { analyzePresence, analyzeSales, analyzeStock, analyzeStockHistory, dayDate, latestProductSaleDate, offsetDate, prepareDashboardSales, rangeLength, shareBreakdown } from '../src/features/dashboardAnalysis.js';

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

test('attendance aggregates only selected shift dates and distinguishes work from verified time', () => {
  const shift = { date: '2026-12-17', promoterId: 'p', promoter: 'Priya', locationId: 'k', workMinutes: 120,
    recordedMinutes: 60, expectedMinutes: 90, shiftEnded: true };
  const stats = analyzePresence([shift, { ...shift, date: '2026-12-18', recordedMinutes: 90 },
    { ...shift, date: '2026-12-16' }, { ...shift, locationId: 'other' }], { ...period, kiosk: 'k' });
  assert.deepEqual([stats.work, stats.verified, stats.recorded, stats.belowTarget], [240, 150, 1, 1]);
  assert.deepEqual(stats.buckets.map(bucket => bucket.verified), [60, 90]);
  assert.deepEqual(stats.promoters, [{
    id: 'p', name: 'Priya', detail: undefined, work: 240, verified: 150, activeShifts: 2, endedShifts: 2, belowTarget: 1,
  }]);
  assert.equal(stats.endedShifts, 2);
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
