import React, { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Save, Warehouse } from 'lucide-react';
import { repository, updateProductLocationStocks } from '../core/api.js';
import { modules } from './modules.js';
import useMasterList from '../shared/useMasterList.js';

export default function InventoryPage() {
  const repo = useMemo(() => repository('products', modules.products.seed), []);
  const { options: locations, loading: locationsLoading, error: locationError } =
    useMasterList('locations', modules.locations.seed, true);
  const [products, setProducts] = useState([]);
  const [locationId, setLocationId] = useState('');
  const [drafts, setDrafts] = useState({});
  const [busyId, setBusyId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      setProducts(await repo.list());
    } catch (failure) {
      setError(failure.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, [repo]);
  useEffect(() => {
    if (!locationId && locations.length) setLocationId(locations[0].id);
  }, [locationId, locations]);
  useEffect(() => {
    if (!locationId) return;
    setDrafts(Object.fromEntries(products.map(product => [
      product.id,
      product.locationStocks?.find(stock => stock.locationId === locationId)?.stock ?? 0,
    ])));
  }, [products, locationId]);

  const selectedLocation = locations.find(location => location.id === locationId);
  const unitsAtLocation = products.reduce((sum, product) =>
    sum + Number(product.locationStocks?.find(stock => stock.locationId === locationId)?.stock ?? 0), 0);

  async function save(product) {
    const stock = Number(drafts[product.id]);
    if (!Number.isInteger(stock) || stock < 0 || stock > 2147483647) {
      setError('Stock must be a whole number from 0 to 2,147,483,647.');
      return;
    }
    setBusyId(product.id);
    setError('');
    setMessage('');
    try {
      await updateProductLocationStocks(product, [{ locationId, stock }]);
      const refreshed = await repo.list();
      setProducts(refreshed);
      setMessage(`Stock saved for ${product.name} at ${selectedLocation?.name || 'this kiosk'}.`);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusyId('');
    }
  }

  return <>
    <div className="pagehead">
      <h1>Inventory <small>Stock</small></h1>
      <span>Home / Inventory</span>
    </div>
    <div className="notice">Set available stock for each product at the selected kiosk. Sales and imported pending sales reduce stock automatically.</div>
    <section className="panel inventory-panel">
      <div className="toolbar inventory-toolbar">
        <label className="location-picker">Kiosk / location
          <select aria-label="Select inventory location" value={locationId} disabled={locationsLoading || loading || !!locationError}
            onChange={event => { setLocationId(event.target.value); setMessage(''); }}>
            <option value="">Select a kiosk</option>
            {locations.map(location => <option key={location.id} value={location.id}>{location.name}</option>)}
          </select>
        </label>
        <div className="inventory-summary"><Warehouse size={17} />{products.length} products · {unitsAtLocation} units at {selectedLocation?.name || 'selected kiosk'}</div>
        <div className="spacer" />
        <button className="plain" onClick={() => void load()} disabled={loading || !!locationError}><RefreshCw />Refresh</button>
      </div>
      {locationError && <div className="error" role="alert">Unable to load kiosk locations: {locationError}</div>}
      {error && <div className="error" role="alert">{error}</div>}
      {message && <div className="inventory-success" role="status">{message}</div>}
      <div className="tablewrap"><table>
        <thead><tr><th>#</th><th>Product</th><th>SKU</th><th>Kind</th><th>Available at kiosk</th><th>Update stock</th><th>Action</th></tr></thead>
        <tbody>
          {products.map((product, index) => {
            const currentStock = product.locationStocks?.find(stock => stock.locationId === locationId)?.stock ?? 0;
            const changed = Number(drafts[product.id] ?? currentStock) !== Number(currentStock);
            return <tr key={product.id}>
              <td>{index + 1}</td>
              <td>{product.name}</td>
              <td>{product.sku || '—'}</td>
              <td>{product.role === 'CHILD' || product.pricingMode === 'DEPENDENT' ? 'Child' : 'Parent'}</td>
              <td><strong>{currentStock}</strong></td>
              <td><input aria-label={`Stock for ${product.name}`} type="number" min="0" max="2147483647" step="1"
                value={drafts[product.id] ?? currentStock} disabled={!locationId || busyId === product.id}
                onChange={event => setDrafts(current => ({ ...current, [product.id]: event.target.value === '' ? '' : Number(event.target.value) }))} /></td>
              <td><button className="blue" disabled={!changed || !locationId || !!busyId || locationsLoading || !!locationError} onClick={() => void save(product)}><Save />{busyId === product.id ? 'Saving…' : 'Save stock'}</button></td>
            </tr>;
          })}
          {!products.length && <tr><td colSpan="7" className="empty">{loading ? 'Loading inventory…' : 'No products found.'}</td></tr>}
        </tbody>
      </table></div>
    </section>
  </>;
}
