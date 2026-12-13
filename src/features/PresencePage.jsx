import React, { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Download, RefreshCw } from 'lucide-react';
import { recordReportExport, request } from '../core/api.js';
import SqlImport from './SqlImport.jsx';

const labels = {
  FULL_DAY:'Full day', HALF_DAY:'Half day', PARTIAL:'Partial', REPORTED_UNVERIFIED:'Reported, awaiting GPS',
  NOT_STARTED:'Not started', NO_VERIFIED_PRESENCE:'No verified presence', UNVERIFIED:'Unverified',
  WITHIN_GEOFENCE:'Present at kiosk', OUTSIDE_GEOFENCE:'Outside kiosk', LOW_ACCURACY:'Low GPS accuracy',
  MOCK_LOCATION:'Mock location', LOCATION_UNCONFIGURED:'Kiosk coordinates missing', OUTSIDE_SHIFT:'Outside shift',
  IMPORTED_UNVERIFIED:'Unverified import', LOCATION_STALE:'GPS update overdue', MISSING:'No sample received',
  PENDING:'Upcoming', AWAITING_SAMPLE:'Awaiting sample',
};
const label = value => labels[value] || String(value || 'Unknown').replaceAll('_',' ');
const today = () => new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date());
const hours = minutes => Math.floor((minutes || 0)/60)+'h '+((minutes || 0)%60)+'m';
const clock = (value,zone) => value ? new Intl.DateTimeFormat('en-IN',{
  timeZone:zone || 'Asia/Kolkata',hour:'2-digit',minute:'2-digit',hour12:false,
}).format(new Date(value)) : '—';
const numeric = (value,digits=1) => value == null ? '—' : Number(value).toFixed(digits);
function Badge({status}) {
  return <span className={'presence-badge '+(['FULL_DAY','WITHIN_GEOFENCE'].includes(status) ? 'presence-good'
    : ['HALF_DAY','PARTIAL','AWAITING_SAMPLE'].includes(status) ? 'presence-warning'
    : ['PENDING','NOT_STARTED'].includes(status) ? 'presence-neutral' : 'presence-issue')}>{label(status)}</span>;
}

function Timeline({day,loading,error}) {
  if (error) return <p className="error" role="alert">{error}</p>;
  if (!day) return <p role="status">{loading ? 'Loading 15-minute updates…' : 'No details available.'}</p>;
  return <div className="presence-details">
    <div className="presence-detail-head"><strong>{day.promoter} · {day.date}</strong>
      <span>{clock(day.shiftStart,day.timezone)}–{clock(day.shiftEnd,day.timezone)} · {day.timezone}</span></div>
    <p>Attendance uses 15-minute GPS checkpoints. Only verified fixes count. Missing, inaccurate and mock locations do not count.
      Reported punch times are shown separately.</p>
    <div className="tablewrap"><table className="presence-timeline">
      <thead><tr><th>Interval</th><th>GPS time</th><th>Presence</th><th>Coordinates</th><th>Accuracy</th><th>Distance</th><th>Counted</th><th>Evidence</th></tr></thead>
      <tbody>{day.intervals.map(slot => {
        const fix=slot.latest;
        return <tr key={slot.from}>
          <td>{clock(slot.from,day.timezone)}–{clock(slot.to,day.timezone)}</td>
          <td>{clock(fix?.capturedAt,day.timezone)}</td><td><Badge status={slot.status} /></td>
          <td>{fix ? <a href={'https://www.google.com/maps?q='+fix.latitude+','+fix.longitude} target="_blank" rel="noopener noreferrer"
            aria-label={'Map for '+clock(fix.capturedAt,day.timezone)}>{numeric(fix.latitude,6)}, {numeric(fix.longitude,6)}</a> : '—'}</td>
          <td>{fix ? numeric(fix.accuracyMeters)+' m' : '—'}</td>
          <td>{fix ? numeric(fix.distanceMeters)+' m' : '—'}</td><td>{slot.creditedMinutes} min</td>
          <td>{fix ? <details><summary>{slot.samples.length} {slot.samples.length===1 ? 'fix' : 'fixes'}</summary>
            {slot.samples.map(sample => <div className="presence-fix" key={sample.eventId}>
              <strong>{clock(sample.capturedAt,day.timezone)} · {label(sample.status)}</strong>
              <span>{numeric(sample.latitude,6)}, {numeric(sample.longitude,6)} · accuracy {numeric(sample.accuracyMeters)} m</span>
              <span>{sample.source} · device {sample.deviceId} · sequence {sample.sequence}</span>
              <span>Received {sample.receivedAt ? new Intl.DateTimeFormat('en-IN',{timeZone:day.timezone,dateStyle:'medium',timeStyle:'short'}).format(new Date(sample.receivedAt)) : '—'}</span>
            </div>)}
          </details> : '—'}</td>
        </tr>;
      })}</tbody>
    </table></div>
    {!!day.outsideShiftSamples.length && <details className="presence-other"><summary>{day.outsideShiftSamples.length} samples outside the assigned shift</summary>
      {day.outsideShiftSamples.map(sample => <p key={sample.eventId}>{clock(sample.capturedAt,day.timezone)} · {label(sample.status)} · {numeric(sample.latitude,6)}, {numeric(sample.longitude,6)}</p>)}
    </details>}
    {!!day.presenceReports.length && <div className="presence-other"><h3>Reported punch times</h3>
      {day.presenceReports.map(report => <p key={report.id}>{clock(report.checkedInAt,day.timezone)}–{report.checkedOutAt ? clock(report.checkedOutAt,day.timezone) : 'Not checked out'} · {report.location}</p>)}
      <small>Reported time does not add GPS-verified attendance.</small>
    </div>}
  </div>;
}

