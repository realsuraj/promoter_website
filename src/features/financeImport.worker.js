import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { MAX_BATCH_BYTES, MAX_BATCH_ROWS, readFinanceRows } from './financeImportRows.js';

const encoder = new TextEncoder();
let acknowledge;

function sendAndWait(message) {
  return new Promise(resolve => {
    acknowledge = resolve;
    self.postMessage(message);
  });
}

function rowBytes(row, location) {
  const size = encoder.encode(JSON.stringify(row)).length;
  if (size + 2 > MAX_BATCH_BYTES)
    throw new Error(location + ' is too large. Shorten the text fields in that row.');
  return size;
}

async function extract(file) {
  // Validate everything before creating a server import. Read the local file
  // again to send rows without keeping the entire dataset in browser memory.
  const rowCount = await readFinanceRows(file, (row, location, count) => {
    rowBytes(row, location);
    if (count % 10000 === 0) self.postMessage({ type: 'scanning', count });
  });
  const hash = sha256.create();
  for await (const part of file.stream()) hash.update(part);
  await sendAndWait({ type: 'ready', digest: bytesToHex(hash.digest()), rowCount });

  let rows = [], size = 2, index = 0, sent = 0;
  async function flush() {
    if (!rows.length) return;
    sent += rows.length;
    await sendAndWait({ type: 'batch', rows, index: index++, sent });
    rows = [];
    size = 2;
  }
  const confirmed = await readFinanceRows(file, async (row, location) => {
    const bytes = rowBytes(row, location);
    if (rows.length === MAX_BATCH_ROWS || size + bytes + (rows.length ? 1 : 0) > MAX_BATCH_BYTES)
      await flush();
    size += bytes + (rows.length ? 1 : 0);
    rows.push(row);
  });
  if (confirmed !== rowCount) throw new Error('The file changed during import. Select it again.');
  await flush();
  self.postMessage({ type: 'done', rowCount });
}

self.onmessage = ({ data }) => {
  if (data.type === 'continue') {
    const resolve = acknowledge;
    acknowledge = undefined;
    resolve?.();
  } else if (data.type === 'extract') {
    extract(data.file).catch(error => self.postMessage({ type: 'error', message: error.message }));
  }
};
