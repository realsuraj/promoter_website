import React, { useState } from 'react';
import { X } from 'lucide-react';
import { request } from '../core/api.js';

export default function PromoterPasswordDialog({ promoter, onClose }) {
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  async function save(event) {
    event.preventDefault();
    if (busy || saved) return;
    if (password.trim().length === 0 || password.length < 8 || new TextEncoder().encode(password).length > 72) {
      setError('Use a password of at least 8 characters and at most 72 bytes.');
      return;
    }
    if (password !== confirmation) {
      setError('The passwords must match.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await request('/admin/promoters/' + encodeURIComponent(promoter.id) + '/password', 'PATCH', { password });
      setPassword('');
      setConfirmation('');
      setSaved(true);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return <div className="overlay" onClick={() => !busy && onClose()}>
    <section className="dialog" role="dialog" aria-modal="true" aria-labelledby="promoter-password-title" onClick={event => event.stopPropagation()}>
      <header>
        <h2 id="promoter-password-title">Set online password</h2>
        <button type="button" aria-label="Close" disabled={busy} onClick={onClose}><X /></button>
      </header>
      <form onSubmit={save}>
        <p>{promoter.name} · Employee ID <strong>{promoter.employeeCode}</strong></p>
        {saved ? <p role="status">Online password saved for employee ID {promoter.employeeCode}.</p> : <>
          <p className="presence-muted">Saving signs the promoter out of existing online sessions.</p>
          {promoter.status !== 'Active' && <p className="presence-muted">Activate this promoter to allow online sign-in.</p>}
          <div className="formgrid">
            <label>New online password
              <input autoFocus required type="password" autoComplete="new-password" minLength={8} maxLength={72}
                disabled={busy} value={password} onChange={event => setPassword(event.target.value)} />
            </label>
            <label>Confirm password
              <input required type="password" autoComplete="new-password" minLength={8} maxLength={72}
                disabled={busy} value={confirmation} onChange={event => setConfirmation(event.target.value)} />
            </label>
          </div>
          <p className="presence-muted">Use at least 8 characters and at most 72 bytes.</p>
        </>}
        {error && <p className="error" role="alert">{error}</p>}
        <footer>
          <button type="button" className={saved ? 'blue' : 'plain'} disabled={busy} onClick={onClose}>{saved ? 'Done' : 'Cancel'}</button>
          {!saved && <button type="submit" className="blue" disabled={busy}>{busy ? 'Saving…' : 'Save password'}</button>}
        </footer>
      </form>
    </section>
  </div>;
}
