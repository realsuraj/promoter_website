import React, { useEffect, useState } from 'react';
import { request } from '../core/api.js';
import './inventory-management.css';
import './promoter-breaks.css';

function PromoterSelect({ value, onChange, promoters, empty }) {
  return <label>Promoter<select value={value} onChange={event => onChange(event.target.value)}>
    <option value="">{empty}</option>
    {promoters.map(row => <option key={row.id} value={row.id}>{row.name} ({row.employeeCode})</option>)}
  </select></label>;
}

export function duration(seconds) {
  if (seconds == null) return "\u2014";
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds % 3600 / 60);
  return [hours ? hours + 'h' : '', minutes || hours ? minutes + 'm' : '', seconds % 60 + 's'].filter(Boolean).join(' ');
}

function durationFields(total) {
  return { hours: String(Math.floor(total / 60)), minutes: String(total % 60) };
}

function toDurationMinutes({ hours, minutes }) {
  const h = Number(hours);
  const m = Number(minutes);
  if (hours === '' || minutes === '' || !Number.isInteger(h) || !Number.isInteger(m)
    || h < 0 || h > 23 || m < 0 || m > 59) return 0;
  return h * 60 + m;
}

function DurationFields({ value, onChange, disabled }) {
  return <div className="promoter-break-duration" role="group" aria-label="Break duration">
    <label>Hours<input type="number" min="0" max="23" step="1" value={value.hours} required disabled={disabled}
      onChange={event => onChange({ ...value, hours: event.target.value })} /></label>
    <label>Minutes<input type="number" min="0" max="59" step="1" value={value.minutes} required disabled={disabled}
      onChange={event => onChange({ ...value, minutes: event.target.value })} /></label>
  </div>;
}

export function BreakSettings({ promoters }) {
  const [promoterId, setPromoterId] = useState('');
  const [loaded, setLoaded] = useState(null);
  const [newLabel, setNewLabel] = useState('');
  const [newDuration, setNewDuration] = useState(() => durationFields(15));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const types = loaded?.promoterId === promoterId ? loaded.types : null;
  const newMinutes = toDurationMinutes(newDuration);
  const typePath = '/admin/break-types' + (promoterId ? '?' + new URLSearchParams({ promoterId }) : '');

  useEffect(() => {
    const controller = new AbortController();
    request(typePath, 'GET', undefined, true, { signal: controller.signal })
      .then(types => { if (!controller.signal.aborted) setLoaded({ promoterId, types }); })
      .catch(error => { if (!controller.signal.aborted) setError(error.message); });
    return () => controller.abort();
  }, [promoterId, typePath]);

  async function save(path, method, body, confirmation) {
    setBusy(true); setError(''); setMessage('');
    try {
      await request(path, method, body);
      setMessage(confirmation);
      if (method === 'POST') {
        setNewLabel('');
        setNewDuration(durationFields(15));
      }
      setLoaded({ promoterId, types: await request(typePath) });
    } catch (error) { setError(error.message); }
    finally { setBusy(false); }
  }

  return <section className="panel promoter-break-panel" aria-label="Break settings">
    <div className="promoter-break-fields">
      <fieldset disabled={busy}>
        <PromoterSelect value={promoterId} onChange={value => {
          setLoaded(null); setPromoterId(value); setMessage(''); setError('');
        }} promoters={promoters} empty="Shared break types" />
      </fieldset>
      {!promoterId && <form onSubmit={event => {
        event.preventDefault();
        if (newLabel.trim() && newMinutes) {
          save(typePath, 'POST', { label: newLabel.trim(), durationMinutes: newMinutes }, 'Break type added.');
        }
      }}>
        <label>Break type name<input value={newLabel} maxLength={80} disabled={busy}
          onChange={event => setNewLabel(event.target.value)} required /></label>
        <DurationFields value={newDuration} onChange={setNewDuration} disabled={busy} />
        <button className="blue" disabled={busy || !newLabel.trim() || !newMinutes}>Add break type</button>
      </form>}
    </div>
    <p>{promoterId
      ? 'Choose which shared break types this promoter can use. A globally disabled type is unavailable to everyone.'
      : 'Set the countdown for each shared break type. Enter at least one minute.'}</p>
    {error && <p className="error" role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
    {!types ? !error && <p role="status">Loading settings…</p> :
      <div className="promoter-break-settings">
        {types.map(type => promoterId
          ? <div className="promoter-break-row" key={type.id}>
              <strong>{type.label}{!type.active && ' (globally disabled)'}</strong>
              <label><input type="checkbox" checked={type.allowed} disabled={busy}
                onChange={event => save('/admin/promoters/' + encodeURIComponent(promoterId) + '/break-types/' + type.id,
                  'PUT', { allowed: event.target.checked }, 'Promoter break availability saved.')} /> Allowed for this promoter</label>
            </div>
          : <TypeEditor key={JSON.stringify([type.id, type.label, type.active, type.durationMinutes])}
              type={type} busy={busy} save={save} />)}
      </div>}
  </section>;
}

function TypeEditor({ type, busy, save }) {
  const savedMinutes = type.durationMinutes ?? 15;
  const [label, setLabel] = useState(type.label);
  const [active, setActive] = useState(type.active);
  const [breakDuration, setBreakDuration] = useState(() => durationFields(savedMinutes));
  const minutes = toDurationMinutes(breakDuration);
  const valid = label.trim() && minutes && (label.trim() !== type.label || active !== type.active || minutes !== savedMinutes);
  return <form className="promoter-break-row" onSubmit={event => {
    event.preventDefault();
    if (valid) save('/admin/break-types/' + type.id, 'PUT', { label: label.trim(), active, durationMinutes: minutes }, 'Break type saved.');
  }}>
    <label>Break type name<input value={label} maxLength={80} disabled={busy}
      onChange={event => setLabel(event.target.value)} required /></label>
    <DurationFields value={breakDuration} onChange={setBreakDuration} disabled={busy} />
    <label><input type="checkbox" checked={active} disabled={busy}
      onChange={event => setActive(event.target.checked)} /> Available to promoters</label>
    <button className="plain" disabled={busy || !valid}>Save</button>
  </form>;
}
