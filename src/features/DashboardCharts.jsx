import React, { useEffect, useMemo, useState } from 'react';
import { request } from '../core/api.js';
import { analyzeStockHistory, dayDate, shareBreakdown, UNASSIGNED } from './dashboardAnalysis.js';
import { dashboardChartColor } from './dashboardChartColors.js';

const date = new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', dateStyle: 'medium' });
const tick = new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', month: 'short', day: 'numeric' });
const count = new Intl.NumberFormat('en-IN').format;
const percent = new Intl.NumberFormat('en-IN', { style: 'percent', maximumFractionDigits: 1 }).format;
export const bucketLabel = bucket => date.formatRange(dayDate(bucket.first), dayDate(bucket.last));
const hours = minutes => {
  const rounded = Math.round(minutes);
  return `${count(Math.floor(rounded / 60))}h ${rounded % 60}m`;
};
const hourAxis = minutes => minutes < 60 ? count(minutes) + 'm' : count(Math.round(minutes / 6) / 10) + 'h';
const workMetrics = {
  work: { label: 'Work time', format: hours, axis: hourAxis },
  verified: { label: 'Verified store time', format: hours, axis: hourAxis },
  people: { label: 'Promoters with activity', format: count, axis: count },
};

export function ShareChart({ rows, format = count, totalLabel, label, empty, renderDetail, compact = false, colorFor, ascending = false, onSelect, fullPie = false, maxSlices = 5 }) {
  const { slices, total } = shareBreakdown(rows, maxSlices, ascending);
  const [selected, setSelected] = useState(undefined);
  const [preview, setPreview] = useState(undefined);
  const picked = slices.find(slice => slice.id === selected);
  const highlighted = slices.find(slice => slice.id === preview) || picked;
  const toggle = id => {
    setSelected(current => current === id ? undefined : id);
    onSelect?.(id);
  };
  const color = (slice, index) => colorFor?.(slice.id) || dashboardChartColor(index);
  if (!slices.length) return <p className="dashboard-empty">{empty}</p>;

  return <div className={'dashboard-share' + (compact ? ' dashboard-share-compact' : '') + (fullPie ? ' dashboard-share-full-pie' : '')} role="group" aria-label={label}>
    <div className="dashboard-share-graphic">
      <svg viewBox="0 0 160 160" aria-hidden="true">
        {fullPie && highlighted && <circle
          className="dashboard-share-active-outline"
          cx="80" cy="80" r="40" pathLength="100" fill="none" stroke="var(--surface)"
          strokeWidth="86" strokeDasharray={highlighted.share * 100 + ' 100'}
          strokeDashoffset={-highlighted.offset * 100}
          transform="rotate(-90 80 80)" />}
        {slices.map((slice, index) => <circle key={slice.id ?? 'other'} className="dashboard-share-slice"
          cx="80" cy="80" r={fullPie ? 40 : 63} pathLength="100" fill="none" strokeWidth={fullPie ? 80 : 25}
          stroke={color(slice, index)} strokeDasharray={slice.share * 100 + ' 100'} strokeDashoffset={-slice.offset * 100}
          transform="rotate(-90 80 80)" data-muted={Boolean(highlighted && highlighted !== slice)}
          data-highlighted={Boolean(highlighted && highlighted === slice)}
          onPointerEnter={() => setPreview(slice.id)} onPointerLeave={() => setPreview(undefined)} onClick={() => toggle(slice.id)} />)}
        {fullPie && slices.map(slice => {
          const angle = (-90 + slice.offset * 360) * Math.PI / 180;
          return <line key={`divider-${slice.id ?? 'other'}`} className="dashboard-share-divider"
            x1="80" y1="80" x2={80 + Math.cos(angle) * 80} y2={80 + Math.sin(angle) * 80} />;
        })}
        {fullPie && slices.filter(slice => slice.share >= .08).map(slice => {
          const angle = (-90 + (slice.offset + slice.share / 2) * 360) * Math.PI / 180;
          return <text key={`percentage-${slice.id ?? 'other'}`} className="dashboard-share-percentage"
            x={80 + Math.cos(angle) * 46} y={80 + Math.sin(angle) * 46}
            textAnchor="middle" dominantBaseline="central">{percent(slice.share)}</text>;
        })}
      </svg>
      {!fullPie && <div className="dashboard-share-center" aria-hidden="true">
        <strong>{highlighted ? percent(highlighted.share) : format(total)}</strong>
        <small title={highlighted?.name}>{highlighted?.name || totalLabel}</small>
      </div>}
    </div>
    <ul className="dashboard-share-legend">
      {slices.map((slice, index) => <li key={slice.id ?? 'other'}>
        <button type="button" aria-pressed={slice.id === selected} className="dashboard-share-key"
          onPointerEnter={() => setPreview(slice.id)} onPointerLeave={() => setPreview(undefined)}
          onFocus={() => setPreview(slice.id)} onBlur={() => setPreview(undefined)} onClick={() => toggle(slice.id)}>
          <span className="dashboard-share-swatch" style={{ backgroundColor: color(slice, index) }} aria-hidden="true" />
          <span className="dashboard-share-name" title={slice.name}>{slice.name}{slice.detail && <small>{slice.detail}</small>}</span>
          <span className="dashboard-share-value"><strong>{format(slice.value)}</strong><small>{percent(slice.share)}</small></span>
        </button>
      </li>)}
    </ul>
    {picked && <div className="dashboard-share-detail">
      <p role="status"><strong>{picked.name}</strong> · {format(picked.value)} · {percent(picked.share)} of {totalLabel}</p>
      {picked.members ? <ul className="dashboard-share-members">{picked.members.map(row => <li key={row.id}>
        {renderDetail ? <details>
          <summary>{row.name}{row.detail && <small>{row.detail}</small>}</summary>
          {renderDetail(row)}
        </details> : <span>{row.name}{row.detail && <small>{row.detail}</small>}</span>}
        <strong>{format(row.value)}</strong>
      </li>)}</ul> : renderDetail?.(picked)}
    </div>}
  </div>;
}

