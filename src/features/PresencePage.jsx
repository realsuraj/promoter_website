import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Download, Eye, LoaderCircle, RefreshCw, Settings, Trash2, X } from 'lucide-react';
import { recordReportExport, request } from '../core/api.js';
import SqlImport from './SqlImport.jsx';
import { DeletePhotoAction, PhotoImage } from './PromoterPhotosPage.jsx';
import { BreakSettings, duration } from './PromoterBreaksPage.jsx';
import RowActions from '../shared/RowActions.jsx';
import { trackingSummary } from './trackingSummary.js';

const labels = {
  FULL_DAY:'Full day', HALF_DAY:'Half day', PARTIAL:'Partial', PUNCH_RECORDED:'Punch recorded', GPS_RECORDED:'GPS recorded',
  REPORTED_UNVERIFIED:'Punch recorded', NOT_STARTED:'Not started', NO_RECORDED_PRESENCE:'No recorded presence',
  NO_VERIFIED_PRESENCE:'No recorded presence', UNVERIFIED:'GPS recorded',
  WITHIN_GEOFENCE:'Present at store', OUTSIDE_GEOFENCE:'Outside store', LOW_ACCURACY:'GPS recorded',
  MOCK_LOCATION:'Mock location', LOCATION_UNCONFIGURED:'Store coordinates missing', OUTSIDE_SHIFT:'Outside shift',
  IMPORTED_UNVERIFIED:'Present at store', LOCATION_STALE:'GPS update overdue', WAITING_FOR_GPS:'Waiting for GPS',
  DEVICE_KIOSK_REPORTED:'Store coordinates reported', LOCATION_ASSIGNMENT_CHANGED:'Store assignment changed',
};
const label = value => labels[value] || String(value || 'Unknown').replaceAll('_',' ');
const today = () => new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date());
const hours = minutes => Math.floor((minutes || 0)/60)+'h '+((minutes || 0)%60)+'m';
const clock = (value,zone,showSeconds=false) => value ? new Intl.DateTimeFormat('en-IN',{
  timeZone:zone || 'Asia/Kolkata',hour:'2-digit',minute:'2-digit',hour12:false,
  second:showSeconds ? '2-digit' : undefined,
}).format(new Date(value)) : '—';
const localDate = (value,zone) => new Intl.DateTimeFormat('en-CA',{
  timeZone:zone || 'Asia/Kolkata',
}).format(new Date(value));
const numeric = (value,digits=1) => value == null ? '—' : Number(value).toFixed(digits);
const metres = value => value == null ? '—' : numeric(value)+' m';
const dayPath = row => '/admin/attendance/'+encodeURIComponent(row.promoterId)+'/'+row.date;
const recordedMinutes = day => day.recordedMinutes ?? day.verifiedMinutes;
const workDuration = row => row.workMinutes == null ? '—' : hours(row.workMinutes);
const breakSeconds = breaks => breaks?.reduce((sum,record) => sum+record.entry.durationSeconds,0);
function PunchTime({value,day}) {
  const date = value && localDate(value,day.timezone);
  return <>{clock(value,day.timezone)}{date && date!==day.date && <small className="presence-muted">{date}</small>}</>;
}
function AttendancePhotos({row,onOpen}) {
  const [selectedUrl,setSelectedUrl] = useState(null);
  const urls = [...new Set((row.punchInPhotoUrls ?? [row.punchInPhotoUrl]).filter(Boolean))];
  if (!urls.length) return <span aria-label="No attendance photo">—</span>;

  const index = Math.max(0,urls.indexOf(selectedUrl));
  const photo = { kind:'PUNCH_IN', imageUrl:urls[index], promoterName:row.promoter, date:row.date };
  return <div className="attendance-photos">
    <button type="button" className="presence-photo"
      aria-label={`Open attendance photo ${index+1} of ${urls.length} for ${row.promoter}`}
      onClick={() => onOpen(photo)}>
      <PhotoImage key={photo.imageUrl} photo={photo} thumbnail compact />
    </button>
    {urls.length > 1 && <div className="attendance-photo-dots" role="group" aria-label={`Photos for ${row.promoter}`}>
      {urls.map((url,i) => <button key={url} type="button" aria-pressed={i===index}
        aria-label={`Show photo ${i+1} of ${urls.length}`} onClick={() => setSelectedUrl(url)} />)}
    </div>}
  </div>;
}