export default function PresencePage() {
  const [from,setFrom]=useState(today);
  const [to,setTo]=useState(today);
  const [promoterId,setPromoterId]=useState('');
  const [promoters,setPromoters]=useState([]);
  const [rows,setRows]=useState([]);
  const [query,setQuery]=useState('');
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [updated,setUpdated]=useState(null);
  const [exporting,setExporting]=useState(false);
  const [open,setOpen]=useState(new Set());
  const [details,setDetails]=useState({});
  const [detailErrors,setDetailErrors]=useState({});
  const openRef=useRef(open);
  const requestVersion=useRef(0);
  const detailRequests=useRef(new Map());
  useEffect(() => { openRef.current=open; },[open]);
  useEffect(() => {
    let active=true;
    request('/admin/promoters').then(list => { if(active) setPromoters(list); }).catch(() => {});
    return () => { active=false; };
  },[]);

  const loadDetail=useCallback(async row => {
    if(detailRequests.current.has(row.id)) return detailRequests.current.get(row.id);
    const pending=request('/admin/attendance/'+encodeURIComponent(row.promoterId)+'/'+row.date)
      .then(day => { setDetails(current => ({...current,[row.id]:day}));setDetailErrors(current => ({...current,[row.id]:''})); })
      .catch(failure => setDetailErrors(current => ({...current,[row.id]:failure.message})))
      .finally(() => detailRequests.current.delete(row.id));
    detailRequests.current.set(row.id,pending);
    return pending;
  },[]);

  const load=useCallback(async (background=false) => {
    const version=++requestVersion.current;
    if(!from || !to || from>to) { setError('Select a valid start and end date.');setLoading(false);return; }
    if(!background) setLoading(true);
    try {
      const params=new URLSearchParams({from,to,...(promoterId ? {promoterId} : {})});
      const list=await request('/admin/attendance?'+params);
      if(version!==requestVersion.current) return;
      setRows(list);setError('');setUpdated(new Date());
      await Promise.all(list.filter(row => openRef.current.has(row.id)).map(loadDetail));
    } catch(failure) { if(version===requestVersion.current) setError(failure.message); }
    finally { if(version===requestVersion.current) setLoading(false); }
  },[from,to,promoterId,loadDetail]);
  useEffect(() => {
    void load();
    const timer=setInterval(() => { if(!document.hidden) void load(true); },30000);
    return () => { clearInterval(timer);requestVersion.current++; };
  },[load]);
  const visible=rows.filter(row => (row.promoter+' '+row.employeeCode+' '+row.location).toLowerCase().includes(query.trim().toLowerCase()));
  function toggle(row) {
    if(!open.has(row.id)) void loadDetail(row);
    setOpen(current => { const next=new Set(current);if(next.has(row.id)) next.delete(row.id);else next.add(row.id);return next; });
  }
  async function exportCsv() {
    setExporting(true);
    setError('');
    try {
      const cell=value => '"'+String(value ?? '').replace(/^[\u0000-\u0020]*[=+@-]/,"'$&").replaceAll('"','""')+'"';
      const data=[['Record type','Attendance day ID','Work date','Promoter','Employee ID','Location','Timezone','Status',
        'Verified minutes','Target minutes','From UTC','To UTC','Captured UTC','Event ID','Latitude','Longitude','Accuracy metres','Distance metres']];
      for (let offset=0;offset<visible.length;offset+=6) {
        const days=await Promise.all(visible.slice(offset,offset+6).map(row =>
          request('/admin/attendance/'+encodeURIComponent(row.promoterId)+'/'+row.date)));
        for (const day of days) {
          const identity=[day.id,day.date,day.promoter,day.employeeCode,day.location,day.timezone];
          data.push(['attendance_day',...identity,label(day.dailyStatus),day.verifiedMinutes,day.expectedMinutes,day.shiftStart,day.shiftEnd]);
          for (const interval of day.intervals) {
            data.push(['interval',...identity,label(interval.status),interval.creditedMinutes,null,interval.from,interval.to]);
            for (const fix of interval.samples) {
              data.push(['location_event',...identity,label(fix.status),null,null,interval.from,interval.to,
                fix.capturedAt,fix.eventId,fix.latitude,fix.longitude,fix.accuracyMeters,fix.distanceMeters]);
            }
          }
          for (const fix of day.outsideShiftSamples) {
            data.push(['location_event',...identity,label(fix.status),null,null,null,null,
              fix.capturedAt,fix.eventId,fix.latitude,fix.longitude,fix.accuracyMeters,fix.distanceMeters]);
          }
          for (const report of day.presenceReports) {
            data.push(['presence',...identity,'Reported punch',null,null,report.checkedInAt,report.checkedOutAt]);
          }
        }
      }
      const filename='attendance-'+from+'-to-'+to+'.csv';
      await recordReportExport('ATTENDANCE',filename,data.length-1,{from,to,promoterId,search:query.slice(0,200)});
      const url=URL.createObjectURL(new Blob(['\uFEFF'+data.map(row => data[0].map((_,index) => cell(row[index])).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
      const link=document.createElement('a');
      link.href=url;
      link.download=filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url),1000);
    } catch (failure) { setError('Could not export attendance. '+failure.message); }
    finally { setExporting(false); }
  }
  return <>
    <div className="pagehead"><h1>Promoter Presence <small>Daily attendance</small></h1><span>Home / Promoter Presence</span></div>
    <SqlImport onImported={() => void load()} />
    <section className="panel presence-panel">
      <div className="toolbar presence-toolbar">
        <label>From<input type="date" value={from} onChange={event => setFrom(event.target.value)} /></label>
        <label>To<input type="date" value={to} onChange={event => setTo(event.target.value)} /></label>
        <label>Promoter<select value={promoterId} onChange={event => setPromoterId(event.target.value)}>
          <option value="">All promoters</option>{promoters.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <button className="plain" onClick={() => void load()} disabled={loading}><RefreshCw />Refresh</button>
        <div className="spacer" />
        <input aria-label="Search attendance" placeholder="Search attendance…" value={query} onChange={event => setQuery(event.target.value)} />
        <button className="blue" onClick={exportCsv} disabled={loading || exporting || !visible.length}><Download />{exporting ? 'Exporting…' : 'Export with intervals'}</button>
      </div>
      <p className="presence-caption">A work date appears after a GPS fix or punch is recorded. Full day uses the assigned target hours and half day starts at half the target.
        {updated && <span> Updated {updated.toLocaleTimeString()} · refreshes every 30 seconds</span>}</p>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="tablewrap"><table>
        <thead><tr><th>Date</th><th>Promoter</th><th>Kiosk</th><th>Attendance</th><th>Verified / target</th><th>Last GPS</th><th>Tracking</th><th>Details</th></tr></thead>
        <tbody>{visible.map(row => <Fragment key={row.id}>
          <tr><td>{row.date}</td><td><strong>{row.promoter}</strong><small className="presence-muted">{row.employeeCode}</small></td>
            <td>{row.location || 'No kiosk assigned'}</td><td><Badge status={row.dailyStatus} /></td>
            <td><strong>{hours(row.verifiedMinutes)}</strong> / {hours(row.expectedMinutes)}<progress max="100" value={row.achievementPercent} aria-label={'Attendance progress for '+row.promoter} /></td>
            <td>{clock(row.lastSampleAt,row.timezone)}<small className="presence-muted">{row.timezone}</small></td>
            <td><Badge status={row.presenceStatus} /><small className="presence-muted">{row.sampleCount} fixes · {row.missingIntervals} missing intervals{row.shiftEnded ? ' · Shift ended' : ''}</small></td>
            <td><button className="plain" aria-expanded={open.has(row.id)} aria-controls={'presence-'+row.promoterId+'-'+row.date} onClick={() => toggle(row)}>
              {open.has(row.id) ? <ChevronUp /> : <ChevronDown />}{open.has(row.id) ? 'Less' : 'More'}</button></td>
          </tr>
          {open.has(row.id) && <tr className="presence-child"><td colSpan="8" id={'presence-'+row.promoterId+'-'+row.date}>
            <Timeline day={details[row.id]} loading={true} error={detailErrors[row.id]} /></td></tr>}
        </Fragment>)}
        {!visible.length && <tr><td colSpan="8" className="empty">{loading ? 'Loading attendance…' : 'No attendance records for these dates.'}</td></tr>}
        </tbody>
      </table></div>
    </section>
  </>;
}