export function Timeline({ buckets, kind, metric, format, axis = format, label, onDrill }) {
  const [active, setActive] = useState(null);
  const stockChart = kind === 'stock';
  const barChart = stockChart || kind === 'units';
  const points = buckets.map(bucket => stockChart ? bucket.close : bucket[metric]);
  const highest = Math.max(1, ...points.map(value => value ?? 0));
  const max = barChart ? Math.ceil(highest * 1.15) : highest;
  const picked = buckets.find(bucket => bucket.first === active);
  const width = buckets.length * 32;
  const selectedDate = picked && bucketLabel(picked);
  let line = '';
  if (kind === 'line') {
    buckets.forEach((bucket, index) => {
      if (!bucket.records) return;
      const command = buckets[index - 1]?.records ? 'L' : 'M';
      line += `${command}${index * 32 + 16},${160 - points[index] / max * 160} `;
    });
  }
  const describe = bucket => {
    if (kind === 'line') return bucket.records ? format(bucket[metric]) : 'No saved workdays';
    if (kind === 'units') return format(bucket.units) + ' units sold';
    if (bucket.open == null) return 'No stock history';
    return `Open ${format(bucket.open)} · High ${format(bucket.high)} · Low ${format(bucket.low)} · Close ${format(bucket.close)}`
      + (bucket.firstObserved == null ? '' : ` · First balance recorded ${date.format(dayDate(bucket.firstObserved))}`);
  };
  return <>
    <div className="dashboard-timeline" role="region" aria-label={label} tabIndex={0}>
      <div className="dashboard-timeline-axis" aria-hidden="true"><span>{axis(max)}</span>{barChart && <span>{axis(Math.round(max / 2))}</span>}<span>0</span></div>
      <div className="dashboard-timeline-plot" style={{ minWidth: Math.max(175, barChart ? buckets.length * 54 : width) }}>
        {kind === 'line' && <svg className="dashboard-line" viewBox={`0 0 ${width} 160`} preserveAspectRatio="none" aria-hidden="true">
          <path d={line} vectorEffect="non-scaling-stroke" />
        </svg>}
        {buckets.map((bucket, index) => <button key={bucket.first} type="button" className="dashboard-timeline-point"
          aria-label={bucketLabel(bucket) + ', ' + describe(bucket)} aria-pressed={bucket.first === active}
          onClick={() => setActive(active === bucket.first ? null : bucket.first)}>
          <span className="dashboard-timeline-track" aria-hidden="true">
            {kind === 'line' && Boolean(bucket.records) && <span className="dashboard-line-dot"
              style={{ bottom: points[index] / max * 100 + '%' }} />}
            {barChart && points[index] != null && <>
              <span className="dashboard-stock-bar" style={{ height: points[index] / max * 100 + '%' }} />
              <span className="dashboard-stock-bar-value" style={{ bottom: 'calc(' + points[index] / max * 100 + '% + 4px)' }}>{format(points[index])}</span>
            </>}
          </span>
          <span className="dashboard-chart-date" aria-hidden="true">{tick.format(dayDate(bucket.first))}</span>
        </button>)}
      </div>
    </div>
    {(kind !== 'units' || picked) && <p className="dashboard-chart-detail" aria-live="polite">
      {picked ? <><strong>{selectedDate}</strong> · {describe(picked)}</> : 'Select a chart point to see exact values.'}
    </p>}
    {picked && onDrill && (picked.first !== buckets[0].first || picked.last !== buckets.at(-1).last) && <button type="button" className="plain dashboard-expand"
      onClick={() => onDrill(dayDate(picked.first).toISOString().slice(0, 10), dayDate(picked.last).toISOString().slice(0, 10))}>Use these dates</button>}
  </>;
}