function PunchPhotoDialog({photo,onClose,onDeleted}) {
  const dialog=useRef(null);
  useEffect(() => { dialog.current.showModal(); },[]);
  return <dialog className="dialog photo-dialog" ref={dialog} onClose={onClose} aria-label="Attendance photo">
    <header><h2>{photo.promoterName} · {photo.date}</h2></header>
    <div className="photo-detail-body"><div className="photo-detail-image"><PhotoImage photo={photo} /></div></div>
    <form method="dialog"><footer>
      <DeletePhotoAction photo={photo} onDeleted={onDeleted} />
      <button className="plain" autoFocus>Close</button>
    </footer></form>
  </dialog>;
}
const savedSlots = day => [
  ...(day.intervals ?? []),
  ...(day.overtimeIntervals ?? []).map(slot => ({...slot,overtime:true})),
].filter(slot => slot.samples.length).sort((a,b) => a.from.localeCompare(b.from));
function savedFixes(day) {
  const regular = (day.intervals ?? []).flatMap(slot => slot.samples);
  const overtime = day.overtimeIntervals?.flatMap(slot => slot.samples) ?? day.outsideShiftSamples ?? [];
  return [
    ...regular.map(fix => ({fix,overtime:false})),
    ...overtime.map(fix => ({fix,overtime:true})),
  ].sort((a,b) => Date.parse(a.fix.capturedAt)-Date.parse(b.fix.capturedAt));
}
const refreshInterval = 5000;
function Badge({status}) {
  return <span className={'presence-badge '+(['FULL_DAY','WITHIN_GEOFENCE'].includes(status) ? 'presence-good'
    : ['HALF_DAY','PARTIAL','DEVICE_KIOSK_REPORTED'].includes(status) ? 'presence-warning'
    : ['PUNCH_RECORDED','GPS_RECORDED','NOT_STARTED','WAITING_FOR_GPS'].includes(status) ? 'presence-neutral' : 'presence-issue')}>{label(status)}</span>;
}

function BreakHistory({row}) {
  const breaks=row.breaks;
  return <div className="presence-details">
    <dl className="presence-summary">
      <div><dt>Total break duration</dt><dd>{duration(breakSeconds(breaks))}</dd></div>
      <div><dt>Recorded breaks</dt><dd>{breaks?.length ?? '—'}</dd></div>
    </dl>
    {breaks == null ? <p>Break records unavailable.</p> : breaks.length ? <div className="tablewrap" role="region" aria-label="Break history" tabIndex={0}>
      <table className="presence-timeline" aria-label="Recorded breaks">
        <thead><tr><th>Break type</th><th>Store name</th><th>Started</th><th>Ended</th><th>Planned duration</th><th>Actual duration</th></tr></thead>
        <tbody>{breaks.map(({entry,kiosk,timezone}) => <tr key={entry.id}>
          <td>{entry.label}</td><td>{kiosk}</td><td><PunchTime value={entry.startedAt} day={{...row,timezone}} /></td>
          <td>{entry.endedAt ? <PunchTime value={entry.endedAt} day={{...row,timezone}} /> : 'In progress'}</td>
          <td>{entry.plannedMinutes == null ? '—' : duration(entry.plannedMinutes*60)}</td>
          <td>{duration(entry.durationSeconds)}</td>
        </tr>)}</tbody>
      </table>
    </div> : <p>No breaks recorded for this work date.</p>}
  </div>;
}

