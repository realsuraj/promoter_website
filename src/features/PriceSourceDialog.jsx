import React, { useState } from 'react';
import { X } from 'lucide-react';
import ProductPricingFields from './ProductPricingFields.jsx';

export default function PriceSourceDialog({ onCreate, onClose, locations, locationsLoading, locationError }) {
  const [draft, setDraft] = useState({ role: 'PARENT', name: '', imageUrl: '', totalPrice: '', totalQuantity: '', status: 'Active' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError('');
    try { await onCreate({ ...draft, role: 'PARENT' }); onClose(); }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  return <div className="overlay price-source-overlay" onClick={() => !busy && onClose()}>
    <section className="dialog" role="dialog" aria-modal="true" aria-label="Create parent product" onClick={event => event.stopPropagation()}>
      <header><h2>Create parent product</h2><button type="button" aria-label="Close" disabled={busy} onClick={onClose}><X /></button></header>
      <p className="price-source-body">Save the parent here. It will be selected for your child automatically.</p>
      <form onSubmit={submit}><ProductPricingFields product={draft} products={[]} onChange={next => setDraft({ ...next, role: 'PARENT' })}
        readOnly={busy} lockRole creating locations={locations} locationsLoading={locationsLoading} locationError={locationError} />
        {error && <p className="error" role="alert">{error}</p>}
        <footer><button type="button" className="plain" disabled={busy} onClick={onClose}>Cancel</button><button className="blue" disabled={busy}>{busy ? 'Saving...' : 'Create and link parent'}</button></footer>
      </form>
    </section>
  </div>;
}
