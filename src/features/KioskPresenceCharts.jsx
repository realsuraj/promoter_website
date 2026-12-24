import React, { useEffect, useRef, useState } from 'react';
import { CalendarDays, MapPin } from 'lucide-react';
import { dayDate } from './dashboardAnalysis.js';
import { dashboardChartColor } from './dashboardChartColors.js';


const percent = new Intl.NumberFormat('en-IN', { style: 'percent', maximumFractionDigits: 1 }).format;
const count = new Intl.NumberFormat('en-IN').format;
const shortDate = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const reportDate = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

function duration(seconds) {
  if (seconds < 60) return count(seconds) + 's';
  const minutes = Math.floor(seconds / 60);
  return minutes < 60 ? count(minutes) + 'm' : `${count(Math.floor(minutes / 60))}h ${minutes % 60}m`;
}

const totalDuration = ({ inside, outside, missing }) => inside + outside + missing;

export function KioskInKpi({ presence, unavailable }) {
  const total = presence ? presence.kioskInSeconds + presence.kioskOutSeconds : 0;
  return <section className="panel dashboard-kpi sky">
    <div><h2>Store in share</h2><span className="dashboard-kpi-icon"><MapPin size={18} aria-hidden="true" /></span></div>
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
  const [hovered, setHovered] = useState(null);
  const chartRef = useRef(null);
  const tooltipRef = useRef(null);
  const activeGroupRef = useRef(null);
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
    Math.max(max, entry.values ? totalDuration(entry.values) : 0), highest), 0);
  const ticks = attendanceTicks(peak);
  const max = ticks[0];
  const picked = groups.find(group => group.first === selected);
  const active = groups.find(group => group.first === (hovered ?? selected));
  const grouped = groups.some(group => group.first !== group.last);
  const groupDate = group => shortDate.formatRange(dayDate(group.first), dayDate(group.last));
  const describeTime = values => values
    ? 'In ' + duration(values.inside) + ', Out ' + duration(values.outside) +
      ', GPS unavailable ' + duration(values.missing) + ', Total ' + duration(totalDuration(values))
    : 'No recorded time';

  useEffect(() => {
    if (!active || !chartRef.current || !tooltipRef.current || !activeGroupRef.current) return undefined;

    const positionTooltip = () => {
      const chart = chartRef.current?.getBoundingClientRect();
      const barGroup = activeGroupRef.current?.getBoundingClientRect();
      const tooltip = tooltipRef.current;
      if (!chart || !barGroup || !tooltip) return;

      const padding = 8;
      const gap = 10;
      tooltip.style.left = `${Math.max(padding, Math.min(
        barGroup.left - chart.left + barGroup.width / 2 - tooltip.offsetWidth / 2,
        chart.width - tooltip.offsetWidth - padding,
      ))}px`;
      tooltip.style.top = `${Math.max(padding, Math.min(
        barGroup.top - chart.top - tooltip.offsetHeight - gap,
        chart.height - tooltip.offsetHeight - padding,
      ))}px`;
    };

    positionTooltip();
    const scroller = chartRef.current.querySelector('.dashboard-trend-scroll');
    window.addEventListener('resize', positionTooltip);
    scroller?.addEventListener('scroll', positionTooltip);
    return () => {
      window.removeEventListener('resize', positionTooltip);
      scroller?.removeEventListener('scroll', positionTooltip);
    };
  }, [active?.first, people.length]);

  return <div className="dashboard-grouped-frame dashboard-attendance-frame">
    <div className="dashboard-product-chart" ref={chartRef}>
    {active?.entries.some(({ values }) => values) && <div className="dashboard-product-hover-values" ref={tooltipRef} aria-live="polite">
      {active.entries.filter(({ values }) => values).map(({ person, values }) => <React.Fragment key={person.id}>
        <span style={{ color: person.color }}><i aria-hidden="true" /><b>{person.name.trim().split(/\s+/)[0]} · In {duration(values.inside)}</b></span>
        {values.outside > 0 && <span style={{ color: person.color }}><i className="dashboard-attendance-out" aria-hidden="true" /><b>Out {duration(values.outside)}</b></span>}
        {values.missing > 0 && <span className="dashboard-attendance-gap-label"><i className="dashboard-attendance-unavailable" aria-hidden="true" /><b>GPS {duration(values.missing)}</b></span>}
      </React.Fragment>)}
    </div>}
    <div className="dashboard-trend-scroll" role="region" aria-label="Promoter store attendance stacked bar chart" tabIndex={0}>
      <div className="dashboard-chart dashboard-grouped-plot">
        <div className="dashboard-chart-scale" aria-hidden="true">
          {ticks.map(tick => <span key={tick}>{tick % 3600 === 0 ? count(tick / 3600) + 'h' : duration(tick)}</span>)}
        </div>
        <div className="dashboard-chart-groups" data-grouped={grouped} style={{
          '--grid-steps': ticks.length - 1,
          gridTemplateColumns: 'repeat(' + groups.length + ', minmax(0, 1fr))',
        }}>
          {groups.map(group => <button key={group.first} type="button" className="dashboard-chart-group dashboard-attendance-group"
            ref={active?.first === group.first ? activeGroupRef : null}
            aria-label={groupDate(group) + ', ' + group.entries.map(({ person, values }) => person.name + ': ' + describeTime(values)).join('; ')}
            aria-pressed={selected === group.first}
            onPointerEnter={() => setHovered(group.first)}
            onPointerLeave={() => setHovered(null)}
            onFocus={() => setHovered(group.first)}
            onBlur={() => setHovered(null)}
            onClick={() => setSelected(current => current === group.first ? null : group.first)}>
            <span className="dashboard-attendance-stacks" aria-hidden="true">
              {group.entries.map(entry => {
                const total = entry.values ? totalDuration(entry.values) : 0;
                return <span className="dashboard-attendance-column" key={entry.person.id}>
                  {total > 0 &&
                    <span className="dashboard-attendance-stack" style={{ height: total / max * 100 + '%' }}>
                      <span style={{ height: entry.values.inside / total * 100 + '%', background: entry.person.color }} />
                      <span className="dashboard-attendance-out" style={{
                        height: entry.values.outside / total * 100 + '%',
                        '--attendance-out-color': entry.person.color,
                      }} />
                      {entry.values.missing > 0 && <span className="dashboard-attendance-unavailable-bar"
                        style={{ height: entry.values.missing / total * 100 + '%' }} />}
                    </span>}
                  {!total && <span className="dashboard-attendance-empty-bar" />}
                </span>;
              })}
            </span>
            <span className="dashboard-chart-date" aria-hidden="true">{groupDate(group)}</span>
          </button>)}
        </div>
      </div>
    </div>
    </div>
    <div className="dashboard-product-series dashboard-grouped-legend dashboard-attendance-legend">
      <div>{people.map(person => <span key={person.id}>
        <i className="dashboard-attendance-person" style={{ background: person.color }} />
        {person.name.trim().split(/\s+/)[0]}
      </span>)}</div>
      <div>
        <span><i className="dashboard-attendance-in-key" />Inside store</span>
        <span><i className="dashboard-attendance-out" />Outside store</span>
        <span><i className="dashboard-attendance-unavailable" />GPS unavailable</span>
      </div>
    </div>
    {picked && <div className="dashboard-attendance-details" aria-live="polite">
      <strong>{groupDate(picked)}</strong>
      <div>
        {picked.entries.map(({ person, values }) => <span key={person.id}>
          <strong>{person.name}</strong>
          <small>{describeTime(values)}</small>
        </span>)}
      </div>
    </div>}
  </div>;
}
export default function KioskPresenceCharts({ presence, unavailable, colorFor }) {
  const promoters = (presence?.promoters || [])
    .filter(person => presence.gpsByPromoter.has(person.id))
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));

  return <section className="panel dashboard-panel dashboard-kiosk-panel dashboard-paired-chart">
    <header className="dashboard-panel-heading">
      <div><h2>Kiosk time and GPS gaps</h2><p>Tracking breakdown per promoter</p></div>
      {presence?.buckets.length > 0 && <span className="dashboard-attendance-period">
        <CalendarDays size={15} aria-hidden="true" />
        {reportDate.formatRange(dayDate(presence.buckets[0].first), dayDate(presence.buckets.at(-1).last))}
      </span>}
    </header>
    {!presence || !promoters.length
      ? <p className="dashboard-empty">{presence ? 'No attendance duration recorded for this selection.' : unavailable}</p>
      : <KioskTimeTrend buckets={presence.buckets} gpsByPromoter={presence.gpsByPromoter} promoters={promoters} colorFor={colorFor} />}
  </section>;
}