function TrackingSummary({day}) {
  const info = trackingSummary(day);
  return <section className="tracking-summary" aria-label="Background location">
    <strong className={'presence-badge '+(info.warning ? 'presence-warning' : 'presence-neutral')}>
      {info.warning ? 'Warning · ' : ''}{info.title}
    </strong>
    <div>{day.sampleCount} GPS fixes on {day.date} · Scheduled every {day.presenceIntervalMinutes} min
      {info.active && <> · {info.minutes} min since {info.hasFix ? 'last fix' : 'punch-in'}</>}
    </div>
    {info.problem && <div>Last device report · <PunchTime value={info.reportedAt} day={day} /> · {info.problem}
      {info.laterFix && ' · GPS received since then'}</div>}
    {info.action && <div>{info.action}</div>}
  </section>;
}

function Timeline({day,loading,error,breaks}) {
  const evidenceDialog = useRef(null);
  const [evidence,setEvidence] = useState(null);
  if (error) return <p className="error" role="alert">{error}</p>;
  if (!day) return <p role="status">{loading ? 'Loading GPS updates…' : 'No details available.'}</p>;
  const rows = savedFixes(day);
  function showEvidence(fix) {
    setEvidence(fix);
    evidenceDialog.current.showModal();
  }
  return <div className="presence-details">
    <div className="presence-detail-head"><span>Shift {clock(day.shiftStart,day.timezone)}–{clock(day.shiftEnd,day.timezone)} · {day.timezone}</span></div>
    <dl className="presence-summary">
      <div><dt>Punch-in time</dt><dd><PunchTime value={day.firstPunchInAt} day={day} /></dd></div>
      <div><dt>Punch-out time</dt><dd><PunchTime value={day.lastPunchOutAt} day={day} /></dd></div>
      <div><dt>OT time</dt><dd>{hours(day.overtimeMinutes)}</dd></div>
      <div><dt>Store in time</dt><dd>{duration(day.kioskInSeconds)}</dd></div>
      <div><dt>Store out time</dt><dd>{duration(day.kioskOutSeconds)}</dd></div>
      <div><dt>Hours of work</dt><dd>{workDuration(day)}</dd></div>
      <div><dt>Total break duration</dt><dd>{duration(breakSeconds(breaks))}</dd></div>
      <div><dt>Last GPS</dt><dd><PunchTime value={day.lastSampleAt} day={day} /></dd></div>
    </dl>
    <TrackingSummary day={day} />
    <div className="presence-other"><h3>GPS history</h3></div>
    {rows.length ? <div className="tablewrap" role="region" aria-label="GPS history" tabIndex={0}><table className="presence-timeline" aria-label="Saved GPS fixes">
      <thead><tr><th scope="col">GPS time</th><th scope="col">Presence</th><th scope="col">Coordinates</th><th scope="col">Distance</th><th scope="col">Evidence</th></tr></thead>
      <tbody>{rows.map(({fix,overtime}) => {
        const captured = clock(fix.capturedAt,day.timezone,true);
        return <tr key={fix.eventId}>
          <td>{captured}{overtime && <small className="presence-muted">OT</small>}</td><td><Badge status={fix.status} /></td>
          <td><a href={'https://www.google.com/maps?q='+fix.latitude+','+fix.longitude} target="_blank" rel="noopener noreferrer"
            aria-label={'Map for '+captured}>{numeric(fix.latitude,6)}, {numeric(fix.longitude,6)}</a></td>
          <td>{metres(fix.distanceMeters)}</td>
          <td><button type="button" className="presence-evidence"
            aria-label={`GPS evidence for ${captured}${fix.sequence == null ? '' : `, fix ${fix.sequence}`}`}
            onClick={() => showEvidence(fix)}>{fix.source || 'GPS'}{fix.sequence == null ? '' : ` · #${fix.sequence}`}</button></td>
        </tr>;
      })}</tbody>
    </table></div> : <p>No GPS fixes saved for this work date.</p>}
    <dialog className="dialog presence-evidence-dialog" ref={evidenceDialog} aria-label="GPS evidence">
      <header><h2>GPS evidence</h2></header>
      {evidence && <div className="presence-fix">
        <strong>{clock(evidence.capturedAt,day.timezone,true)} · {label(evidence.status)}</strong>
        <span>{numeric(evidence.latitude,6)}, {numeric(evidence.longitude,6)} · accuracy {metres(evidence.accuracyMeters)} · distance {metres(evidence.distanceMeters)}</span>
        <span>{evidence.source} · device {evidence.deviceId} · sequence {evidence.sequence}</span>
        <span>Received {evidence.receivedAt ? new Intl.DateTimeFormat('en-IN',{timeZone:day.timezone,dateStyle:'medium',timeStyle:'short'}).format(new Date(evidence.receivedAt)) : '—'}</span>
      </div>}
      <form method="dialog"><footer><button className="plain" autoFocus>Close</button></footer></form>
    </dialog>
    {!!day.presenceReports.length && <div className="presence-other"><h3>Reported punch times</h3>
      {day.presenceReports.map(report => <p key={report.id}>{clock(report.checkedInAt,day.timezone)}–{report.checkedOutAt ? clock(report.checkedOutAt,day.timezone) : 'Not checked out'} · {report.location}</p>)}
    </div>}
  </div>;
}

