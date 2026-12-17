import React, { useEffect, useRef, useState } from 'react';
import { Bell, Check, Mail, Package, Pencil, Plus, Save, Search, X } from 'lucide-react';
import { notificationSettings, request, updateProductMinimums } from '../core/api.js';
import './settings.css';

const scopes = [
  { key: 'minimumStock', label: 'Kiosk', description: 'Stock available at the kiosk.' },
  { key: 'backOfficeMinimumStock', label: 'Back office', description: 'Sealed boxes converted to units, plus loose stock.' },
  { key: 'totalMinimumStock', label: 'Total stock', description: 'Kiosk and back-office stock added together at each location.' },
];
const providers = [
  { key: 'GMAIL', label: 'Gmail' },
  { key: 'GOOGLE_WORKSPACE', label: 'Google Workspace' },
  { key: 'SERVER_SMTP', label: 'Server SMTP' },
];
const frequencies = [
  ['dailySales', 'Daily'],
  ['weeklySales', 'Weekly'],
  ['monthlySales', 'Monthly'],
];
const formatNumber = new Intl.NumberFormat('en-IN');
const tracksOffice = product => product.unitsPerBox > 0 || product.role === 'CHILD';

function SectionTitle({ icon: Icon, title, description, children }) {
  return <header className="settings-section-heading">
    <div className="settings-section-title">
      <span className="settings-section-icon"><Icon aria-hidden="true" /></span>
      <div><h2>{title}</h2><p>{description}</p></div>
    </div>
    {children}
  </header>;
}

