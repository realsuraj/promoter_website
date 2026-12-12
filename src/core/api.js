import { decorateProductPricing, prepareProductPricing, parentIdsFor, productRole } from '../features/productPricing.js';

export const demo = import.meta.env.VITE_DEMO_MODE === 'true';
const base = import.meta.env.VITE_API_BASE_URL || '/api/v1';
let token = null;
let refreshToken = null;
let refreshInFlight = null;
const normalizedMasterName = value => String(value || '').trim().replace(/\s+/g, ' ');
const changed = () => window.dispatchEvent(new Event('kiosk-records-changed'));

function demoCategoryList(seed = []) {
  const key = 'kiosk-demo-categories';
  const stored = localStorage.getItem(key);
  if (stored !== null) return JSON.parse(stored);
  const categories = new Map(seed.map(category => [normalizedMasterName(category.name).toLowerCase(), { ...category }]));
  for (const product of JSON.parse(localStorage.getItem('kiosk-demo-products') || '[]')) {
    const name = normalizedMasterName(product.category);
    if (name && !categories.has(name.toLowerCase())) categories.set(name.toLowerCase(), { id: crypto.randomUUID(), name });
  }
  const rows = [...categories.values()].sort((a, b) => a.name.localeCompare(b.name));
  localStorage.setItem(key, JSON.stringify(rows));
  return rows;
}

