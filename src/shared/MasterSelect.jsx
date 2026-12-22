import React, { useEffect, useId, useRef, useState } from 'react';
import { Plus, X } from 'lucide-react';
import LocationCityFields from './LocationCityFields.jsx';
import { indiaStates, indiaCities } from '../features/indiaLocations.js';

/** Select an existing master record or create one without leaving the form. */
export default function MasterSelect({ label, singular, options, value, onChange, onCreate, disabled = false,
  loading = false, error = '', maxLength = 160, onEditingChange, required = true }) {
  const displayName = singular === 'location' ? 'store' : singular;
  const id = useId();
  const mounted = useRef(true);
  const editingCallback = useRef(onEditingChange);
  editingCallback.current = onEditingChange;
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [failure, setFailure] = useState('');
  const [creating, setCreating] = useState(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; editingCallback.current?.(false, id); };
  }, [id]);

  function edit(open) {
    setAdding(open);
    setFailure('');
    setName('');
    setCity('');
    onEditingChange?.(open, id);
  }

  async function create() {
    if (creating) return;
    const normalized = name.trim().replace(/\s+/g, ' ');
    if (!normalized || normalized.length > maxLength) {
      setFailure(`Enter a ${displayName} name of up to ${maxLength} characters.`);
      return;
    }
    setCreating(true);
    setFailure('');
    try {
      const existing = options.find(option => option.name.trim().replace(/\s+/g, ' ').toLowerCase() === normalized.toLowerCase());
      if (!existing && singular === 'location') {
        const state = (await indiaStates()).find(item => city.endsWith(', ' + item.name));
        if (!state || !(await indiaCities(state.iso2)).some(name => `${name}, ${state.name}` === city)) {
          throw new Error('Select a valid city and state.');
        }
      }
      const saved = existing || await onCreate(normalized, city);
      if (mounted.current) {
        onChange(saved.id, saved);
        edit(false);
      }
    } catch (problem) {
      if (mounted.current) setFailure(problem.message);
    } finally {
      if (mounted.current) setCreating(false);
    }
  }

  return <div className="master-select-field">
    <label htmlFor={id}>{label}</label>
    <select id={id} value={value || ''} required={required} disabled={disabled || loading || creating}
      aria-describedby={error ? `${id}-error` : undefined}
      onChange={event => event.target.value === '__add_new__' ? edit(true) : onChange(event.target.value)}>
      <option value="">{loading ? `Loading ${displayName} list...` : `Select ${displayName}`}</option>
      {value && !options.some(option => option.id === value) && <option value={value}>Current {singular} — reload list</option>}
      {options.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
      {!disabled && onCreate && <option value="__add_new__">+ Add new {singular}...</option>}
    </select>
    {error && <span className="master-error" id={`${id}-error`} role="alert">{error}</span>}
    {adding && <div className="master-create" role="group" aria-label={`Add new ${displayName}`}>
      <label htmlFor={`${id}-name`}>New {singular} name</label>
      <input id={`${id}-name`} autoFocus maxLength={maxLength} value={name} disabled={creating}
        onChange={event => setName(event.target.value)}
        onKeyDown={event => {
          if (event.key === 'Enter') { event.preventDefault(); event.stopPropagation(); void create(); }
          if (event.key === 'Escape' && !creating) { event.preventDefault(); event.stopPropagation(); edit(false); }
        }} />
      {singular === 'location' && <LocationCityFields value={city} onChange={setCity} disabled={creating} />}
      {failure && <span className="master-error" role="alert">{failure}</span>}
      <div className="master-create-actions">
        <button type="button" className="plain" disabled={creating} onClick={() => edit(false)}><X />Cancel</button>
        <button type="button" className="blue" disabled={creating} onClick={create}><Plus />{creating ? 'Adding...' : `Add ${displayName}`}</button>
      </div>
      <small>Saved in the shared {singular} list and selected for this form.</small>
    </div>}
  </div>;
}
