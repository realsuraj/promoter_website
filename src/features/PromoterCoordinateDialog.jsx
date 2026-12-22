import React, { useState } from 'react';
import { X } from 'lucide-react';
import { request } from '../core/api.js';

const coordinates = (latitude, longitude) => latitude == null || longitude == null
  ? 'No coordinates assigned'
  : `${Number(latitude).toFixed(6)}, ${Number(longitude).toFixed(6)}`;

const requestDate = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata',
});

export default function PromoterCoordinateDialog({ promoter, onClose, onReviewed }) {
  const pending = promoter.coordinateRequest;
  const [busy, setBusy] = useState(false);
  const [decision, setDecision] = useState('');
  const [error, setError] = useState('');

  async function review(next) {
    if (busy || decision) return;
    setBusy(true);
    setError('');
    try {
      const path = `/admin/promoters/${encodeURIComponent(promoter.id)}/kiosk-coordinate-requests/${encodeURIComponent(pending.id)}`;
      await request(path, 'PATCH', { decision: next });
      setDecision(next);
      onReviewed();
    } catch (failure) {
      setError(failure.message);
      if (failure.status === 409 || failure.status === 404) onReviewed();
    } finally {
      setBusy(false);
    }
  }

  return <div className="overlay" onClick={() => !busy && onClose()}>
    <section className="dialog" role="dialog" aria-modal="true" aria-labelledby="promoter-coordinates-title"
      onKeyDown={event => { if (event.key === 'Escape' && !busy) onClose(); }} onClick={event => event.stopPropagation()}>
      <header>
        <h2 id="promoter-coordinates-title">Review store coordinates</h2>
        <button type="button" aria-label="Close" autoFocus disabled={busy} onClick={onClose}><X /></button>
      </header>
      <div className="promoter-coordinate-review">
        <div><strong>{promoter.name}</strong><p>{promoter.location}</p></div>
        <dl>
          <dt>Current coordinates</dt><dd>{coordinates(promoter.latitude, promoter.longitude)}</dd>
          <dt>Requested coordinates</dt><dd>{coordinates(pending.latitude, pending.longitude)}</dd>
          <dt>GPS accuracy</dt><dd>{pending.accuracyMeters.toFixed(1)} m</dd>
          <dt>Captured</dt><dd>{requestDate.format(new Date(pending.capturedAt))} IST</dd>
        </dl>
        {decision && <p role="status">{decision === 'APPROVED'
          ? 'Approved. The promoter’s profile now uses the requested coordinates.'
          : 'Rejected. The promoter’s profile keeps its current coordinates.'}</p>}
        {error && <p className="error" role="alert">{error}</p>}
      </div>
      <footer>
        <button type="button" className="plain" disabled={busy} onClick={onClose}>{decision ? 'Done' : 'Close'}</button>
        {!decision && <>
          <button type="button" className="plain" disabled={busy} onClick={() => void review('REJECTED')}>Reject</button>
          <button type="button" className="blue" disabled={busy} onClick={() => void review('APPROVED')}>{busy ? 'Saving…' : 'Approve coordinates'}</button>
        </>}
      </footer>
    </section>
  </div>;
}