export async function request(path, method = 'GET', body, allowRefresh = true) {
  const multipart = body instanceof FormData;
  const response = await fetch(base + path, { method, credentials: 'include',
    headers: { Accept: 'application/json', ...(body && !multipart ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    ...(body ? { body: multipart ? body : JSON.stringify(body) } : {}) });
  const text = await response.text();
  let data = null;
  if (text.trim()) {
    try { data = JSON.parse(text); }
    catch {
      if (response.ok) throw new Error('The server returned an invalid response.');
      data = { message: text.trim() };
    }
  }
  if (response.status === 401 && allowRefresh && token && refreshToken && !path.startsWith('/auth/')) {
    await renewSession();
    return request(path, method, body, false);
  }
  if (!response.ok) throw new Error(data?.message || 'Request failed (' + response.status + ')');
  return data;
}

async function renewSession() {
  if (!refreshInFlight) refreshInFlight = request('/auth/refresh', 'POST', { refreshToken }, false)
    .then(data => { token = data.accessToken; refreshToken = data.refreshToken; return data; })
    .catch(error => { token = null; refreshToken = null; throw error; })
    .finally(() => { refreshInFlight = null; });
  return refreshInFlight;
}

export async function importSales(files) {
  if (demo) throw new Error('CSV import requires API mode.');
  const body = new FormData();
  for (const file of files) body.append('files', file);
  return request('/admin/import/sales', 'POST', body);
}

export async function updateProductLocationStocks(product, stocks) {
  if (!demo) return request('/admin/products/' + encodeURIComponent(product.id) + '/stock', 'PATCH', { stocks });
  const key = 'kiosk-demo-products';
  const rows = JSON.parse(localStorage.getItem(key) || 'null') || await repository('products').list();
  const latest = rows.find(row => row.id === product.id) || product;
  const locationStocks = product.locationStocks.map(location => ({ ...location,
    stock: stocks.find(item => item.locationId === location.locationId)?.stock
      ?? latest.locationStocks?.find(item => item.locationId === location.locationId)?.stock ?? location.stock }));
  const updated = { ...latest, locationStocks, stock: locationStocks.reduce((sum, location) => sum + Number(location.stock), 0),
    stockByLocation: locationStocks.map(location => location.locationName + ': ' + location.stock).join(' | ') };
  localStorage.setItem(key, JSON.stringify(rows.map(row => row.id === product.id ? updated : row)));
  changed();
  return updated;
}

export async function updateProductMinimumStock(product, minimumStock) {
  if (!demo) return request('/admin/products/' + encodeURIComponent(product.id) + '/minimum-stock', 'PATCH', { minimumStock });
  const key = 'kiosk-demo-products';
  const rows = JSON.parse(localStorage.getItem(key) || 'null') || await repository('products').list();
  const updated = { ...product, minimumStock };
  localStorage.setItem(key, JSON.stringify(rows.map(row => row.id === product.id ? { ...row, minimumStock } : row)));
  changed();
  return updated;
}

export async function login(username, password) {
  if (demo) {
    if (username !== 'admin' || password !== 'demo1234') throw new Error('Invalid demo credentials');
    return { name: 'Administrator' };
  }
  const data = await request('/auth/login', 'POST', { username, password });
  if (data?.user?.role !== 'ADMIN') {
    if (data?.refreshToken) await request('/auth/logout', 'POST', { refreshToken: data.refreshToken }, false);
    throw new Error('This account does not have administrator access.');
  }
  token = data.accessToken;
  refreshToken = data.refreshToken;
  return data.user || { name: username };
}
export async function logout() {
  try { if (!demo && refreshToken) await request('/auth/logout', 'POST', { refreshToken }, false); }
  finally { token = null; refreshToken = null; }
}

export function repository(resource, seed = []) {
  const key = 'kiosk-demo-' + resource;
  const read = () => JSON.parse(localStorage.getItem(key) || JSON.stringify(seed));
  const write = rows => localStorage.setItem(key, JSON.stringify(rows));
  return {
    async list() {
      if (!demo) {
        const response = await request('/admin/' + resource);
        const rows = Array.isArray(response) ? response : response.content;
        return resource === 'products' ? decorateProductPricing(rows) : rows;
      }
      if (resource === 'categories') return demoCategoryList(seed);
      const rows = read();
      if (resource !== 'products') return rows;
      const obsolete = new Set(['PRD-001', 'PRD-002', 'PRD-003']);
      const catalog = rows.filter(row => !obsolete.has(row.sku));
      write(catalog);
      const categories = demoCategoryList([]);
      const hydrated = catalog.map(product => {
        const category = categories.find(item => product.categoryId ? item.id === product.categoryId : item.name.toLowerCase() === String(product.category || '').toLowerCase());
        const parentIds = parentIdsFor(product);
        if (productRole(product) === 'CHILD' && !parentIds.length && category?.priceProductId) parentIds.push(category.priceProductId);
        return { ...product, role: productRole(product), parentIds, totalQuantity: product.totalQuantity ?? 1,
          categoryId: product.categoryId || category?.id };
      });
      write(hydrated);
      return decorateProductPricing(hydrated);
    },
    async save(row) {
      let item;
      if (!demo) item = await request('/admin/' + resource + (row.id ? '/' + encodeURIComponent(row.id) : ''), row.id ? 'PATCH' : 'POST',
        Object.fromEntries(Object.entries(row).filter(([name]) => name !== 'id')));
      else {
        const rows = resource === 'categories' ? demoCategoryList(seed) : read();
        if (resource === 'products') {
          row = prepareProductPricing(row, decorateProductPricing(rows));
          if (row.categoryId) {
            const category = demoCategoryList([]).find(candidate => candidate.id === row.categoryId);
            if (!category) throw new Error('Choose an existing category.');
            row = { ...row, category: category.name };
          }
          row = { ...row, sku: row.sku || 'PRD-' + crypto.randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase() };
          if (rows.some(existing => existing.id !== row.id && existing.sku === row.sku)) throw new Error('SKU already exists.');
        }
        if (['locations', 'categories'].includes(resource) || resource.endsWith('/subcategories')) {
          const singular = resource === 'locations' ? 'location' : resource === 'categories' ? 'category' : 'subcategory';
          row = { ...row, name: normalizedMasterName(row.name) };
          if (!row.name || row.name.length > (resource === 'locations' ? 160 : 120)) throw new Error('Enter a valid ' + singular + ' name.');
          if (rows.some(existing => existing.id !== row.id && existing.name.toLowerCase() === row.name.toLowerCase()))
            throw new Error('This ' + singular + ' already exists. Select it from the dropdown.');
          if (resource.endsWith('/subcategories')) row.categoryId = resource.split('/')[1];
        }
        item = { ...row, id: row.id || crypto.randomUUID() };
        write(row.id ? rows.map(existing => existing.id === row.id ? item : existing) : [...rows, item]);
      }
      changed();
      return item;
    },
    async remove(id) {
      if (!demo) await request('/admin/' + resource + '/' + encodeURIComponent(id), 'DELETE');
      else {
        if (resource === 'products' && read().some(product => parentIdsFor(product).includes(id)))
          throw new Error('This parent has linked children. Remove those links or delete the children first.');
        if (resource === 'locations') {
          const [promoters, products] = await Promise.all([repository('promoters').list(), repository('products').list()]);
          write(read().filter(row => row.id !== id));
          localStorage.setItem('kiosk-demo-promoters', JSON.stringify(promoters.map(promoter => promoter.locationId === id
            ? { ...promoter, locationId: '', location: '' } : promoter)));
          localStorage.setItem('kiosk-demo-products', JSON.stringify(products.map(product => {
            const removed = product.locationStocks?.filter(location => location.locationId === id) || [];
            if (!removed.length) return product;
            const movedStock = removed.reduce((sum, location) => sum + Number(location.stock || 0), 0);
            const locationStocks = product.locationStocks.filter(location => location.locationId !== id);
            const unassigned = locationStocks.find(location => location.locationId === '__unassigned__');
            if (unassigned) unassigned.stock = Number(unassigned.stock || 0) + movedStock;
            else locationStocks.push({ locationId: '__unassigned__', locationName: 'Unassigned', stock: movedStock });
            return { ...product, locationStocks, stock: locationStocks.reduce((sum, location) => sum + Number(location.stock || 0), 0),
              stockByLocation: locationStocks.map(location => location.locationName + ': ' + location.stock).join(' | ') };
          })));
          changed();
          return;
        }
        write(read().filter(row => row.id !== id));
      }
      changed();
    },
  };
}