export function PromoterActivity({ presence, view, onView, metric, onMetric, onDrill, onPromoter, promoterId, scope }) {
  const pie = view === 'pie';
  const selectedMetric = pie && metric === 'people' ? 'work' : metric;
  const { label, format, axis } = workMetrics[selectedMetric];
  return <>
    <div className="dashboard-chart-tools">
      <div className="dashboard-presets" role="group" aria-label="Promoter chart view">
        <button type="button" aria-pressed={pie} onClick={() => onView('pie')}>Work share</button>
        <button type="button" aria-pressed={!pie} onClick={() => onView('trend')}>Over time</button>
      </div>
      <select aria-label="Promoter activity metric" value={selectedMetric} onChange={event => onMetric(event.target.value)}>
        {Object.entries(workMetrics).filter(([key]) => !pie || key !== 'people').map(([key, option]) =>
          <option key={key} value={key}>{option.label}</option>)}
      </select>
      {promoterId && <button type="button" className="plain dashboard-chart-reset" onClick={() => onPromoter('')}>Show all promoters</button>}
    </div>
    {pie ? <ShareChart key={scope + selectedMetric} rows={presence.promoters.map(row => ({ ...row, value: row[selectedMetric] }))}
      format={format} totalLabel={label.toLowerCase()} label="Promoter working time pie chart" empty={'No ' + label.toLowerCase() + ' was recorded for this selection.'}
      renderDetail={row => <>
        <p>{count(row.activeShifts)} shifts with activity · {hours(row.work)} work time · {hours(row.verified)} verified store time</p>
        {row.endedShifts > 0 && <p>{count(row.endedShifts - row.belowTarget)} of {count(row.endedShifts)} ended shifts met the verified-time target.</p>}
        {!promoterId && row.id !== UNASSIGNED && <button className="plain dashboard-expand" type="button" onClick={() => onPromoter(row.id)}>Filter to {row.name}</button>}
      </>} />
      : presence.buckets.some(bucket => bucket.records) ?
        <Timeline key={scope} buckets={presence.buckets} kind="line" metric={selectedMetric} format={format} axis={axis} label="Promoter activity line chart" onDrill={onDrill} />
      : <p className="dashboard-empty">No saved workdays for this selection.</p>}
    <dl className="dashboard-insights dashboard-chart-summary">
      <div><dt>Promoters with activity</dt><dd>{count(presence.recorded)}</dd></div>
      <div><dt>Total work time</dt><dd>{hours(presence.work)}</dd></div>
      <div><dt>Total verified store time</dt><dd>{hours(presence.verified)}</dd></div>
      <div><dt>Ended shifts meeting target</dt><dd>{presence.endedShifts ? percent((presence.endedShifts - presence.belowTarget) / presence.endedShifts) : '—'}</dd>
        <small>{presence.endedShifts ? `${count(presence.endedShifts - presence.belowTarget)} of ${count(presence.endedShifts)} shifts` : 'No ended shifts with a target'}</small></div>
    </dl>
  </>;
}

