import React, { useEffect, useRef, useState } from 'react';
import { Check, Pencil, Plus, Save, Search, X } from 'lucide-react';
import { notificationSettings, request, updateProductMinimums } from '../core/api.js';
import { childProductsFirst, productRole } from './productPricing.js';
import RowActions from '../shared/RowActions.jsx';
import './settings.css';

const scopes = [
  { key: 'minimumStock', label: 'Store', description: 'Stock available at the store.' },
  { key: 'backOfficeMinimumStock', label: 'Back office', description: 'Cartons converted to units, plus pieces.' },
  { key: 'totalMinimumStock', label: 'Total stock', description: 'Store and back-office stock added together at each store.' },
];
const minimumCategories = [
  { scope: scopes[0], role: 'PARENT', label: 'Store · Parent product' },
  { scope: scopes[0], role: 'CHILD', label: 'Store · Child product' },
  { scope: scopes[1], role: 'PARENT', label: 'Back office · Parent product' },
  { scope: scopes[1], role: 'CHILD', label: 'Back office · Child product' },
  { scope: scopes[2], label: 'Combined stock' },
];
const providers = [
  { key: 'GMAIL', label: 'Gmail' },
  { key: 'GOOGLE_WORKSPACE', label: 'Google Workspace' },
  { key: 'SERVER_SMTP', label: 'Server SMTP' },
];
const frequencies = [
  ['dailySales', 'Daily sales report', 'Every morning at 8:00 a.m. IST.'],
  ['weeklySales', 'Weekly sales report', 'Mondays at 8:00 a.m. IST.'],
  ['monthlySales', 'Monthly sales report', 'On the first of each month at 8:00 a.m. IST.'],
];
const formatNumber = new Intl.NumberFormat('en-IN');
const tracksOffice = product => product.unitsPerBox > 0 || product.role === 'CHILD';

function SectionTitle({ title, description, children }) {
  return <header className="settings-section-heading">
    <div><h2>{title}</h2><p>{description}</p></div>
    {children}
  </header>;
}

function SettingsRow({ id, label, description, children }) {
  return <div className="settings-row">
    <div className="settings-row-label">
      {id ? <label id={id + '-label'} htmlFor={id}>{label}</label> : <strong>{label}</strong>}
      {description && <p id={id ? id + '-help' : undefined}>{description}</p>}
    </div>
    <div className="settings-row-control">{children}</div>
  </div>;
}

function SettingsSwitch({ id, label, description, checked, onChange }) {
  return <SettingsRow id={id} label={label} description={description}>
    <label className="settings-toggle">
      <input id={id} type="checkbox" role="switch" checked={checked} onChange={event => onChange(event.target.checked)}
        aria-labelledby={id + '-label'} aria-describedby={id + '-help'} />
      <span className="settings-toggle-track" aria-hidden="true" />
      <span aria-hidden="true">{checked ? 'On' : 'Off'}</span>
    </label>
  </SettingsRow>;
}

function Status({ message, error }) {
  if (error) return <p className="error" role="alert">{error}</p>;
  if (message) return <p className="settings-success" role="status"><Check size={15} aria-hidden="true" />{message}</p>;
  return null;
}

