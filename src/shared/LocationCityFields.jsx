import React, { useEffect, useId, useState } from 'react';
import { indiaStates, indiaCities } from '../features/indiaLocations.js';

export default function LocationCityFields({ value, onChange, disabled = false }) {
  const id = useId();
  const [states, setStates] = useState([]);
  const [stateCode, setStateCode] = useState('');
  const [cities, setCities] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    indiaStates().then(items => {
      if (!active) return;
      setStates(items);
      setStateCode(items.find(state => value?.endsWith(', ' + state.name))?.iso2 || '');
    }).catch(() => { if (active) setError('Could not load states. Reopen the form to retry.'); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    let active = true;
    setCities([]);
    setError('');
    if (stateCode) indiaCities(stateCode).then(items => {
      if (active) setCities(items);
    }).catch(() => { if (active) setError('Could not load cities. Select the state again.'); });
    return () => { active = false; };
  }, [stateCode]);
  const state = states.find(item => item.iso2 === stateCode);
  const options = state ? cities.map(city => `${city}, ${state.name}`) : [];
  return <>
    <label>State / UT<select required disabled={disabled} value={stateCode} onChange={event => {
      setStateCode(event.target.value); setCities([]); onChange('');
    }}><option value="">Select state</option>{states.map(item => <option key={item.iso2} value={item.iso2}>{item.name}</option>)}</select></label>
    <label>City<input list={id} required readOnly={disabled} value={value || ''} placeholder="Search city" autoComplete="off"
      ref={input => input?.setCustomValidity(disabled || !value || options.includes(value) ? '' : 'Select a city from the list.')}
      onChange={event => onChange(event.target.value)} />
      <datalist id={id}>{options.map(city => <option key={city} value={city} />)}</datalist>
    </label>
    {error && <small role="alert">{error}</small>}
  </>;
}
