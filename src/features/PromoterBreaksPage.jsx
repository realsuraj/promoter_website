import React, { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { repository, request } from '../core/api.js';
import { businessDateKey } from '../core/businessTime.js';
import './inventory-management.css';
import './promoter-breaks.css';

function PromoterSelect({ value, onChange, promoters, empty }) {
  return <label>Promoter<select value={value} onChange={event => onChange(event.target.value)}>
    <option value="">{empty}</option>
    {promoters.map(row => <option key={row.id} value={row.id}>{row.name} ({row.employeeCode})</option>)}
  </select></label>;
}

function duration(seconds) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds % 3600 / 60);
  return [hours ? hours + 'h' : '', minutes || hours ? minutes + 'm' : '', seconds % 60 + 's'].filter(Boolean).join(' ');
}

function timestamp(value, timeZone) {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone, dateStyle: 'medium', timeStyle: 'medium',
  }).format(new Date(value));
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

function BreakReport({ promoters }) {
  const today = businessDateKey();
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [promoterId, setPromoterId] = useState('');
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState(null);
  const query = new URLSearchParams({ from, to });
  if (promoterId) query.set('promoterId', promoterId);
  const key = query.toString();
  const valid = !!from && !!to && from <= to && to <= today
    && (Date.parse(to) - Date.parse(from)) / 86400000 < 93;

  useEffect(() => {
    if (!valid) return;
    const controller = new AbortController();
    request('/admin/breaks?' + key, 'GET', undefined, true, { signal: controller.signal })
      .then(rows => { if (!controller.signal.aborted) setResult({ key, revision, rows }); })
      .catch(error => {
        if (!controller.signal.aborted) setResult({ key, revision, error: error.message });
      });
    return () => controller.abort();
  }, [key, revision, valid]);

  const current = valid && result?.key === key && result.revision === revision ? result : null;
  const rows = current?.rows || [];
  const total = rows.reduce((sum, row) => sum + row.entry.durationSeconds, 0);
  return <section className="panel promoter-break-panel" aria-label="Break log">
    <div className="promoter-break-fields">
      <label>From<input type="date" value={from} max={today} onChange={event => setFrom(event.target.value)} /></label>
      <label>To<input type="date" value={to} max={today} onChange={event => setTo(event.target.value)} /></label>
      <PromoterSelect value={promoterId} onChange={setPromoterId} promoters={promoters} empty="All promoters" />
      <button type="button" className="plain" onClick={() => setRevision(value => value + 1)}><RefreshCw />Refresh</button>
    </div>
    {!valid ? <p className="error" role="alert">Choose a date range of up to 93 days ending today or earlier.</p>
      : current?.error ? <p className="error" role="alert">{current.error}</p>
      : !current ? <p role="status">Loading breaks…</p>
      : <>
        <p><strong>{rows.length}</strong> breaks · <strong>{duration(total)}</strong> total logged time
          {rows.some(row => !row.entry.endedAt) && ' including breaks in progress'}</p>
        <div className="inventory-review-table" role="region" aria-label="Recorded breaks" tabIndex={0}>
          <table>
            <thead><tr><th scope="col">Work date</th><th scope="col">Promoter</th><th scope="col">Kiosk</th>
              <th scope="col">Break type</th><th scope="col">Started</th><th scope="col">Ended</th><th scope="col">Duration</th></tr></thead>
            <tbody>{rows.map(({ entry, ...row }) => <tr key={entry.id}>
              <td>{row.workDate}</td><td><strong>{row.promoter}</strong><small>{row.employeeCode}</small></td>
              <td>{row.kiosk}</td><td>{entry.label}</td>
              <td>{timestamp(entry.startedAt, row.timezone)}</td>
              <td>{entry.endedAt ? timestamp(entry.endedAt, row.timezone) : 'In progress'}</td>
              <td>{duration(entry.durationSeconds)}</td>
            </tr>)}
            {!rows.length && <tr><td colSpan={7} className="empty">No breaks recorded for these filters.</td></tr>}</tbody>
          </table>
        </div>
      </>}
  </section>;
}

function BreakSettings({ promoters }) {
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
        <label>New break name<input value={newLabel} maxLength={80} disabled={busy}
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
    <label>Break name<input value={label} maxLength={80} disabled={busy}
      onChange={event => setLabel(event.target.value)} required /></label>
    <DurationFields value={breakDuration} onChange={setBreakDuration} disabled={busy} />
    <label><input type="checkbox" checked={active} disabled={busy}
      onChange={event => setActive(event.target.checked)} /> Available to promoters</label>
    <button className="plain" disabled={busy || !valid}>Save</button>
  </form>;
}

export default function PromoterBreaksPage() {
  const [view, setView] = useState('log');
  const [promoters, setPromoters] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    repository('promoters').list()
      .then(rows => { if (current) setPromoters(rows); })
      .catch(error => { if (current) setError(error.message); });
    return () => { current = false; };
  }, []);
  return <div className="inventory-review">
    <div className="pagehead"><div><h1>Promoter Breaks</h1><p>Review breaks recorded during shifts and configure available break types.</p></div></div>
    <div className="promoter-break-views" role="group" aria-label="Promoter breaks view">
      <button aria-pressed={view === 'log'} className={view === 'log' ? 'blue' : 'plain'} onClick={() => setView('log')}>Break log</button>
      <button aria-pressed={view === 'settings'} className={view === 'settings' ? 'blue' : 'plain'} onClick={() => setView('settings')}>Break settings</button>
    </div>
    {error && <p className="error" role="alert">Could not load the promoter list. {error}</p>}
    {view === 'log' ? <BreakReport promoters={promoters} /> : <BreakSettings promoters={promoters} />}
  </div>;
}