function Status({ message, error }) {
  if (error) return <p className="error" role="alert">{error}</p>;
  if (message) return <p className="settings-success" role="status"><Check size={15} aria-hidden="true" />{message}</p>;
  return null;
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
    <fieldset className="settings-fields" disabled={busy}>
      <label>Email provider<select value={provider} onChange={event => { setProvider(event.target.value); setPassword(''); setError(''); }}>
        {providers.map(option => <option value={option.key} key={option.key}>{option.label}</option>)}
      </select></label>
      {useServer ? <div className="settings-server-address">
        <span>Server sender</span><strong>{sender.provider === 'SERVER_SMTP' ? sender.email || 'No address configured' : 'Uses the server’s configured SMTP address'}</strong>
      </div> : <>
        <label>Sender email address
          <input type="email" autoComplete="off" required maxLength={254} value={email}
            placeholder={provider === 'GMAIL' ? 'yourname@gmail.com' : 'reports@yourcompany.com'}
            onChange={event => setEmail(event.target.value)} />
        </label>
        <label>Google app password
          <input type="password" autoComplete="new-password" required={needsPassword} maxLength={32} value={password}
            placeholder={needsPassword ? '16-character app password' : 'Enter a new app password to replace it'}
            onChange={event => setPassword(event.target.value)} />
        </label>
        <p className="settings-hint">Generate an app password for this mailbox after enabling 2-Step Verification. Workspace accounts need a policy that allows app passwords.
          {' '}<a href="https://support.google.com/accounts/answer/185833" target="_blank" rel="noreferrer">Google setup guide</a>
        </p>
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

  return <div className="settings-email-layout">
    <section className="panel settings-panel" aria-label="Email sender">
      <SectionTitle icon={Mail} title="Email sender" description="Choose the default From address for reports and alerts.">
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

    <section className="panel settings-panel" aria-label="Email notifications">
      <SectionTitle icon={Bell} title="Email notifications" description="Choose what to send and who should receive it." />
      {draft ? <form className="settings-form" onSubmit={save}>
        <fieldset className="settings-fields settings-recipients" disabled={busy}>
          <div>
            <label>Sales report recipient<input type="email" maxLength={254} value={draft.salesEmail} placeholder="sales@example.com"
              required={frequencies.some(([key]) => draft[key])} onChange={event => edit('salesEmail', event.target.value)} /></label>
            <div className="settings-frequency" role="group" aria-label="Sales report schedule">
              {frequencies.map(([key, label]) => <label className="settings-choice" key={key}>
                <input type="checkbox" checked={draft[key]} onChange={event => edit(key, event.target.checked)} />{label}
              </label>)}
            </div>
            <p className="settings-hint">Reports go out from 8:00 a.m. IST on the selected schedule.</p>
          </div>
          <div>
            <label>Low-stock recipient<input type="email" maxLength={254} value={draft.stockEmail} placeholder="stock@example.com"
              required={draft.stockAlerts} onChange={event => edit('stockEmail', event.target.value)} /></label>
            <label className="settings-choice"><input type="checkbox" checked={draft.stockAlerts}
              onChange={event => edit('stockAlerts', event.target.checked)} />Send low-stock alerts</label>
          </div>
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
  </div>;
}

function MinimumDialog({ productList, rule, onClose, onSaved }) {
  const dialog = useRef(null);
  const [productId, setProductId] = useState(rule?.product.id || '');
  const [scopeKey, setScopeKey] = useState(rule?.scope.key || scopes[0].key);
  const [quantity, setQuantity] = useState(rule ? String(rule.quantity) : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const product = productList.find(row => row.id === productId);
  const scope = scopes.find(option => option.key === scopeKey);
  const current = product?.[scopeKey] || 0;
  const amount = Number(quantity);
  const valid = product && quantity !== '' && Number.isInteger(amount) && amount >= 0 && amount <= 2147483647 && amount !== current;
  useEffect(() => { dialog.current.showModal(); }, []);

  function selectProduct(id) {
    const selected = productList.find(row => row.id === id);
    const key = scopeKey === 'backOfficeMinimumStock' && (!selected || !tracksOffice(selected)) ? scopes[0].key : scopeKey;
    setProductId(id);
    setScopeKey(key);
    setQuantity(selected?.[key] ? String(selected[key]) : '');
    setError('');
  }

  function selectScope(key) {
    setScopeKey(key);
    setQuantity(product?.[key] ? String(product[key]) : '');
    setError('');
  }

  async function save(event) {
    event.preventDefault();
    if (!valid) return;
    setBusy(true);
    setError('');
    try {
      const updated = await updateProductMinimums(product.id, { [scopeKey]: amount });
      dialog.current?.close();
      onSaved(updated, amount ? 'Stock minimum saved.' : 'Stock minimum turned off.');
    } catch (failure) {
      setError(failure.message);
      setBusy(false);
    }
  }

  return <dialog className="dialog settings-dialog" ref={dialog} aria-labelledby="minimum-dialog-title" onClose={onClose}
    onCancel={event => { if (busy) event.preventDefault(); }}>
    <header><div><h2 id="minimum-dialog-title">{rule ? 'Edit stock minimum' : 'Add stock minimum'}</h2>
      <p>Set the alert threshold for a product at each location.</p></div>
      <button type="button" aria-label="Close" disabled={busy} onClick={() => dialog.current.close()}><X /></button>
    </header>
    <form onSubmit={save}>
      <fieldset className="settings-fields settings-dialog-fields" disabled={busy}>
        <label>Product<select autoFocus required value={productId} disabled={Boolean(rule)} onChange={event => selectProduct(event.target.value)}>
          <option value="">Choose a product</option>
          {productList.map(row => <option value={row.id} key={row.id}>{row.name}{row.sku ? ' · ' + row.sku : ''}</option>)}
        </select></label>
        <label>Stock area<select value={scopeKey} disabled={Boolean(rule)} onChange={event => selectScope(event.target.value)}>
          {scopes.map(option => <option value={option.key} key={option.key}
            disabled={option.key === 'backOfficeMinimumStock' && (!product || !tracksOffice(product))}>{option.label}</option>)}
        </select></label>
        <p className="settings-hint">{scope.description}</p>
        <label>Minimum {product?.role === 'CHILD' ? 'minis' : 'units'}<input type="number" required step="1" min="0" max="2147483647"
          value={quantity} placeholder="Enter minimum quantity" onChange={event => setQuantity(event.target.value)} /></label>
        <p className="settings-hint">Set to 0 to turn off this alert. Alerts start at or below the minimum.</p>
        <Status error={error} />
      </fieldset>
      <footer><button type="button" className="plain" disabled={busy} onClick={() => dialog.current.close()}>Cancel</button>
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
    request('/admin/products', 'GET', undefined, true, { signal: controller.signal }).then(setProducts)
      .catch(failure => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [reload]);

  const term = query.trim().toLowerCase();
  const rules = (products || []).flatMap(product => scopes.filter(scope => product[scope.key] > 0)
    .map(scope => ({ product, scope, quantity: product[scope.key] })));
  const matching = rules.filter(({ product, scope }) => `${product.name} ${product.sku} ${scope.label}`.toLowerCase().includes(term));

  return <section className="panel settings-panel settings-stock" aria-label="Stock minimums">
    <SectionTitle icon={Package} title="Stock minimums" description="Manage alert thresholds by product and stock area.">
      <button type="button" className="blue" disabled={!products?.length} onClick={() => { setMessage(''); setEditor({}); }}>
        <Plus aria-hidden="true" />Add minimum
      </button>
    </SectionTitle>
    {error ? <><Status error={error} /><button type="button" className="plain" onClick={() => setReload(value => value + 1)}>Retry</button></> :
      !products ? <p role="status">Loading products…</p> : <>
        {rules.length > 0 && <div className="settings-table-tools">
          <label className="search-field settings-search"><Search aria-hidden="true" />
            <input type="search" aria-label="Search stock minimums" placeholder="Search product, SKU, or area"
              value={query} onChange={event => setQuery(event.target.value)} />
          </label>
          <span>{formatNumber.format(matching.length)} {matching.length === 1 ? 'minimum' : 'minimums'}</span>
        </div>}
        {matching.length > 0 ? <div className="tablewrap settings-table" tabIndex={0} role="region" aria-label="Configured stock minimums">
          <table>
            <thead><tr><th scope="col">Product</th><th scope="col">Stock area</th><th scope="col">Minimum</th><th scope="col"><span className="settings-sr-only">Actions</span></th></tr></thead>
            <tbody>{matching.map(rule => <tr key={rule.product.id + '/' + rule.scope.key}>
              <td><strong>{rule.product.name}</strong><small>{rule.product.sku}{rule.product.status === 'Inactive' ? ' · Inactive' : ''}</small></td>
              <td><span className="settings-area" data-area={rule.scope.key}>{rule.scope.label}</span></td>
              <td><strong>{formatNumber.format(rule.quantity)}</strong> {rule.product.role === 'CHILD' ? 'minis' : 'units'}</td>
              <td><button type="button" className="plain settings-edit" aria-label={'Edit ' + rule.scope.label + ' minimum for ' + rule.product.name}
                onClick={() => { setMessage(''); setEditor({ rule }); }}><Pencil aria-hidden="true" />Edit</button></td>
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

export default function SettingsPage() {
  return <>
    <div className="pagehead"><div><h1>Settings</h1><p>Manage stock thresholds, email delivery, and report schedules.</p></div></div>
    <div className="settings-page">
      <MinimumStockSettings />
      <EmailSettings />
    </div>
  </>;
}
