import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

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
    const { default: DailyStockReconciliation } = await server.ssrLoadModule('/src/features/DailyStockReconciliation.jsx');
    assert.match(renderToStaticMarkup(React.createElement(DailyStockReconciliation, { locations: [], revision: 0 })), /Select a kiosk and valid date/);
    assert.match(renderToStaticMarkup(React.createElement(DailyStockReconciliation, { locations: [{ id: 'kiosk', name: 'Kiosk A' }], revision: 1 })), /Loading reconciliation/);
  } finally {
    globalThis.BroadcastChannel = channel;
    await server.close();
  }
});
