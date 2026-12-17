import React, { useEffect, useState } from 'react';
import { Save, Search } from 'lucide-react';
import { notificationSettings, request, updateProductMinimums } from '../core/api.js';
import './settings.css';

const frequencies = [
  ['dailySales', 'Daily', 'Every morning'],
  ['weeklySales', 'Weekly', 'Monday mornings'],
  ['monthlySales', 'Monthly', 'On the first of each month'],
];
const maxStock = 2147483647;
const validStock = value => value !== '' && Number.isInteger(Number(value)) && Number(value) >= 0 && Number(value) <= maxStock;

function EmailSettings() {
  const [settings, setSettings] = useState(null);
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    notificationSettings.get(controller.signal).then(result => {
      setSettings(result);
      setDraft(result.preferences);
    }).catch(failure => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, []);

  function edit(field, value) {
    setDraft(current => ({ ...current, [field]: value }));
    setMessage('');
    setError('');
  }

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await notificationSettings.save(draft);
      setSettings(result);
      setDraft(result.preferences);
      setMessage('Email settings saved.');
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return <section className="panel settings-panel" aria-labelledby="email-settings-heading">
    <header><h2 id="email-settings-heading">Email notifications</h2></header>
    {error && <p className="error" role="alert">{error}</p>}
    {!draft ? (!error && <p role="status">Loading email settings…</p>) : <form onSubmit={save}>
      {!settings.mailConfigured && <p className="settings-notice" role="status">Email delivery requires SMTP configuration on the backend.</p>}
      <div className="settings-email-grid">
        <fieldset disabled={busy}>
          <legend>Sales reports</legend>
          <label className="settings-email-input">Sales report recipient
            <input type="email" autoComplete="email" maxLength={254} value={draft.salesEmail}
              required={frequencies.some(([key]) => draft[key])} placeholder="sales@example.com"
              onChange={event => edit('salesEmail', event.target.value)} />
          </label>
          <p>Reports cover the latest completed periods and are scheduled from 8:00 a.m. IST.</p>
          {frequencies.map(([key, label, description]) => <label className="settings-option" key={key}>
            <input type="checkbox" checked={draft[key]} onChange={event => edit(key, event.target.checked)} />
            <span>{label}<small>{description}</small></span>
          </label>)}
        </fieldset>
        <fieldset disabled={busy}>
          <legend>Stock management</legend>
          <label className="settings-email-input">Stock manager email
            <input type="email" autoComplete="email" maxLength={254} value={draft.stockEmail}
              required={draft.stockAlerts} placeholder="stock@example.com"
              onChange={event => edit('stockEmail', event.target.value)} />
          </label>
          <p>Checks kiosk and back-office stock every 15 minutes. Each balance alerts once when it reaches or falls below its minimum, then again if it recovers and runs low.</p>
          <label className="settings-option">
            <input type="checkbox" checked={draft.stockAlerts} onChange={event => edit('stockAlerts', event.target.checked)} />
            <span>Email low-stock alerts</span>
          </label>
        </fieldset>
      </div>
      <div className="settings-actions">
        <button className="blue" disabled={busy || Object.keys(draft).every(key => draft[key] === settings.preferences[key])}>
          <Save />{busy ? 'Saving…' : 'Save email settings'}
        </button>
        {message && <span role="status">{message}</span>}
      </div>
    </form>}
  </section>;
}

function ProductMinimumRow({ product, onSaved, hidden }) {
  const [kiosk, setKiosk] = useState(product.minimumStock ?? 0);
  const [office, setOffice] = useState(product.backOfficeMinimumStock ?? 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const tracksOffice = product.unitsPerBox > 0 || product.role === 'CHILD';
  const quantities = {};
  if (Number(kiosk) !== product.minimumStock) quantities.minimumStock = Number(kiosk);
  if (tracksOffice && Number(office) !== product.backOfficeMinimumStock) quantities.backOfficeMinimumStock = Number(office);
  const canSave = !busy && validStock(kiosk) && (!tracksOffice || validStock(office)) && Object.keys(quantities).length > 0;

  async function save() {
    setBusy(true);
    setError('');
    try {
      const updated = await updateProductMinimums(product.id, quantities);
      setKiosk(updated.minimumStock);
      setOffice(updated.backOfficeMinimumStock);
      onSaved(updated);
      setSaved(true);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  function edit(setValue, value) {
    setValue(value);
    setError('');
    setSaved(false);
  }

  return <tr hidden={hidden}>
    <td><strong>{product.name}</strong><small>{product.sku}{product.status === 'Inactive' && ' · Inactive'}</small></td>
    <td><input type="number" min="0" max={maxStock} step="1" aria-label={`Kiosk minimum for ${product.name}`}
      value={kiosk} disabled={busy} onChange={event => edit(setKiosk, event.target.value)} /></td>
    <td>{tracksOffice ? <input type="number" min="0" max={maxStock} step="1" aria-label={`Back-office minimum for ${product.name}`}
      value={office} disabled={busy} onChange={event => edit(setOffice, event.target.value)} /> : <span>—</span>}</td>
    <td><button type="button" className="plain" disabled={!canSave} aria-label={`Save minimums for ${product.name}`}
      onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
      {saved && <small role="status">Saved</small>}
      {error && <small className="error" role="alert">{error}</small>}
    </td>
  </tr>;
}

function MinimumStockSettings() {
  const [products, setProducts] = useState(null);
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    request('/admin/products', 'GET', undefined, true, { signal: controller.signal }).then(setProducts)
      .catch(failure => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, []);

  const term = query.trim().toLowerCase();
  const matches = product => `${product.name} ${product.sku}`.toLowerCase().includes(term);
  const update = product => setProducts(rows => rows.map(row => row.id === product.id ? product : row));

  return <section className="panel settings-panel settings-stock" aria-labelledby="minimum-stock-heading">
    <header>
      <h2 id="minimum-stock-heading">Minimum stock</h2>
      <p>Each product’s minimum applies at every location where it is available. Enter total units or minis, including units in sealed boxes. Set a minimum to 0 to turn off that alert.</p>
    </header>
    {error ? <p className="error" role="alert">{error}</p> : !products ? <p role="status">Loading products…</p> : <>
      <label className="search-field settings-search"><Search aria-hidden="true" />
        <input type="search" aria-label="Search by product or SKU" placeholder="Search by product or SKU"
          value={query} onChange={event => setQuery(event.target.value)} />
      </label>
      <div className="tablewrap" tabIndex={0} role="region" aria-label="Product minimum stock table">
        <table>
          <thead><tr><th>Product</th><th>Kiosk minimum</th><th>Back-office minimum</th><th>Action</th></tr></thead>
          <tbody>{products.map(product => <ProductMinimumRow key={product.id} product={product} onSaved={update} hidden={!matches(product)} />)}
            {!products.some(matches) && <tr><td colSpan={4} className="empty">{term ? 'No products match your search.' : 'No products available.'}</td></tr>}
          </tbody>
        </table>
      </div>
    </>}
  </section>;
}

export default function SettingsPage() {
  return <>
    <div className="pagehead"><h1>Settings</h1></div>
    <div className="settings-page">
      <EmailSettings />
      <MinimumStockSettings />
    </div>
  </>;
}
