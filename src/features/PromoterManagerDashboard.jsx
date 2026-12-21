import React, { useEffect, useMemo, useState } from 'react';
import { Clock, MapPin, RefreshCw, ScanLine, Users } from 'lucide-react';
import { repository, request } from '../core/api.js';
import { analyzePresence, offsetDate, rangeLength, todayKey } from './dashboardAnalysis.js';
import { PromoterActivity } from './DashboardCharts.jsx';
import KioskPresenceCharts, { KioskInKpi } from './KioskPresenceCharts.jsx';
import './analytics-dashboard.css';
import './inventory-management.css';

const count = new Intl.NumberFormat('en-IN').format;
const hours = minutes => `${count(Math.floor(minutes / 60))}h ${count(Math.round(minutes % 60))}m`;

function Card({ title, value, note, icon: Icon, tint }) {
  return <article className={`panel dashboard-kpi ${tint || ''}`}><div><h2>{title}</h2><span className="dashboard-kpi-icon"><Icon size={17}/></span></div><strong>{value}</strong><small>{note}</small></article>;
}

export default function PromoterManagerDashboard() {
  const today = todayKey();
  const [period, setPeriod] = useState({ from: today, to: today, grouping: 'auto' });
  const [location, setLocation] = useState('');
  const [promoterId, setPromoterId] = useState('');
  const [roster, setRoster] = useState(null);
  const [rosterError, setRosterError] = useState('');
  const [attendance, setAttendance] = useState(null);
  const [attendanceError, setAttendanceError] = useState('');
  const [revision, setRevision] = useState(0);
  const [view, setView] = useState('trend');
  const [metric, setMetric] = useState('verified');
  const days = rangeLength(period.from, period.to);
  const valid = Number.isFinite(days) && days >= 1 && days <= 93 && period.to <= today;
  const scope = JSON.stringify([period.from, period.to, location, promoterId, revision]);
  const attendanceKey = JSON.stringify([period.from, period.to, promoterId, revision]);

  useEffect(() => {
    const refresh = () => setRevision(value => value + 1);
    window.addEventListener('kiosk-records-changed', refresh);
    return () => window.removeEventListener('kiosk-records-changed', refresh);
  }, []);

  useEffect(() => {
    let current = true;
    setRoster(null); setRosterError('');
    Promise.all([repository('promoters').list(), repository('locations').list()])
      .then(([promoters, locations]) => { if (current) setRoster({ promoters, locations }); })
      .catch(error => { if (current) setRosterError(error.message); });
    return () => { current = false; };
  }, [revision]);

  useEffect(() => {
    if (!valid) return;
    const controller = new AbortController();
    setAttendance(null); setAttendanceError('');
    const params = new URLSearchParams({ from: period.from, to: period.to });
    if (promoterId) params.set('promoterId', promoterId);
    request('/admin/attendance?' + params, 'GET', undefined, true, { signal: controller.signal })
      .then(rows => { if (!controller.signal.aborted) setAttendance({ key: attendanceKey, rows }); })
      .catch(error => { if (!controller.signal.aborted) setAttendanceError(error.message); });
    return () => controller.abort();
  }, [valid, period.from, period.to, promoterId, revision, attendanceKey]);

  const currentRoster = roster?.promoters || [];
  const scopedRoster = currentRoster.filter(row => (!location || row.locationId === location) && (!promoterId || row.id === promoterId));
  const activePromoters = scopedRoster.filter(row => row.status === 'Active');
  const presence = useMemo(() => valid && attendance?.key === attendanceKey ? analyzePresence(attendance.rows, {
    ...period, kiosk: location, promoterId,
  }) : null, [valid, attendance, attendanceKey, period, location, promoterId]);
  const records = new Map((presence?.promoters || []).map(row => [row.id, row]));
  const people = new Map(currentRoster.map(row => [row.id, row]));
  const comparison = new Map(scopedRoster.map(row => [row.id, row]));
  for (const row of presence?.promoters || []) if (!comparison.has(row.id)) comparison.set(row.id, people.get(row.id) || { id: row.id, name: row.name, employeeCode: row.detail });
  const rows = [...comparison.values()].sort((a, b) => (records.get(b.id)?.verified || 0) - (records.get(a.id)?.verified || 0) || a.name.localeCompare(b.name));
  const activeWithLocation = activePromoters.filter(row => row.locationId).length;
  const attendanceEmpty = !valid ? 'Select a valid date range.' : attendanceError ? 'Attendance unavailable.' : 'Loading attendance…';
  function selectPeriod(length) { setPeriod({ from: offsetDate(today, 1 - length), to: today, grouping: 'auto' }); }
  function setDates(from, to) { setPeriod(current => ({ ...current, from, to })); }

  return <div className="analysis-dashboard inventory-review">
    <div className="pagehead dashboard-pagehead"><div><h1>Promoter Manager Dashboard</h1><p>Promoter roster, attendance and verified kiosk working time.</p></div><button className="plain" onClick={() => setRevision(value => value + 1)}><RefreshCw/>Refresh</button></div>
    <section className="panel dashboard-filters">
      <div className="dashboard-presets" role="group" aria-label="Reporting period">
        {[[1, 'Today'], [7, 'Last 7 days'], [30, 'Last 30 days']].map(([length, caption]) => <button key={length} aria-pressed={period.from === offsetDate(today, 1-length) && period.to === today} onClick={() => selectPeriod(length)}>{caption}</button>)}
      </div>
      <div className="dashboard-filter-fields">
        <label>From (IST)<input type="date" value={period.from} max={today} onChange={event => setDates(event.target.value, period.to)}/></label>
        <label>To (IST)<input type="date" value={period.to} max={today} onChange={event => setDates(period.from, event.target.value)}/></label>
        <label>Kiosk<select value={location} onChange={event => { setLocation(event.target.value); setPromoterId(''); }}><option value="">All kiosks</option>{roster?.locations.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
        <label>Promoter<select value={promoterId} onChange={event => setPromoterId(event.target.value)}><option value="">All promoters</option>{currentRoster.filter(row => !location || row.locationId === location).map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
      </div>
      {!valid && <span className="error" role="alert">Select a valid period of up to 93 days.</span>}
    </section>
    {rosterError && <p className="error" role="alert">Roster unavailable. {rosterError}</p>}
    {attendanceError && valid && <p className="error" role="alert">Attendance unavailable. {attendanceError}</p>}
    <div className="dashboard-kpis dashboard-kpis-five">
      <Card title="Active promoters" icon={Users} tint="sky" value={roster ? count(activePromoters.length) : '—'} note={roster ? `${count(activeWithLocation)} assigned to a kiosk` : 'Current roster'} />
      <Card title="Recorded activity" icon={ScanLine} value={presence ? count(presence.recorded) : '—'} note="Promoters with reported or verified time" />
      <Card title="Reported work time" icon={Clock} tint="lilac" value={presence ? hours(presence.work) : '—'} note="Selected period" />
      <Card title="Verified kiosk time" icon={MapPin} tint="gold" value={presence ? hours(presence.verified) : '—'} note={presence ? `${count(presence.endedShifts - presence.belowTarget)} of ${count(presence.endedShifts)} ended shifts met target` : 'Selected period'} />
      <KioskInKpi presence={presence} unavailable={attendanceEmpty} />
    </div>
    <div className="manager-dashboard-actions"><a href="#promoters">Manage promoters</a><a href="#presence">View presence records</a><a href="#promoter-photos">Review promoter photos</a></div>
    <section className="panel dashboard-panel inventory-review-section">
      <header className="dashboard-panel-heading"><div><h2>Promoter attendance and working time</h2><p>Compare activity across promoters and days using saved attendance evidence.</p></div></header>
      {presence ? <PromoterActivity presence={presence} view={view} onView={setView} metric={metric} onMetric={setMetric} onDrill={setDates} onPromoter={setPromoterId} promoterId={promoterId} scope={scope}/> : <p className="dashboard-empty">{attendanceEmpty}</p>}
    </section>
    <KioskPresenceCharts presence={presence} roster={scopedRoster} kiosk={location}
      promoterId={promoterId} unavailable={attendanceEmpty} />
    <section className="panel dashboard-panel inventory-review-section">
      <header className="dashboard-panel-heading"><div><h2>Promoter performance summary</h2><p>Work and verified time for the selected period with current kiosk assignments.</p></div></header>
      <div className="inventory-review-table" role="region" aria-label="Promoter performance summary" tabIndex={0}><table><thead><tr><th>Promoter</th><th>Current kiosk</th><th>Current status</th><th>Shifts with activity</th><th>Reported work</th><th>Verified time</th><th>Ended shifts meeting target</th><th>Activity</th></tr></thead><tbody>
        {rows.map(row => { const recorded = records.get(row.id); return <tr key={row.id}>
          <td><strong>{row.name}</strong><small>{row.employeeCode}</small></td><td>{row.location || '—'}</td><td>{row.status || '—'}</td>
          <td>{presence ? count(recorded?.activeShifts || 0) : '—'}</td><td>{presence ? hours(recorded?.work || 0) : '—'}</td><td>{presence ? hours(recorded?.verified || 0) : '—'}</td>
          <td>{recorded?.endedShifts ? `${count(recorded.endedShifts-recorded.belowTarget)} / ${count(recorded.endedShifts)}` : '—'}</td>
          <td>{presence && <button className="plain" onClick={() => setPromoterId(row.id)}>{recorded?.activeShifts ? 'View activity' : 'No recorded activity'}</button>}</td>
        </tr>; })}
        {!rows.length && <tr><td colSpan={8} className="empty">{roster ? 'No promoters match the filters.' : rosterError ? 'Roster unavailable.' : 'Loading promoters…'}</td></tr>}
      </tbody></table></div>
    </section>
  </div>;
}
