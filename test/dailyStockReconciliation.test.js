import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { todayKey } from '../src/features/dashboardAnalysis.js';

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
    assert.match(renderToStaticMarkup(React.createElement(DailyStockReconciliation, { locations: [], revision: 0, period, setPeriod: () => {} })), /Select a kiosk and valid date/);
    const initial = renderToStaticMarkup(React.createElement(DailyStockReconciliation, { locations: [{ id: 'kiosk', name: 'Kiosk A' }], revision: 1, period, setPeriod: () => {} }));
    assert.match(initial, /Loading reconciliation/);
    assert.match(initial, /From \(IST\)/);
    assert.match(initial, /To \(IST\)/);
    assert.match(initial, /Last 30 days/);
    const { default: InventoryManagementPage } = await server.ssrLoadModule('/src/features/InventoryManagementPage.jsx');
    const managerDashboard = renderToStaticMarkup(React.createElement(InventoryManagementPage, { managerView: true }));
    assert.match(managerDashboard, /Inventory Manager Dashboard/);
    assert.match(managerDashboard, /Stock reconciliation/);
    assert.doesNotMatch(managerDashboard, /Inventory activity by account|Inventory change ledger|Apply period|Stock trend from/);
    const ownerDashboard = renderToStaticMarkup(React.createElement(InventoryManagementPage));
    assert.doesNotMatch(ownerDashboard, /Activity from|Activity to|Apply period/);
    assert.match(ownerDashboard, /From \(IST\)/);
    assert.match(ownerDashboard, /To \(IST\)/);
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
