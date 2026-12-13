import React, { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Save, Warehouse } from 'lucide-react';
import { repository, updateProductLocationStocks, updateProductMinimumStock } from '../core/api.js';
import useMasterList from '../shared/useMasterList.js';

export default function InventoryPage() {
  const repo = useMemo(() => repository('products'), []);
  const { options: locations, loading: locationsLoading, error: locationError } =
    useMasterList('locations', true);
  const [products, setProducts] = useState([]);
  const [locationId, setLocationId] = useState('');
  const [drafts, setDrafts] = useState({});
  const [minimumDrafts, setMinimumDrafts] = useState({});
  const [busyId, setBusyId] = useState('');
  const [busyMinimumId, setBusyMinimumId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      const rows = await repo.list();
      setDrafts({});
      setMinimumDrafts({});
      setProducts(rows);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, [repo]);
  useEffect(() => {
    if (locations.length && !locations.some(item => item.id === locationId)) setLocationId(locations[0].id);
  }, [locationId, locations]);
  useEffect(() => {
    if (!locationId) return;
    setDrafts(current => Object.fromEntries(products.map(product => [
      product.id,
      current[product.id] ?? product.locationStocks?.find(stock => stock.locationId === locationId)?.stock ?? 0,
    ])));
  }, [products, locationId]);
  useEffect(() => {
    setMinimumDrafts(current => Object.fromEntries(products.map(product => [product.id, current[product.id] ?? Number(product.minimumStock ?? 0)])));
  }, [products]);

  const selectedLocation = locations.find(location => location.id === locationId);
  const unitsAtLocation = products.reduce((sum, product) =>
    sum + Number(product.locationStocks?.find(stock => stock.locationId === locationId)?.stock ?? 0), 0);

  async function save(product) {
    const stock = Number(drafts[product.id]);
    if (drafts[product.id] === '' || !Number.isInteger(stock) || stock < 0 || stock > 2147483647) {
      setError('Stock must be a whole number from 0 to 2,147,483,647.');
      return;
    }
    setBusyId(product.id);
    setError('');
    setMessage('');
    try {
      const updated = await updateProductLocationStocks(product, [{ locationId, stock }]);
      setProducts(rows => rows.map(row => row.id === updated.id ? updated : row));
      setMessage(`Stock saved for ${product.name} at ${selectedLocation?.name || 'this kiosk'}.`);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusyId('');
    }
  }

  async function saveMinimum(product) {
    const minimumStock = Number(minimumDrafts[product.id]);
    if (minimumDrafts[product.id] === '' || !Number.isInteger(minimumStock) || minimumStock < 0 || minimumStock > 2147483647) {
      setError('Minimum quantity must be a whole number from 0 to 2,147,483,647.');
      return;
    }
    setBusyMinimumId(product.id);
    setError('');
    setMessage('');
    try {
      const updated = await updateProductMinimumStock(product, minimumStock);
      setProducts(rows => rows.map(row => row.id === updated.id ? updated : row));
      setMessage(minimumStock ? `Minimum quantity saved for ${product.name}.` : `Minimum quantity cleared for ${product.name}.`);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusyMinimumId('');
    }
  }

  return <>
    <div className="pagehead">
      <h1>Inventory <small>Stock</small></h1>
      <span>Home / Inventory</span>
    </div>
    <section className="panel inventory-panel">
      <div className="toolbar inventory-toolbar">
        <label className="location-picker">Kiosk / location
          <select aria-label="Select inventory location" value={locationId} disabled={locationsLoading || loading || !!locationError}
            onChange={event => { setDrafts({}); setLocationId(event.target.value); setMessage(''); }}>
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
        <thead><tr><th>#</th><th>Product</th><th>SKU</th><th>Kind</th><th>Available at kiosk</th><th>Minimum quantity</th><th>Update stock</th><th>Action</th></tr></thead>
        <tbody>
          {products.map((product, index) => {
            const currentStock = product.locationStocks?.find(stock => stock.locationId === locationId)?.stock ?? 0;
            const changed = Number(drafts[product.id] ?? currentStock) !== Number(currentStock);
            return <tr key={product.id}>
              <td>{index + 1}</td>
              <td>{product.name}{product.status === 'Inactive' && <small className="inventory-inactive">Inactive</small>}</td>
              <td>{product.sku || '—'}</td>
              <td>{product.role === 'CHILD' ? 'Child' : 'Parent'}</td>
              <td><strong>{currentStock}</strong></td>
              <td><div className="minimum-stock-edit"><input aria-label={`Minimum quantity for ${product.name}`} type="number" min="0" max="2147483647" step="1"
                value={minimumDrafts[product.id] ?? product.minimumStock ?? 0} disabled={busyMinimumId === product.id}
                onChange={event => setMinimumDrafts(current => ({ ...current, [product.id]: event.target.value === '' ? '' : Number(event.target.value) }))} />
                <button className="plain" disabled={Number(minimumDrafts[product.id] ?? 0) === Number(product.minimumStock ?? 0) || !!busyMinimumId} onClick={() => void saveMinimum(product)}>
                  {busyMinimumId === product.id ? 'Saving…' : 'Save minimum'}
                </button></div></td>
              <td><input aria-label={`Stock for ${product.name}`} type="number" min="0" max="2147483647" step="1"
                value={drafts[product.id] ?? currentStock} disabled={!locationId || busyId === product.id}
                onChange={event => setDrafts(current => ({ ...current, [product.id]: event.target.value === '' ? '' : Number(event.target.value) }))} /></td>
              <td><button className="blue" disabled={!changed || !locationId || !!busyId || locationsLoading || !!locationError} onClick={() => void save(product)}><Save />{busyId === product.id ? 'Saving…' : 'Save stock'}</button></td>
            </tr>;
          })}
          {!products.length && <tr><td colSpan="8" className="empty">{loading ? 'Loading inventory…' : 'No products found.'}</td></tr>}
        </tbody>
      </table></div>
    </section>
  </>;
}