function InventoryScheduleSettings() {
  const path = '/admin/settings/inventory-schedule';
  const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    request(path, 'GET', undefined, true, { signal: controller.signal }).then(setDraft)
      .catch(failure => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [reload]);
  function edit(field, value) {
    setDraft(current => ({ ...current, [field]: value }));
    setMessage(''); setError('');
  }
  async function save(event) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      const { frequency, weekday, monthDay } = draft;
      setDraft(await request(path, 'PUT', { frequency, weekday, monthDay }));
      setMessage('Inventory schedule saved.');
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  return <section className="settings-section" aria-label="Inventory update schedule">
    <SectionTitle title="Inventory update schedule" description="Control when promoters can edit Kiosk and Back office counts. All dates follow IST." />
    {draft ? <form className="settings-form" onSubmit={save}>
      <fieldset className="settings-rows" disabled={busy}>
        <SettingsRow id="inventory-frequency" label="Update frequency">
          <select id="inventory-frequency" value={draft.frequency} onChange={event => edit('frequency', event.target.value)}>
            <option value="DAILY">Daily</option><option value="WEEKLY">Weekly</option><option value="MONTHLY">Monthly</option>
          </select>
        </SettingsRow>
        {draft.frequency === 'WEEKLY' && <SettingsRow id="inventory-weekday" label="Update day">
          <select id="inventory-weekday" value={draft.weekday} onChange={event => edit('weekday', Number(event.target.value))}>
            {days.map((day, index) => <option key={day} value={index + 1}>{day}</option>)}
          </select>
        </SettingsRow>}
        {draft.frequency === 'MONTHLY' && <SettingsRow id="inventory-monthday" label="Day of month" description="Shorter months use their last day.">
          <select id="inventory-monthday" value={draft.monthDay} onChange={event => edit('monthDay', Number(event.target.value))}>
            {Array.from({ length: 31 }, (_, i) => <option key={i + 1}>{i + 1}</option>)}
          </select>
        </SettingsRow>}
      </fieldset>
      <div className="settings-actions"><button className="blue" disabled={busy}><Save aria-hidden="true" />{busy ? 'Saving…' : 'Save schedule'}</button><Status message={message} error={error} /></div>
    </form> : error ? <><Status error={error} /><button type="button" onClick={() => { setError(''); setReload(value => value + 1); }}>Retry</button></> : <p role="status">Loading inventory schedule…</p>}
  </section>;
}

function SenderSettings({ sender, loadError, onSaved }) {
  const [provider, setProvider] = useState(sender.provider);
  const [email, setEmail] = useState(sender.provider === 'SERVER_SMTP' ? '' : sender.email);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const useServer = provider === 'SERVER_SMTP';
  const needsPassword = !useServer && (provider !== sender.provider || email.trim() !== sender.email || !sender.configured);
  const changed = provider !== sender.provider || (!useServer && (email.trim() !== sender.email || password.trim()));

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      onSaved(await notificationSettings.saveSender({
        provider, email: useServer ? '' : email.trim(), appPassword: useServer ? '' : password, revision: sender.revision,
      }));
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  return <form className="settings-form" onSubmit={save}>
    <fieldset className="settings-rows" disabled={busy}>
      <SettingsRow id="sender-provider" label="Email provider">
        <select id="sender-provider" value={provider} onChange={event => { setProvider(event.target.value); setPassword(''); setError(''); }}>
          {providers.map(option => <option value={option.key} key={option.key}>{option.label}</option>)}
        </select>
      </SettingsRow>
      {useServer ? <SettingsRow label="Server sender">
        <span className="settings-server-address">{sender.provider === 'SERVER_SMTP' ? sender.email || 'No address configured' : 'Uses the server’s configured SMTP address'}</span>
      </SettingsRow> : <>
        <SettingsRow id="sender-email" label="Sender email address">
          <input id="sender-email" type="email" autoComplete="off" required maxLength={254} value={email}
            placeholder={provider === 'GMAIL' ? 'yourname@gmail.com' : 'reports@yourcompany.com'}
            onChange={event => setEmail(event.target.value)} />
        </SettingsRow>
        <SettingsRow id="sender-app-password" label="Google app password" description={<>Create an app password after enabling 2-Step Verification.{' '}
          <a href="https://support.google.com/accounts/answer/185833" target="_blank" rel="noreferrer">Google setup guide</a></>}>
          <input id="sender-app-password" type="password" autoComplete="new-password" required={needsPassword} maxLength={32} value={password}
            placeholder={needsPassword ? '16-character app password' : 'Enter a new app password to replace it'}
            onChange={event => setPassword(event.target.value)} aria-describedby="sender-app-password-help" />
        </SettingsRow>
      </>}
    </fieldset>
    <div className="settings-actions">
      <button className="blue" disabled={busy || !changed}><Save aria-hidden="true" />{busy ? 'Verifying…' : useServer ? 'Save sender' : 'Verify and save'}</button>
      <Status error={error || loadError} />
    </div>
  </form>;
}

