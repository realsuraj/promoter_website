import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { todayKey } from '../src/features/dashboardAnalysis.js';
import { stockPeriod } from '../src/features/stockPeriod.js';

test('calendar periods include just the chosen day, Monday week or month through today', () => {
  const range = (mode, date) => stockPeriod(mode, date, '2026-12-19');
  assert.deepEqual(range('Daily', '2026-12-02'), { from: '2026-12-02', to: '2026-12-02' });
  assert.deepEqual(range('Weekly', '2026-01-04'), { from: '2025-12-29', to: '2026-01-04' });
  assert.deepEqual(range('Weekly', '2026-12-14'), { from: '2026-12-14', to: '2026-12-19' });
  assert.deepEqual(range('Monthly', '2024-02-12'), { from: '2024-02-01', to: '2024-02-29' });
  assert.deepEqual(range('Monthly', '2026-12-01'), { from: '2026-12-01', to: '2026-12-19' });
  assert.deepEqual(range('Daily', ''), { from: '', to: '' });
});

test('daily reconciliation renders before the inventory snapshot and report load', async () => {
  const server = await createServer({
    root: fileURLToPath(new URL('../', import.meta.url)),
    configFile: false,
    server: { middlewareMode: true, hmr: false, watch: null },
    appType: 'custom',
  });
  const channel = globalThis.BroadcastChannel;
  try {
    // The API module opens a browser-only session channel, which the server render does not need.
    globalThis.BroadcastChannel = undefined;
    const period = { from: todayKey(), to: todayKey() };
    const { default: DailyStockReconciliation } = await server.ssrLoadModule('/src/features/DailyStockReconciliation.jsx');
    assert.match(renderToStaticMarkup(React.createElement(DailyStockReconciliation, { locations: [], revision: 0, period, setPeriod: () => {} })), /Select a store and valid date/);
    const initial = renderToStaticMarkup(React.createElement(DailyStockReconciliation, { locations: [{ id: 'kiosk', name: 'Kiosk A' }], revision: 1, period, setPeriod: () => {} }));
    assert.match(initial, /Loading reconciliation/);
    assert.match(initial, /<option value="Daily" selected="">Daily<\/option>/);
    assert.match(initial, /Weekly/);
    assert.match(initial, /Monthly/);
    const { default: InventoryManagementPage, stockRows } = await server.ssrLoadModule('/src/features/InventoryManagementPage.jsx');
    const [balance, missing] = stockRows([
      { id: 'p', status: 'Active', unitsPerBox: 12, locationStocks: [{ locationId: 'a', stock: 7 }, { locationId: 'b', recorded: false }] }
    ], [{ productId: 'p', locationId: 'a', boxes: 2, pcs: 3 }]);
    assert.equal(balance.backOffice, 27n);
    assert.equal(balance.total, 34n);
    assert.equal(missing.backOffice, 0n);
    assert.equal(missing.total, null);
    const managerDashboard = renderToStaticMarkup(React.createElement(InventoryManagementPage, { managerView: true }));
    assert.match(managerDashboard, /Inventory Manager Dashboard/);
    assert.match(managerDashboard, /Stock management/);
    assert.match(managerDashboard, /aria-pressed="true">Store · Pcs/);
    assert.match(managerDashboard, /Back office · Cartons &amp; pcs/);
    assert.match(managerDashboard, /Combined stock/);
    assert.doesNotMatch(managerDashboard, /Inventory activity by account|Inventory change ledger|Apply period|Stock trend from/);
    const ownerDashboard = renderToStaticMarkup(React.createElement(InventoryManagementPage));
    assert.doesNotMatch(ownerDashboard, /Activity from|Activity to|Apply period/);
    assert.match(ownerDashboard, /Date \(IST\)/);
    assert.doesNotMatch(ownerDashboard, /Last 30 days/);
    const { default: PromoterManagerDashboard } = await server.ssrLoadModule('/src/features/PromoterManagerDashboard.jsx');
    const promoterDashboard = renderToStaticMarkup(React.createElement(PromoterManagerDashboard));
    assert.match(promoterDashboard, /Promoter Manager Dashboard/);
    assert.match(promoterDashboard, /Loading attendance/);
    assert.doesNotMatch(promoterDashboard, /Inventory Management|Sales revenue/);
  } finally {
    globalThis.BroadcastChannel = channel;
    await server.close();
  }
});
