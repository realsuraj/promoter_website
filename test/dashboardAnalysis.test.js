import assert from 'node:assert/strict';
import test from 'node:test';
import { saleDateKey, saleTimeKey } from '../src/core/businessTime.js';
import { analyzePresence, analyzeSales, analyzeStockHistory, prepareDashboardSales, shareBreakdown } from '../src/features/dashboardAnalysis.js';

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
  assert.equal(stats.recent[0].time, '00:00');
  assert.equal(stats.recent[0].id, 'after');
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