export function StockTimeline({ stock, period, kiosk, valid, revision, initialStock }) {
  const [localKiosk, setLocalKiosk] = useState(initialStock?.locationId || '');
  const [product, setProduct] = useState(initialStock?.productId || '');
  const [result, setResult] = useState(null);
  const kiosks = useMemo(() => [...new Map((stock?.balances || []).map(row => [row.locationId, row.kiosk]))]
    .sort(([, a], [, b]) => String(a).localeCompare(String(b))), [stock]);
  const locationId = kiosk || (kiosks.some(([id]) => id === localKiosk) ? localKiosk : kiosks[0]?.[0]);
  const options = useMemo(() => (stock?.balances || []).filter(row => row.locationId === locationId), [stock, locationId]);
  const selected = options.find(row => row.productId === product) || options.find(row => row.stock > 0) || options[0];
  const productId = selected?.productId;
  const { from, to, grouping } = period;
  const path = valid && productId && locationId && '/admin/kiosk-stock-history?' + new URLSearchParams({ from, to, productId, locationId });
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    request(path, 'GET', undefined, true, { signal: controller.signal }).then(
      data => { if (!controller.signal.aborted) setResult({ path, revision, data }); },
      () => { if (!controller.signal.aborted) setResult({ path, revision, error: true }); },
    );
    return () => controller.abort();
  }, [path, revision]);
  const current = path && result?.path === path && result.revision === revision ? result : null;
  const buckets = current?.data && analyzeStockHistory(current.data, { from, to, grouping });
  return <>
    <div className="dashboard-filter-fields dashboard-chart-tools">
      {!kiosk && <label>Stock store<select value={locationId || ''} onChange={event => setLocalKiosk(event.target.value)}>
        {kiosks.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select></label>}
      <label>Stock product<select value={productId || ''} onChange={event => setProduct(event.target.value)}>
        {options.map(row => <option key={row.id} value={row.productId}>{row.name}{row.detail ? ` · ${row.detail}` : ''}</option>)}
      </select></label>
      {selected && <span className="dashboard-stock-balance"><strong>{selected.stock == null ? 'Stock not entered' : count(selected.stock) + ' available now'}</strong>
        <small>{count(selected.minimum)} minimum · {selected.kiosk}</small></span>}
    </div>
    {!valid ? <p className="dashboard-empty">Select a valid reporting period.</p>
      : !selected ? <p className="dashboard-empty">No active products with stock data for this store.</p>
      : !current ? <p className="dashboard-empty" role="status">Loading stock history…</p>
      : current.error ? <p className="dashboard-empty" role="status">Stock history is unavailable. Use Refresh to try again.</p>
      : buckets.some(bucket => bucket.open != null) ?
        <><Timeline key={path + grouping} kind="stock" buckets={buckets} label="Closing stock bar chart" format={count} />
          <div className="dashboard-stock-legend"><span>Closing stock</span></div></>
      : <p className="dashboard-empty">No stock balances were recorded for this selection by the end of the period.</p>}
  </>;
}
