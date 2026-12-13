const base = import.meta.env.VITE_API_BASE_URL || '/api/v1';
let token = null;
let refreshToken = null;
let refreshInFlight = null;
const changed = () => window.dispatchEvent(new Event('kiosk-records-changed'));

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
  const body = new FormData();
  for (const file of files) body.append('files', file);
  return request('/admin/import/sales', 'POST', body);
}

export function updateProductLocationStocks(product, stocks) {
  return request('/admin/products/' + encodeURIComponent(product.id) + '/stock', 'PATCH', { stocks });
}

export function updateProductMinimumStock(product, minimumStock) {
  return request('/admin/products/' + encodeURIComponent(product.id) + '/minimum-stock', 'PATCH', { minimumStock });
}

export async function login(username, password) {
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
  try { if (refreshToken) await request('/auth/logout', 'POST', { refreshToken }, false); }
  finally { token = null; refreshToken = null; }
}

export function repository(resource) {
  const path = '/admin/' + resource;
  return {
    list: () => request(path),
    async save({ id, ...values }) {
      const item = await request(id ? path + '/' + encodeURIComponent(id) : path, id ? 'PATCH' : 'POST', values);
      changed();
      return item;
    },
    async remove(id) {
      await request(path + '/' + encodeURIComponent(id), 'DELETE');
      changed();
    },
  };
}
