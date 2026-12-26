import { financeApi } from '../core/api.js';

const count = new Intl.NumberFormat('en-IN');

function newImportId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

async function retryRequest(send) {
  try {
    return await send();
  } catch (error) {
    if (!(error instanceof TypeError) && ![502, 503, 504].includes(error.status)) throw error;
    return send();
  }
}

export async function importFinanceFile(file, progress) {
  const id = newImportId();
  const worker = new Worker(new URL('./financeImport.worker.js', import.meta.url), { type: 'module' });
  let started = false;
  progress('Reading ' + file.name + ' in this browser…');
  try {
    await new Promise((resolve, reject) => {
      worker.onerror = () => reject(new Error('The browser could not read this file. Try a smaller XLSX or UTF-8 CSV.'));
      worker.onmessage = async ({ data }) => {
        try {
          if (data.type === 'error') throw new Error(data.message);
          if (data.type === 'scanning') {
            progress(`Reading ${file.name} in this browser · ${count.format(data.count)} rows checked`);
          } else if (data.type === 'ready') {
            started = true;
            await retryRequest(() => financeApi.beginImport(id, {
              filename: file.name,
              digest: data.digest,
              rowCount: data.rowCount,
            }));
            progress(`Saving ${count.format(data.rowCount)} extracted rows from ${file.name}…`);
            worker.postMessage({ type: 'continue' });
          } else if (data.type === 'batch') {
            await retryRequest(() => financeApi.sendImportRows(id, data.index, data.rows));
            progress(`Saving ${file.name} · ${count.format(data.sent)} rows sent`);
            worker.postMessage({ type: 'continue' });
          } else if (data.type === 'done') {
            await retryRequest(() => financeApi.completeImport(id));
            started = false;
            resolve();
          }
        } catch (error) {
          reject(error);
        }
      };
      worker.postMessage({ type: 'extract', file });
    });
  } finally {
    worker.terminate();
    // The server only cancels incomplete imports. This is safe if a completion
    // response was lost after the job was accepted.
    if (started) await financeApi.cancelImport(id).catch(() => {});
  }
}

export function financeImportError(error) {
  if (error.status === 413) return 'The server rejected a row batch because it exceeded the request size limit.';
  if (/^\s*</.test(error.message ?? '')) return 'The server could not save the extracted rows. Try importing again.';
  return error.message;
}
