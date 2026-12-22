import React, { useState } from 'react';
import { MapPin } from 'lucide-react';
import { dayDate } from './dashboardAnalysis.js';
import { dashboardChartColor } from './dashboardChartColors.js';


const percent = new Intl.NumberFormat('en-IN', { style: 'percent', maximumFractionDigits: 1 }).format;
const count = new Intl.NumberFormat('en-IN').format;
const shortDate = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });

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

function attendanceTicks(peak) {
  const rough = Math.max(60, peak / 5);
  const steps = [60, 120, 300, 600, 900, 1800, 3600, 7200, 10800, 14400, 21600, 43200, 86400];
  const step = steps.find(value => value >= rough) ?? Math.ceil(rough / 86400) * 86400;
  const intervals = Math.max(1, Math.ceil(peak / step));
  return Array.from({ length: intervals + 1 }, (_, index) => (intervals - index) * step);
}

function KioskTimeTrend({ buckets, gpsByPromoter, promoters, colorFor }) {
  const [selected, setSelected] = useState(null);
  const people = promoters.map((person, index) => ({
    ...person, color: colorFor?.(person.id) ?? dashboardChartColor(index),
  }));
  const groups = buckets.map(bucket => ({
    ...bucket,
    entries: people.map(person => ({
      person, values: gpsByPromoter.get(person.id)?.get(bucket.first),
    })),
  }));
  const peak = groups.reduce((highest, group) => group.entries.reduce((max, entry) =>
    Math.max(max, (entry.values?.inside ?? 0) + (entry.values?.outside ?? 0)), highest), 0);
  const ticks = attendanceTicks(peak);
  const max = ticks[0];
  const picked = groups.find(group => group.first === selected);
  const grouped = groups.some(group => group.first !== group.last);
  const groupDate = group => shortDate.formatRange(dayDate(group.first), dayDate(group.last));
  const describe = ({ person, values }) => values
    ? person.name + ': In ' + duration(values.inside) + ', Out ' + duration(values.outside) +
      ', Total ' + duration(values.inside + values.outside)
    : person.name + ': GPS unavailable';

  return <div className="dashboard-grouped-frame">
    <div className="dashboard-grouped-caption">GPS-tracked duration</div>
    <div className="dashboard-trend-scroll" role="region" aria-label="Promoter kiosk attendance stacked bar chart" tabIndex={0}>
      <div className="dashboard-chart dashboard-grouped-plot">
        <div className="dashboard-chart-scale" aria-hidden="true">
          {ticks.map(tick => <span key={tick}>{tick === 0 ? '0h' : duration(tick)}</span>)}
        </div>
        <div className="dashboard-chart-groups" data-grouped={grouped} style={{
          '--grid-steps': ticks.length - 1,
          gridTemplateColumns: 'repeat(' + groups.length + ', minmax(0, 1fr))',
          minWidth: groups.length * Math.max(58, promoters.length * 10 + 12),
        }}>
          {groups.map(group => <button key={group.first} type="button" className="dashboard-chart-group dashboard-attendance-group"
            aria-label={groupDate(group) + ', ' + group.entries.map(describe).join('; ')}
            aria-pressed={selected === group.first} onClick={() => setSelected(current => current === group.first ? null : group.first)}>
            <span className="dashboard-attendance-stacks" aria-hidden="true">
              {group.entries.map(entry => {
                const total = entry.values ? entry.values.inside + entry.values.outside : 0;
                return <span className="dashboard-attendance-column" key={entry.person.id} title={groupDate(group) + ' - ' + describe(entry)}>
                  {total > 0 ? <>
                    <span className="dashboard-attendance-stack" style={{ height: total / max * 100 + '%' }}>
                      <span style={{ height: entry.values.inside / total * 100 + '%', background: entry.person.color }} />
                      <span className="dashboard-attendance-out" style={{ height: entry.values.outside / total * 100 + '%' }} />
                    </span>
                    <span className="dashboard-attendance-value" style={{ bottom: 'calc(' + total / max * 100 + '% + 4px)' }}>{duration(total)}</span>
                  </> : <span className="dashboard-attendance-zero" />}
                </span>;
              })}
            </span>
            <span className="dashboard-chart-date" aria-hidden="true">{groupDate(group)}</span>
          </button>)}
        </div>
      </div>
    </div>
    <div className="dashboard-product-series dashboard-grouped-legend">
      {people.map(person => <span key={person.id}><i style={{ background: person.color }} />{person.name}</span>)}
      <span><i className="dashboard-attendance-out" />Outside kiosk</span>
      <span><i className="dashboard-attendance-unavailable" />GPS unavailable</span>
    </div>
    {picked && <div className="dashboard-attendance-details" aria-live="polite">
      <strong>{groupDate(picked)}</strong>
      <div>
        {picked.entries.map(({ person, values }) => <span key={person.id}>
          <strong>{person.name}</strong>
          {values ? <small>In {duration(values.inside)} · Out {duration(values.outside)} · Total {duration(values.inside + values.outside)}</small>
            : <small>GPS unavailable</small>}
        </span>)}
      </div>
    </div>}
  </div>;
}
export default function KioskPresenceCharts({ presence, unavailable, colorFor }) {
  const promoters = (presence?.promoters || [])
    .filter(person => (person.kioskInSeconds ?? 0) + (person.kioskOutSeconds ?? 0) > 0)
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));

  return <section className="panel dashboard-panel dashboard-kiosk-panel dashboard-paired-chart">
    <header className="dashboard-panel-heading">
      <div><h2>Promoter kiosk attendance</h2><p>Kiosk-in time uses each promoter’s color</p></div>
    </header>
    {!presence || !promoters.length
      ? <p className="dashboard-empty">{presence ? 'No usable GPS time recorded for this selection.' : unavailable}</p>
      : <KioskTimeTrend buckets={presence.buckets} gpsByPromoter={presence.gpsByPromoter} promoters={promoters} colorFor={colorFor} />}
  </section>;
}