function AttendanceDetailsDialog({row,day,error,promoters,onClose}) {
  const dialog=useRef(null);
  const [view,setView]=useState('attendance');
  useEffect(() => { dialog.current.showModal(); },[]);
  return <dialog className="dialog presence-attendance-dialog" ref={dialog}
    aria-labelledby="attendance-detail-title" onClose={event => {
      if(event.target===event.currentTarget) onClose();
    }}>
    <header>
      <div><h2 id="attendance-detail-title">{row.promoter}</h2>
        <p className="presence-dialog-context">{row.date} · {row.employeeCode} · {row.location || 'No store assigned'}</p></div>
      <button type="button" aria-label="Close attendance details" title="Close" autoFocus onClick={() => dialog.current.close()}><X /></button>
    </header>
    <div className="presence-dialog-views" role="group" aria-label="Attendance views">
      <button type="button" className={view==='attendance' ? 'blue' : 'plain'} aria-pressed={view==='attendance'} onClick={() => setView('attendance')}>Attendance details</button>
      <button type="button" className={view==='breaks' ? 'blue' : 'plain'} aria-pressed={view==='breaks'} onClick={() => setView('breaks')}>View breaks</button>
      <button type="button" className={view==='settings' ? 'blue' : 'plain'} aria-pressed={view==='settings'} onClick={() => setView('settings')}><Settings /> Break types</button>
    </div>
    <div className="presence-dialog-body">
      {view==='attendance' ? <Timeline day={day} loading={true} error={error} breaks={row.breaks} />
        : view==='breaks' ? <BreakHistory row={row} /> : <BreakSettings promoters={promoters} />}
    </div>
    <form method="dialog"><footer><button className="plain">Close</button></footer></form>
  </dialog>;
}

function BreakSettingsDialog({promoters,onClose}) {
  const dialog=useRef(null);
  useEffect(() => { dialog.current.showModal(); },[]);
  return <dialog className="dialog presence-attendance-dialog" ref={dialog} aria-labelledby="break-settings-title" onClose={onClose}>
    <header><h2 id="break-settings-title">Break types</h2>
      <button type="button" aria-label="Close break settings" title="Close" autoFocus onClick={() => dialog.current.close()}><X /></button></header>
    <div className="presence-dialog-body"><BreakSettings promoters={promoters} /></div>
    <form method="dialog"><footer><button className="plain">Close</button></footer></form>
  </dialog>;
}

