import React from 'react';
import { MapPin } from 'lucide-react';
import { UNASSIGNED } from './dashboardAnalysis.js';

const percent = new Intl.NumberFormat('en-IN', { style: 'percent', maximumFractionDigits: 1 }).format;
const count = new Intl.NumberFormat('en-IN').format;

function duration(seconds) {
  if (seconds < 60) return count(seconds) + 's';
  const minutes = Math.floor(seconds / 60);
  return minutes < 60 ? count(minutes) + 'm' : `${count(Math.floor(minutes / 60))}h ${minutes % 60}m`;
}

export function KioskInKpi({ presence, unavailable }) {
  const total = presence ? presence.kioskInSeconds + presence.kioskOutSeconds : 0;
  return <section className="panel dashboard-kpi sky">
    <div><h2>Kiosk in share</h2><span className="dashboard-kpi-icon"><MapPin size={18} aria-hidden="true" /></span></div>
    <strong>{total ? percent(presence.kioskInSeconds / total) : '—'}</strong>
    <small>{total
      ? `${duration(presence.kioskInSeconds)} in · ${duration(presence.kioskOutSeconds)} out`
      : presence ? 'No usable GPS time' : unavailable}</small>
  </section>;
}

export default function KioskPresenceCharts({ presence, roster = [], kiosk, promoterId, unavailable }) {
  const entries = new Map();
  for (const person of roster) {
    if (promoterId && person.id !== promoterId) continue;
    if (kiosk && (person.locationId || UNASSIGNED) !== kiosk) continue;
    entries.set(person.id, { id: person.id, name: person.name, detail: person.employeeCode });
  }
  for (const person of presence?.promoters || []) entries.set(person.id, person);
  const promoters = [...entries.values()].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));

  return <section className="panel dashboard-panel dashboard-kiosk-panel">
    <header className="dashboard-panel-heading">
      <div><h2>Kiosk in and out by promoter</h2><p>Estimated time from usable GPS samples during punch-ins. Time without usable GPS is excluded.</p></div>
    </header>
    {!presence || !promoters.length
      ? <p className="dashboard-empty">{presence ? 'No promoters match this selection.' : unavailable}</p>
      : <div className="dashboard-kiosk-charts">
        {promoters.map(person => {
          const inside = person.kioskInSeconds ?? 0;
          const outside = person.kioskOutSeconds ?? 0;
          const total = inside + outside;
          const share = total ? inside / total : 0;
          return <article className="dashboard-kiosk-chart" key={person.id}>
            <header><h3>{person.name}</h3>{person.detail && <small>{person.detail}</small>}</header>
            {total > 0 ? <div className="dashboard-kiosk-chart-body">
              <div className="dashboard-kiosk-pie" style={{ '--inside-share': share * 100 + '%' }} aria-hidden="true">
                <strong>{percent(share)}</strong><small>In</small>
              </div>
              <dl>
                <div><dt>Kiosk in</dt><dd>{duration(inside)} · {percent(share)}</dd></div>
                <div><dt>Kiosk out</dt><dd>{duration(outside)} · {percent(1 - share)}</dd></div>
              </dl>
            </div> : <p>No usable GPS time</p>}
          </article>;
        })}
      </div>}
  </section>;
}