function EmailSettings() {
  const [sender, setSender] = useState(null);
  const [settings, setSettings] = useState(null);
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [loadKey, setLoadKey] = useState(0);
  const [senderError, setSenderError] = useState('');
  const [recipientError, setRecipientError] = useState('');
  const [senderMessage, setSenderMessage] = useState('');
  const [recipientMessage, setRecipientMessage] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setSenderError('');
    setRecipientError('');
    notificationSettings.getSender(controller.signal).then(setSender)
      .catch(failure => { if (!controller.signal.aborted) setSenderError(failure.message); });
    notificationSettings.get(controller.signal).then(result => { setSettings(result.preferences); setDraft(result.preferences); })
      .catch(failure => { if (!controller.signal.aborted) setRecipientError(failure.message); });
    return () => controller.abort();
  }, [loadKey]);

  function edit(field, value) {
    setDraft(current => ({ ...current, [field]: value }));
    setRecipientMessage('');
    setRecipientError('');
  }

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setRecipientError('');
    setRecipientMessage('');
    try {
      const result = await notificationSettings.save(draft);
      setSettings(result.preferences);
      setDraft(result.preferences);
      setRecipientMessage('Notification preferences saved.');
    } catch (failure) { setRecipientError(failure.message); }
    finally { setBusy(false); }
  }

  function retry() { setLoadKey(value => value + 1); }

  return <>
    <section className="settings-section" aria-label="Email notifications">
      <SectionTitle title="Email notifications" description="Manage recipients and report schedules." />
      {draft ? <form className="settings-form" onSubmit={save}>
        <fieldset className="settings-rows" disabled={busy}>
          <SettingsRow id="sales-recipients" label="Sales report recipients" description="Separate email addresses with commas.">
            <input id="sales-recipients" type="email" multiple value={draft.salesEmail} placeholder="sales@example.com, manager@example.com"
              required={frequencies.some(([key]) => draft[key])} onChange={event => edit('salesEmail', event.target.value)} aria-describedby="sales-recipients-help" />
          </SettingsRow>
          {frequencies.map(([key, label, description]) => <SettingsSwitch key={key} id={key} label={label} description={description}
            checked={draft[key]} onChange={value => edit(key, value)} />)}
          <SettingsRow id="stock-recipients" label="Low-stock recipients" description="Separate email addresses with commas.">
            <input id="stock-recipients" type="email" multiple value={draft.stockEmail} placeholder="stock@example.com, operations@example.com"
              required={draft.stockAlerts} onChange={event => edit('stockEmail', event.target.value)} aria-describedby="stock-recipients-help" />
          </SettingsRow>
          <SettingsSwitch id="stock-alerts" label="Low-stock alerts" description="Email recipients when stock reaches a configured minimum."
            checked={draft.stockAlerts} onChange={value => edit('stockAlerts', value)} />
        </fieldset>
        <div className="settings-actions">
          <button className="blue" disabled={busy || Object.keys(draft).every(key => draft[key] === settings[key])}>
            <Save aria-hidden="true" />{busy ? 'Saving…' : 'Save notifications'}
          </button>
          <Status message={recipientMessage} error={recipientError} />
        </div>
      </form> : recipientError ? <><Status error={recipientError} /><button type="button" className="plain" onClick={retry}>Retry</button></> :
        <p role="status">Loading notification preferences…</p>}
    </section>
    <section className="settings-section" aria-label="Email sender">
      <SectionTitle title="Email sender" description="Choose the From address for reports and alerts.">
        {sender && <span className={'settings-badge' + (sender.configured ? ' configured' : '')}>{sender.configured ? 'Configured' : 'Setup required'}</span>}
      </SectionTitle>
      {sender ? <>
        <SenderSettings key={sender.revision} sender={sender} loadError={senderError} onSaved={result => {
          setSender(result); setSenderMessage('Email sender saved.');
        }} />
        <Status message={senderMessage} />
      </> : senderError ? <><Status error={senderError} /><button type="button" className="plain" onClick={retry}>Retry</button></> :
        <p role="status">Loading sender settings…</p>}
    </section>
  </>;
}