export default function PresencePage({ navigation }) {
  const [from,setFrom]=useState(today);
  const [to,setTo]=useState(today);
  const [promoterId,setPromoterId]=useState('');
  const [promoters,setPromoters]=useState([]);
  const [rows,setRows]=useState([]);
  const [breakError,setBreakError]=useState('');
  const [showBreakSettings,setShowBreakSettings]=useState(false);
  const [query,setQuery]=useState('');
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [updated,setUpdated]=useState(null);
  const [exporting,setExporting]=useState(false);
  const [selectedId,setSelectedId]=useState(null);
  const [details,setDetails]=useState({});
  const [detailErrors,setDetailErrors]=useState({});
  const [selectedPhoto,setSelectedPhoto]=useState(null);
  const [deletingId,setDeletingId]=useState(null);
  const [deleteError,setDeleteError]=useState('');
  const [deleteNotice,setDeleteNotice]=useState('');
  const selectedIdRef=useRef(null);
  const requestVersion=useRef(0);
  const detailRequests=useRef(new Map());
  useEffect(() => {
    let active=true;
    request('/admin/promoters').then(list => { if(active) setPromoters(list); }).catch(() => {});
    return () => { active=false; };
  },[]);

  const loadDetail=useCallback(async row => {
    if(detailRequests.current.has(row.id)) return detailRequests.current.get(row.id);
    const pending=request(dayPath(row))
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
      const [attendance,breakReport]=await Promise.allSettled([
        request('/admin/attendance?'+params),request('/admin/breaks?'+params)
      ]);
      if(version!==requestVersion.current) return;
      if(attendance.status==='rejected') throw attendance.reason;
      const breaksByDay=new Map();
      if(breakReport.status==='fulfilled') {
        for(const record of breakReport.value) {
          const key=record.promoterId+'/'+record.workDate;
          if(!breaksByDay.has(key)) breaksByDay.set(key,[]);
          breaksByDay.get(key).push(record);
        }
      }
      setBreakError(breakReport.status==='rejected' ? breakReport.reason.message : '');
      const list=attendance.value.map(row => ({...row,
        breaks:breakReport.status==='fulfilled' ? breaksByDay.get(row.id) ?? [] : null
      }));
      setRows(list);setError('');setUpdated(new Date());
      const selected=list.find(row => row.id===selectedIdRef.current);
      if(selected) await loadDetail(selected);
      else if(selectedIdRef.current) {
        selectedIdRef.current=null;
        setSelectedId(null);
      }
    } catch(failure) { if(version===requestVersion.current) setError(failure.message); }
    finally { if(version===requestVersion.current) setLoading(false); }
  },[from,to,promoterId,loadDetail]);
  useEffect(() => {
    let active=true;
    let timer;
    async function refresh(background) {
      if(!background || !document.hidden) await load(background);
      if(active) timer=setTimeout(() => void refresh(true),refreshInterval);
    }
    void refresh(false);
    return () => { active=false;clearTimeout(timer);requestVersion.current++; };
  },[load]);
  const visible=rows.filter(row => (row.promoter+' '+row.employeeCode+' '+row.location).toLowerCase().includes(query.trim().toLowerCase()));
  const selectedRow=rows.find(row => row.id===selectedId);
  function handleImport(result) {
    const latest = result.workDates?.at(-1);
    if (!latest || (latest >= from && latest <= to)) {
      void load();
    } else {
      setFrom(latest);
      setTo(latest);
    }
  }
  function showDetails(row) {
    selectedIdRef.current=row.id;
    setSelectedId(row.id);
    setDetailErrors(current => ({...current,[row.id]:''}));
    void loadDetail(row);
  }
  function closeDetails() {
    selectedIdRef.current=null;
    setSelectedId(null);
  }
  function removeAttendancePhoto(photo) {
    requestVersion.current++;
    setLoading(false);
    setRows(current => current.map(row => {
      const urls = row.punchInPhotoUrls ?? [row.punchInPhotoUrl].filter(Boolean);
      if (!urls.includes(photo.imageUrl)) return row;
      const remaining = urls.filter(url => url !== photo.imageUrl);
      return {...row, punchInPhotoUrls:remaining, punchInPhotoUrl:remaining[0] ?? null};
    }));
    setSelectedPhoto(null);
  }
  async function deleteAttendance(row) {
    const record = `${row.promoter} on ${row.date}`;
    if (deletingId || !window.confirm(
      `Delete attendance for ${record}? This removes all punch records and GPS history for this work date. If a punch is active, the app will reset it when it syncs.`
    )) return;

    setDeletingId(row.id);
    setDeleteError('');
    setDeleteNotice('');
    try {
      await request(dayPath(row), 'DELETE');
      // Ignore a poll that may have read the old record before the delete completed.
      requestVersion.current++;
      setLoading(false);
      setRows(current => current.filter(item => item.id !== row.id));
      if (selectedIdRef.current === row.id) closeDetails();
      setDeleteNotice(`Deleted attendance for ${record}.`);
    } catch (failure) {
      setDeleteError(`Could not delete attendance for ${record}. ${failure.message}`);
    } finally {
      setDeletingId(null);
    }
  }
  async function exportCsv() {
    setExporting(true);
    setError('');
    try {
      const cell=value => '"'+String(value ?? '').replace(/^[\u0000-\u0020]*[=+@-]/,"'$&").replaceAll('"','""')+'"';
      const data=[['Record type','Attendance day ID','Work date','Promoter','Employee ID','Store name','Timezone','Status',
        'Recorded minutes','Target minutes','From UTC','To UTC','Captured UTC','Event ID','Latitude','Longitude','Accuracy metres','Distance metres',
        'OT minutes','Hours of work (minutes)','Last punch-out UTC','First punch-in UTC','Store in seconds','Total break seconds']];
      const breaksByDay=new Map(visible.map(row => [row.id,row.breaks]));
      for (let offset=0;offset<visible.length;offset+=6) {
        const days=await Promise.all(visible.slice(offset,offset+6).map(row =>
          request(dayPath(row))));
        for (const day of days) {
          const identity=[day.id,day.date,day.promoter,day.employeeCode,day.location,day.timezone];
          data.push(['attendance_day',...identity,label(day.dailyStatus),recordedMinutes(day),day.expectedMinutes,day.shiftStart,day.shiftEnd,
            ...Array(6).fill(null),day.overtimeMinutes,day.workMinutes,day.lastPunchOutAt,day.firstPunchInAt,
            day.kioskInSeconds,breakSeconds(breaksByDay.get(day.id))]);
          for (const interval of savedSlots(day)) {
            for (const fix of interval.samples) {
              const credit=fix.eventId===interval.latest?.eventId ? interval.creditedMinutes : null;
              data.push(['location_event',...identity,label(fix.status),interval.overtime ? null : credit,null,interval.from,interval.to,
                fix.capturedAt,fix.eventId,fix.latitude,fix.longitude,fix.accuracyMeters,fix.distanceMeters,interval.overtime ? credit : null]);
            }
          }
          if (!day.overtimeIntervals) {
            for (const fix of day.outsideShiftSamples ?? []) {
              data.push(['location_event',...identity,label(fix.status),null,null,null,null,
                fix.capturedAt,fix.eventId,fix.latitude,fix.longitude,fix.accuracyMeters,fix.distanceMeters]);
            }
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
    <div className="pagehead"><div><h1>Employer</h1><p>Daily attendance, store time and breaks</p></div>
      <button type="button" className="plain" aria-haspopup="dialog" onClick={() => setShowBreakSettings(true)}><Settings />Break types</button></div>
    {navigation}
    <section className="panel table-panel presence-panel">
      <div className="table-controls">
        <div className="toolbar presence-toolbar">
          <label>From<input type="date" value={from} onChange={event => setFrom(event.target.value)} /></label>
          <label>To<input type="date" value={to} onChange={event => setTo(event.target.value)} /></label>
          <label>Promoter<select value={promoterId} onChange={event => setPromoterId(event.target.value)}>
            <option value="">All promoters</option>{promoters.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <button className="plain" onClick={() => void load()} disabled={loading}><RefreshCw />Refresh</button>
          <div className="spacer" />
          <input aria-label="Search attendance" placeholder="Search attendance…" value={query} onChange={event => setQuery(event.target.value)} />
          <div className="presence-file-actions">
            <SqlImport iconOnly onImported={handleImport} />
            <button type="button" className="blue" onClick={exportCsv}
              disabled={loading || exporting || !visible.length}
              aria-label="Export attendance" aria-busy={exporting} title={exporting ? 'Exporting…' : 'Export attendance'}>
              {exporting ? <LoaderCircle className="spin" aria-hidden="true" /> : <Download aria-hidden="true" />}
            </button>
          </div>
        </div>
        <p className="presence-caption">Punch-ins appear as soon as they sync. Hours of work update as GPS fixes arrive, from punch-in to the last saved fix in each session.
          {updated && <span> Updated {updated.toLocaleTimeString()} · refreshes every {refreshInterval/1000} seconds</span>}</p>
        {error && <p className="error" role="alert">{error}</p>}
        {deleteError && <p className="error" role="alert">{deleteError}</p>}
        {deleteNotice && <p className="presence-caption" role="status">{deleteNotice}</p>}
        {breakError && <p className="error" role="alert">Could not load break records. {breakError}</p>}
      </div>
      <div className="tablewrap" role="region" aria-label="Attendance table" tabIndex={0}><table>
        <thead><tr><th>Attendance photos</th><th>Date</th><th>Promoter</th><th>Store name</th><th>Store in time</th><th>Hours of work</th><th>Total break duration</th><th>Actions</th></tr></thead>
        <tbody>{visible.map(row => {
          const detailsLabel = `More options for ${row.promoter} on ${row.date}`;
          return <tr key={row.id}><td><AttendancePhotos row={row} onOpen={setSelectedPhoto} /></td>
            <td>{row.date}</td><td><strong>{row.promoter}</strong><small className="presence-muted">{row.employeeCode}</small></td>
            <td>{row.location || 'No store assigned'}</td><td><strong>{duration(row.kioskInSeconds)}</strong></td>
            <td><strong>{workDuration(row)}</strong></td>
            <td><strong>{duration(breakSeconds(row.breaks))}</strong>
              {row.breaks?.some(record => !record.entry.endedAt) && <small className="presence-muted">In progress</small>}</td>
            <td><RowActions label={detailsLabel} items={[
              { label: 'View details', icon: Eye, onSelect: () => showDetails(row) },
              {
                label: deletingId === row.id ? 'Deleting attendance…' : 'Delete attendance',
                icon: Trash2,
                disabled: deletingId !== null,
                onSelect: () => void deleteAttendance(row),
              },
            ]} /></td>
          </tr>;
        })}
        {!visible.length && <tr><td colSpan="8" className="empty">{loading ? 'Loading attendance…' : 'No attendance records for these dates.'}</td></tr>}
        </tbody>
      </table></div>
    </section>
    {selectedRow && <AttendanceDetailsDialog key={selectedRow.id} row={selectedRow} day={details[selectedRow.id]}
      error={detailErrors[selectedRow.id]} promoters={promoters} onClose={closeDetails} />}
    {showBreakSettings && <BreakSettingsDialog promoters={promoters} onClose={() => setShowBreakSettings(false)} />}
    {selectedPhoto && <PunchPhotoDialog photo={selectedPhoto} onClose={() => setSelectedPhoto(null)}
      onDeleted={removeAttendancePhoto} />}
  </>;
}
