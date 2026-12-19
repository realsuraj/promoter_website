import React, { useEffect, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, List, Plus, RefreshCw, X, Camera, Pencil } from 'lucide-react';
import { request } from '../core/api.js';
import { businessDateKey } from '../core/businessTime.js';
import { asmKey, calendar, dates, examples, filterRows, monthDays, monthRows, months, pad, statuses, titles, tone, weeks } from './fieldCalendar.js';
import FieldMasters from './FieldMasters.jsx';
import './field-trackers.css';

const endpoint = tracker => '/admin/trackers/'+tracker;
const yearNow = () => Number(businessDateKey().slice(0,4));
const samples = new Map();
const byDate = (a,b) => a.start.localeCompare(b.start) || a.serial-b.serial;
const distinct = (rows,key) => [...new Set(rows.map(row=>row[key]).filter(Boolean))].sort((a,b)=>a.localeCompare(b));

function Status({value}) {
  return <span className={'ft-status '+tone(value)}><i />{value}</span>;
}

function Calendar({year,month,rows,travel,open}) {
  const today = businessDateKey();
  const card = row=><button type="button" className={'ft-event '+tone(row.status)} key={row.serial}
    onClick={()=>open(row)} title={[row.status,row.asmName,row.city,dates(row),row.purpose || row.brand+' · '+row.store+' · '+row.displayType].join(' · ')}>
    <b><i aria-label={row.status} />{pad(row.serial)}. {travel?row.asmName:row.store}</b>
    <span>{row.city} · {travel?dates(row):row.displayType}</span>
    {!travel && <span>{row.brand} {row.hasPhoto && <Camera size={12}/>}</span>}
  </button>;
  if (month) {
    const days=monthDays(year,month);
    return <div className="ft-scroll" role="region" tabIndex={0} aria-label="Month calendar">
      <div className="ft-grid ft-days" style={{gridTemplateRows:'36px repeat('+days.length/7+',minmax(98px,1fr))'}}>
        {['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(d=><div className="ft-month" key={d}>{d}</div>)}
        {days.map((date,i)=>date?<div key={date} aria-label={date} className={'ft-cell '+(date===today?'now':'')}>
          <time dateTime={date}>{Number(date.slice(8))}</time>
          {rows.filter(r=>r.start<=date && r.end>=date).map(card)}
        </div>:<div className="ft-cell ft-blank" key={i}/>)}
      </div>
    </div>;
  }
  return <div className="ft-scroll" tabIndex={0} role="region" aria-label="Year calendar">
    <div className="ft-grid">
      <div className="ft-month ft-week">Week</div>
      {months.map((month,i)=><div key={month} className={'ft-month '+(today.startsWith(year+'-'+pad(i+1))?'now':'')}>{month}</div>)}
      {calendar(year,rows).map((cells,i)=><React.Fragment key={i}>
        <div className="ft-week"><b>W{i+1}</b><small>{weeks[i]}</small></div>
        {cells.map(({first,last,entries})=><div key={first} className={'ft-cell '+(today>=first && today<=last?'now':'')}
          aria-label={first+' to '+last}>
          {entries.map(card)}
        </div>)}
      </React.Fragment>)}
    </div>
  </div>;
}

function Sheet({rows,travel,open}) {
  return <div className="ft-scroll"><table><thead><tr>
    <th>No.</th>{!travel && <th>Brand</th>}<th>ASM</th><th>City</th>
    {travel?<th>Purpose</th>:<><th>Store</th><th>Visibility</th><th>Photo</th></>}
    <th>From</th><th>To</th><th>Status</th><th>Details</th>
  </tr></thead><tbody>{rows.map(row=><tr key={row.serial}>
    <td>{pad(row.serial)}</td>{!travel && <td>{row.brand}</td>}<td>{row.asmName}</td><td>{row.city}</td>
    {travel?<td>{row.purpose}</td>:<><td>{row.store}</td><td>{row.displayType}</td><td>{row.hasPhoto?'Yes':'—'}</td></>}
    <td>{row.start}</td><td>{row.end}</td><td><Status value={row.status}/></td>
    <td><button type="button" onClick={()=>open(row)}>Open</button></td>
  </tr>)}</tbody></table></div>;
}

function Entry({tracker,initial,user,people,rows,demo,close,saved,masters,manage,removed}) {
  const travel = tracker==='travel';
  const [draft,setDraft] = useState(initial);
  const [editing,setEditing] = useState(!initial.serial);
  const [file,setFile] = useState(null);
  const [preview,setPreview] = useState('');
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const dialog = useRef(null);
  useEffect(()=>{const el=dialog.current; el.showModal(); return ()=>el.close();},[]);
  useEffect(()=>{
    const controller=new AbortController();
    let url;
    setPreview('');
    if (file) { url=URL.createObjectURL(file); setPreview(url); }
    else if (initial.hasPhoto && !draft.removePhoto) {
      if (demo) setPreview(initial.image);
      else request(endpoint(tracker)+'/'+initial.serial+'/photo','GET',undefined,true,{binary:true,signal:controller.signal})
        .then(blob=>{if (!controller.signal.aborted) { url=URL.createObjectURL(blob); setPreview(url); }})
        .catch(()=>{if (!controller.signal.aborted) setError('Unable to load the saved photograph.');});
    }
    return ()=>{ controller.abort(); if(url) URL.revokeObjectURL(url); };
  },[initial,tracker,demo,file,draft.removePhoto]);
  function change(key,value) {setDraft(old=>({...old,[key]:value}));}
  async function deleteActivity() {
    if (!window.confirm('Delete '+(travel?'trip':'display')+' #'+pad(initial.serial)+' for '+initial.asmName+' in '+initial.city+'? This removes the entire activity from all dates and dashboards.')) return;
    setBusy(true);setError('');
    try {
      await request(endpoint(tracker)+'/'+initial.serial+'?revision='+initial.revision,'DELETE');
      removed(initial.serial);
    } catch (e) {setError(e.message);setBusy(false);}
  }
  function field(key,label,maxLength,choices) {
    return <label>{label}<input required maxLength={maxLength} value={draft[key]||''} list={choices?'ft-'+key:undefined}
      onChange={event=>change(key,event.target.value)} />
      {choices && <datalist id={'ft-'+key}>{choices.map(v=><option key={v} value={v}/>)}</datalist>}</label>;
  }
  async function submit(event) {
    event.preventDefault();
    setBusy(true);setError('');
    try {
      const row = Object.fromEntries(Object.entries(draft).filter(([key])=>!['image','hasPhoto'].includes(key))
        .map(([key,v])=>[key,typeof v==='string'?v.trim():v]));
      const required = ['city',...(row.asmId?[]:['asmName']),...(travel?['purpose']:['brand','store','displayType'])];
      if (required.some(key=>!row[key]) || row.end<row.start) throw new Error('Complete the required fields and check the dates.');
      if (demo) {
        if (file) row.image=await new Promise((resolve,reject)=>{
          const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('Cannot read photo.'));
          reader.readAsDataURL(file);
        });
        else row.image=row.removePhoto?null:initial.image;
        row.hasPhoto=!!row.image;
        const key=tracker+'/'+user.id;
        const records=samples.get(key);
        row.serial ||= records.length+1;
        samples.set(key,[...records.filter(item=>item.serial!==row.serial),row]);
      } else {
        const body=new FormData();
        body.append('activity',new Blob([JSON.stringify(row)],{type:'application/json'}));
        if(file) body.append('photo',file);
        const result=await request(endpoint(tracker),'POST',body);
        row.serial=result.serial;
      }
      saved(row);
    } catch(e) { setError(e.message);setBusy(false); }
  }
  const details = [['ASM',draft.asmName],['City',draft.city],['From',draft.start],['To',draft.end],
    ...(travel?[['Purpose',draft.purpose]]:[['Brand',draft.brand],['Store',draft.store],['Visibility',draft.displayType]])];
  return <dialog ref={dialog} className="ft-dialog" aria-labelledby="ft-title" onCancel={event=>{event.preventDefault();if(!busy)close();}}>
    <header><h2 id="ft-title">{initial.serial?(editing?'Edit ':'')+titles[tracker]+' #'+pad(initial.serial):travel?'Add trip':'Add display'}</h2>
      <button type="button" aria-label="Close" disabled={busy} onClick={close}><X/></button></header>
    <form onSubmit={submit}>
      {editing?<fieldset disabled={busy} className="ft-form">
        {user.role!=='ASM' && people.length>0 && <label className="wide">Assign ASM account
          <select value={draft.asmId||''} onChange={event=>{
            const person=people.find(p=>p.id===event.target.value);
            setDraft({...draft,asmId:person?.id||null,asmName:person?.name||''});
          }}><option value="">Enter a name manually (admin only)</option>
          {people.map(p=><option key={p.id} value={p.id}>{p.name} ({p.login})</option>)}</select></label>}
        {draft.asmId?<label>ASM<input value={draft.asmName} readOnly/></label>:field('asmName','ASM name',160,distinct(rows,'asmName'))}
        {travel || demo ? field('city','City',120,distinct(rows,'city')) :
          <label>City<select value={draft.city||''} onChange={e=>setDraft({...draft,city:e.target.value,store:''})}>
            <option value="">All cities</option>
            {distinct(masters.stores,'city').map(city=><option key={city}>{city}</option>)}
          </select></label>}
        {['start','end'].map((key,i)=><label key={key}>{i?'To':'From'}<input type="date" required min={i?draft.start:'1900-01-01'}
          max="9999-12-31" value={draft[key]} onChange={event=>change(key,event.target.value)}/></label>)}
        {travel?<label className="wide">Purpose of visit<textarea required maxLength={500} value={draft.purpose||''}
          onChange={event=>change('purpose',event.target.value)}/></label>:<>
          {demo ? <>{field('brand','Brand',120,distinct(rows,'brand'))}{field('store','Store name',160,distinct(rows,'store'))}</> : <>
            <label>Brand<select required value={draft.brand||''} onChange={e=>change('brand',e.target.value)}>
              <option value="">Select brand</option>
              {masters.brands.map(name=><option key={name}>{name}</option>)}
            </select></label>
            <label>Store name<select required value={draft.store?JSON.stringify([draft.store,draft.city]):''}
              onChange={e=>{const [store,city]=e.target.value?JSON.parse(e.target.value):['',draft.city];setDraft({...draft,store,city});}}>
              <option value="">Select store</option>
              {masters.stores.filter(s=>!draft.city||s.city===draft.city).map(s=>{
                const key=JSON.stringify([s.name,s.city]);
                return <option key={key} value={key}>{s.name} · {s.city}</option>;
              })}
            </select></label>
            {user.role!=='ASM'?<button className="wide" type="button" onClick={manage}>Manage brands &amp; stores</button>:
              (!masters.brands.length||!masters.stores.length) && <small className="wide">Ask an admin to add brands and stores first.</small>}
          </>}
          {field('displayType','Visibility type',80,['Gondola','Window','One-way','FSU'])}</>}
        <label>Status<select value={draft.status} onChange={event=>change('status',event.target.value)}>
          {statuses[tracker].map(s=><option key={s}>{s}</option>)}</select></label>
        {!travel && <label className="wide">Display photograph · JPEG or PNG, up to 10 MB<input type="file" accept="image/jpeg,image/png"
          onChange={event=>{
            const next=event.target.files[0];
            if(next && (next.size>10485760 || !['image/jpeg','image/png'].includes(next.type))) {
              event.target.value='';setFile(null);setError('Choose a JPEG or PNG up to 10 MB.');return;
            }
            setError('');setFile(next);
          }}/></label>}
        {initial.hasPhoto && !file && <label className="wide"><span><input type="checkbox" checked={!!draft.removePhoto}
          onChange={event=>change('removePhoto',event.target.checked)}/> Remove saved photo</span></label>}
      </fieldset>:<><Status value={draft.status}/><dl>{details.map(([key,value])=><div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl></>}
      {preview && <img alt={'Display at '+(draft.store||'store')} src={preview}/>}
      {error && <p role="alert" className="error">{error}</p>}
      <footer>{!editing && !demo && user.role==='SUPER_ADMIN' &&
        <button disabled={busy} className="red ft-delete" type="button" onClick={deleteActivity}>Delete {travel?'trip':'display'}</button>}
        <button disabled={busy} type="button" onClick={close}>{editing?'Cancel':'Close'}</button>
        {editing?<button key="save" disabled={busy} className="blue" type="submit">{busy?'Saving…':'Save activity'}</button>
        :<button key="edit" className="blue" type="button" onClick={()=>setEditing(true)}><Pencil/>Edit</button>}</footer>
    </form>
  </dialog>;
}

export default function FieldTrackers({tracker,user,previewOnly=false,selectedYear,onYearChange}) {
  const [localYear,setLocalYear]=useState(yearNow);
  const [demo,setDemo]=useState(previewOnly);
  const year = demo ? localYear : selectedYear ?? localYear;
  const setYear = demo ? setLocalYear : onYearChange ?? setLocalYear;
  const [sheet,setSheet]=useState(false);
  const [month,setMonth]=useState(0);
  const [managing,setManaging]=useState(false);
  const [filters,setFilters]=useState({});
  const [entry,setEntry]=useState(null);
  const [result,setResult]=useState(null);
  const [revision,refresh]=useState(0);
  const [message,setMessage]=useState('');
  const travel=tracker==='travel';
  const key=[tracker,year,demo,revision].join('/');
  useEffect(()=>{
    if(demo) {
      const scope=tracker+'/'+user.id;
      if(!samples.has(scope)) samples.set(scope,examples(tracker,yearNow()));
      const rows=samples.get(scope).filter(r=>r.start<=year+'-12-31' && r.end>=year+'-01-01').sort(byDate);
      setResult({key,rows,people:[]});return;
    }
    const controller=new AbortController();
    request(endpoint(tracker)+'?year='+year,'GET',undefined,true,{signal:controller.signal})
      .then(data=>{if(!controller.signal.aborted)setResult({key,...data});})
      .catch(e=>{if(!controller.signal.aborted)setResult({key,error:e.message});});
    return ()=>controller.abort();
  },[key,tracker,year,demo,user.id]);
  const data=result?.key===key?result:null;
  const rows=data?.rows||[];
  const managers=new Map(rows.map(row=>[asmKey(row),row]));
  const visible=monthRows(filterRows(rows,filters),year,month);
  const manage=()=>setManaging(true);
  const removed=serial=>{
    setEntry(null);setFilters({});setMessage('Deleted #'+pad(serial));refresh(n=>n+1);
  };
  const changeYear=next=>{setYear(next);setFilters({});setMessage('');};
  const changeMonth=step=>{
    const next=month+step;
    if (next<1 || next>12) changeYear(year+step);
    setMonth(next<1?12:next>12?1:next);
    setMessage('');
  };
  const add=()=>{
    const today=businessDateKey();
    const date=year===yearNow() && (!month||Number(today.slice(5,7))===month)?today:year+'-'+pad(month||1)+'-01';
    const manager=managers.get(filters.asm);
    const {brand,city}=filters;
    setEntry({start:date,end:date,status:'Planned',brand,city,asmId:manager?.asmId,asmName:manager?.asmName,
      ...(user.role==='ASM'?{asmId:user.id,asmName:user.name}:{})});
  };
  const saved=row=>{
    if(row.start>year+'-12-31'||row.end<year+'-01-01') changeYear(Number(row.start.slice(0,4)));
    if(month && !monthRows([row],year,month).length) setMonth(Number(row.start.slice(5,7)));
    if(!filterRows([row],filters).length) setFilters({});
    setEntry(null);setMessage('Saved #'+pad(row.serial));refresh(n=>n+1);
  };
  return <section className="ft">
    <div className="ft-top"><h1>{titles[tracker]} Tracker</h1>
      <div className="ft-years"><button aria-label="Previous year" disabled={year<=1900} onClick={()=>changeYear(year-1)}><ChevronLeft/></button>
        <strong>{year}</strong><button aria-label="Next year" disabled={year>=9999} onClick={()=>changeYear(year+1)}><ChevronRight/></button></div>
      <div className="ft-toggle"><button aria-pressed={!sheet&&!month} onClick={()=>{setSheet(false);setMonth(0);}}><CalendarDays/>Year</button>
        <button aria-pressed={!sheet&&!!month} onClick={()=>{setSheet(false);setMonth(month||Number(businessDateKey().slice(5,7)));}}>Month</button>
        <button aria-pressed={sheet} onClick={()=>setSheet(true)}><List/>Master sheet</button></div>
      <button className="blue" disabled={!data || !!data.error} onClick={add}><Plus/>{travel?'Add trip':'Add display'}</button>
    </div>
    <div className="ft-tools">
      {(month>0||sheet) && <div className="ft-years">
        {!!month && <button aria-label="Previous month" disabled={year===1900 && month===1} onClick={()=>changeMonth(-1)}><ChevronLeft/></button>}
        <label>Month<select aria-label="Month" value={month} onChange={e=>setMonth(Number(e.target.value))}>
        {sheet && <option value={0}>All months</option>}
        {months.map((label,i)=><option key={label} value={i+1}>{label}</option>)}
        </select></label>
        {!!month && <button aria-label="Next month" disabled={year===9999 && month===12} onClick={()=>changeMonth(1)}><ChevronRight/></button>}
      </div>}
      {Object.entries(travel?{asm:'ASM'}:{brand:'Brand',asm:'ASM',city:'City'}).map(([field,label])=>
        <label key={field}>{label}<select aria-label={label} value={filters[field]||''} onChange={event=>setFilters({...filters,[field]:event.target.value})}>
          <option value="">All</option>{field==='asm'?[...managers].sort(([,a],[,b])=>a.asmName.localeCompare(b.asmName)).map(([id,row])=>{
            const person=data.people.find(p=>p.id===row.asmId);
            return <option key={id} value={id}>{row.asmName}{person?' ('+person.login+')':''}</option>;
          }):distinct(rows,field).map(v=><option key={v}>{v}</option>)}</select></label>)}
      <button onClick={()=>setFilters({})}>Show all</button>
      <button title="Refresh" aria-label="Refresh" onClick={()=>{refresh(n=>n+1);setMessage('');}}><RefreshCw/></button>
      {!travel && !demo && user.role!=='ASM' && <button disabled={!data?.masters} onClick={manage}>Brands &amp; stores</button>}
      {!previewOnly && user.role!=='ASM' && <button className="ft-demo" onClick={()=>{setDemo(!demo);setLocalYear(yearNow());setFilters({});setMessage('');}}>{demo?'Return to live data':'Try sample data'}</button>}
      <span className="ft-count" role="status">{message && message+' · '}{visible.length} {visible.length===1?'activity':'activities'}</span>
    </div>
    <div className="ft-legend">{statuses[tracker].map(status=><Status key={status} value={status}/>)}
      {demo && <strong>Sample data · Edits reset on reload</strong>}</div>
    {!data?<p>Loading activities…</p>:data.error?<p role="alert" className="error">{data.error}</p>:<>
      {!visible.length && <p className="ft-empty">{rows.length?'No activities match this period and filters.':'No activities for '+year+'. Add the first one to get started.'}</p>}
      {sheet?<Sheet travel={travel} rows={visible} open={setEntry}/>:<Calendar year={year} month={month} travel={travel} rows={visible} open={setEntry}/>}
    </>}
    {entry && <Entry tracker={tracker} initial={entry} people={data?.people||[]} user={user} rows={rows} demo={demo} close={()=>setEntry(null)} saved={saved}
      masters={data?.masters} manage={manage} removed={removed}/>}
    {managing && <FieldMasters masters={data.masters} user={user} update={masters=>setResult(r=>({...r,masters}))} close={()=>setManaging(false)}/>}
  </section>;
}