function MinimumDialog({ productList, rule, onClose, onSaved }) {
  const dialog = useRef(null);
  const [categoryIndex, setCategoryIndex] = useState(() => rule ? minimumCategories.findIndex(({ scope, role }) =>
    scope === rule.scope && (!role || role === productRole(rule.product))) : 0);
  const [productId, setProductId] = useState(rule?.product.id || '');
  const [locationId, setLocationId] = useState(rule?.site?.locationId || '');
  const [quantity, setQuantity] = useState(rule ? String(rule.quantity) : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { scope, role } = minimumCategories[categoryIndex];
  const scopeKey = scope.key;
  const eligible = productList.filter(row => (!role || productRole(row) === role) &&
    (scope !== scopes[1] || tracksOffice(row) || row.id === rule?.product.id));
  const product = eligible.find(row => row.id === productId);
  const site = product?.locationStocks?.find(row => row.locationId === locationId);
  const override = site?.minimumOverrides?.[scopeKey];
  const defaultAmount = product?.[scopeKey] ?? 0;
  const current = site ? override : defaultAmount;
  const amount = Number(quantity);
  const valid = product && quantity !== '' && Number.isInteger(amount) && amount >= 0 && amount <= 2147483647 && amount !== current;
  useEffect(() => { dialog.current.showModal(); }, []);

  function selectProduct(id) {
    const selected = eligible.find(row => row.id === id);
    setProductId(id);
    setLocationId('');
    setQuantity(selected ? String(selected[scopeKey] ?? 0) : '');
    setError('');
  }

  function selectLocation(id) {
    const selected = product.locationStocks?.find(row => row.locationId === id);
    setLocationId(id);
    setQuantity(String(selected?.minimumOverrides?.[scopeKey] ?? defaultAmount));
    setError('');
  }

  async function save(inherit = false) {
    if (busy || (inherit ? override == null : !valid)) return;
    setBusy(true);
    setError('');
    try {
      const updated = await updateProductMinimums(product.id, {
        ...(site && { locationId }),
        [scopeKey]: inherit ? null : amount,
      });
      dialog.current?.close();
      onSaved(updated, inherit ? 'This store now uses the default minimum.' : 'Stock minimum saved.');
    } catch (failure) {
      setError(failure.message);
      setBusy(false);
    }
  }

  return <dialog className="dialog settings-dialog" ref={dialog} aria-labelledby="minimum-dialog-title" onClose={onClose}
    onCancel={event => { if (busy) event.preventDefault(); }}>
    <header><div><h2 id="minimum-dialog-title">{rule ? 'Edit stock minimum' : 'Add stock minimum'}</h2>
      <p>Set a default for all stores or an override for one store.</p></div>
      <button type="button" aria-label="Close" disabled={busy} onClick={() => dialog.current.close()}><X /></button>
    </header>
    <form onSubmit={event => { event.preventDefault(); void save(); }}>
      <fieldset className="settings-fields settings-dialog-fields" disabled={busy}>
        <label>Warning category<select autoFocus value={categoryIndex} disabled={Boolean(rule)} onChange={event => {
          setCategoryIndex(Number(event.target.value));
          selectProduct('');
        }}>
          {minimumCategories.map((option, index) => <option value={index} key={option.label}>{option.label}</option>)}
        </select></label>
        <label>Product<select required value={productId} disabled={Boolean(rule)} onChange={event => selectProduct(event.target.value)}>
          <option value="">Choose a product</option>
          {eligible.map(row => <option value={row.id} key={row.id}>{row.name}{row.sku ? ' · ' + row.sku : ''}</option>)}
        </select></label>
        {scope !== scopes[2] && <label>Store name<select value={locationId} disabled={!product || Boolean(rule)} onChange={event => selectLocation(event.target.value)}>
          <option value="">All stores (default)</option>
          {product?.locationStocks?.map(row => <option value={row.locationId} key={row.locationId}>{row.locationName}</option>)}
        </select></label>}
        <p className="settings-hint">{scope.description}</p>
        {site && <p className="settings-hint">Default minimum: {formatNumber.format(defaultAmount)}. {override == null ? 'This store uses the default.' : 'This store has its own minimum.'}</p>}
        <label>Minimum {product?.role === 'CHILD' ? 'minis' : 'units'}<input type="number" required step="1" min="0" max="2147483647"
          value={quantity} placeholder="Enter minimum quantity" onChange={event => setQuantity(event.target.value)} /></label>
        <p className="settings-hint">Set to 0 to turn off this alert. Alerts start at or below the minimum.</p>
        <Status error={error} />
      </fieldset>
      <footer><button type="button" className="plain" disabled={busy} onClick={() => dialog.current.close()}>Cancel</button>
        {override != null && <button type="button" className="plain" disabled={busy} onClick={() => void save(true)}>Use default</button>}
        <button type="submit" className="blue" disabled={busy || !valid}>{busy ? 'Saving…' : 'Save minimum'}</button></footer>
    </form>
  </dialog>;
}

function MinimumStockSettings() {
  const [products, setProducts] = useState(null);
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [message, setMessage] = useState('');
  const [editor, setEditor] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    request('/admin/products', 'GET', undefined, true, { signal: controller.signal })
      .then(rows => setProducts([...rows].sort(childProductsFirst)))
      .catch(failure => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [reload]);

  const term = query.trim().toLowerCase();
  const rules = (products || []).flatMap(product => scopes.flatMap(scope => [
    ...(product[scope.key] > 0 ? [{ product, scope, quantity: product[scope.key] }] : []),
    ...(product.locationStocks || []).filter(site => site.minimumOverrides?.[scope.key] != null)
      .map(site => ({ product, scope, site, quantity: site.minimumOverrides[scope.key] })),
  ]));
  const matching = rules.filter(({ product, scope, site }) =>
    `${product.name} ${product.sku} ${scope.label} ${product.role} ${site?.locationName ?? 'All stores'}`.toLowerCase().includes(term));

  return <section className="settings-section settings-stock" aria-label="Stock minimums">
    <SectionTitle title="Stock minimums" description="Manage warning thresholds by stock area, product type, and store.">
      <button type="button" className="blue" disabled={!products?.length} onClick={() => { setMessage(''); setEditor({}); }}>
        <Plus aria-hidden="true" />Add minimum
      </button>
    </SectionTitle>
    {error ? <><Status error={error} /><button type="button" className="plain" onClick={() => setReload(value => value + 1)}>Retry</button></> :
      !products ? <p role="status">Loading products…</p> : <>
        {rules.length > 0 && <div className="settings-table-tools">
          <label className="search-field settings-search"><Search aria-hidden="true" />
            <input type="search" aria-label="Search stock minimums" placeholder="Search product, SKU, area, or store"
              value={query} onChange={event => setQuery(event.target.value)} />
          </label>
          <span>{formatNumber.format(matching.length)} {matching.length === 1 ? 'minimum' : 'minimums'}</span>
        </div>}
        {matching.length > 0 ? <div className="tablewrap settings-table" tabIndex={0} role="region" aria-label="Configured stock minimums">
          <table>
            <thead><tr><th scope="col">Product</th><th scope="col">Stock area</th><th scope="col">Store name</th><th scope="col">Minimum</th><th scope="col"><span className="settings-sr-only">Actions</span></th></tr></thead>
            <tbody>{matching.map(rule => <tr key={JSON.stringify([rule.product.id, rule.scope.key, rule.site?.locationId])}>
              <td><strong>{rule.product.name}</strong><small>{rule.product.sku}{rule.product.status === 'Inactive' ? ' · Inactive' : ''}</small></td>
              <td><span className="settings-area" data-area={rule.scope.key}>{rule.scope.label}</span></td>
              <td>{rule.site?.locationName ?? 'All stores (default)'}</td>
              <td><strong>{formatNumber.format(rule.quantity)}</strong> {rule.product.role === 'CHILD' ? 'minis' : 'units'}</td>
              <td><RowActions label={`More actions for ${rule.scope.label} minimum for ${rule.product.name} at ${rule.site?.locationName ?? 'all stores'}`} items={[
                { label: 'Edit', icon: Pencil, onSelect: () => { setMessage(''); setEditor({ rule }); } },
              ]} /></td>
            </tr>)}</tbody>
          </table>
        </div> : <div className="settings-empty">{term ? 'No minimums match your search.' : 'No stock minimums configured.'}</div>}
        <Status message={message} />
      </>}
    {editor && <MinimumDialog productList={products} rule={editor.rule} onClose={() => setEditor(null)} onSaved={(product, status) => {
      setProducts(rows => rows.map(row => row.id === product.id ? product : row));
      setMessage(status);
      setEditor(null);
    }} />}
  </section>;
}

export default function SettingsPage({ navigation }) {
  return <>
    <div className="pagehead"><div><h1>Settings</h1><p>Manage stock thresholds, email delivery, and report schedules.</p></div></div>
    {navigation}
    <div className="settings-page">
      <div className="panel settings-surface">
        <InventoryScheduleSettings />
        <EmailSettings />
        <MinimumStockSettings />
      </div>
    </div>
  </>;
}
