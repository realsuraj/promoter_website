import React, { useEffect, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, List, Plus, RefreshCw, X, Camera, Pencil } from 'lucide-react';
import { request } from '../core/api.js';
import { businessDateKey } from '../core/businessTime.js';
import { asmKey, calendar, dates, examples, filterRows, months, pad, statuses, titles, tone, weeks } from './fieldCalendar.js';
import './field-trackers.css';

const endpoint = tracker => '/admin/trackers/'+tracker;
const yearNow = () => Number(businessDateKey().slice(0,4));
const samples = new Map();
const byDate = (a,b) => a.start.localeCompare(b.start) || a.serial-b.serial;
const distinct = (rows,key) => [...new Set(rows.map(row=>row[key]).filter(Boolean))].sort((a,b)=>a.localeCompare(b));

function Status({value}) {
  return <span className={'ft-status '+tone(value)}><i />{value}</span>;
}

function Calendar({year,rows,travel,open}) {
  const today = businessDateKey();
  return <div className="ft-scroll" tabIndex={0} role="region" aria-label="Year calendar">
    <div className="ft-grid">
      <div className="ft-month ft-week">Week</div>
      {months.map((month,i)=><div key={month} className={'ft-month '+(today.startsWith(year+'-'+pad(i+1))?'now':'')}>{month}</div>)}
      {calendar(year,rows).map((cells,i)=><React.Fragment key={i}>
        <div className="ft-week"><b>W{i+1}</b><small>{weeks[i]}</small></div>
        {cells.map(({first,last,entries})=><div key={first} className={'ft-cell '+(today>=first && today<=last?'now':'')}
          aria-label={first+' to '+last}>
          {entries.map(row=><button type="button" className={'ft-event '+tone(row.status)} key={row.serial}
            onClick={()=>open(row)} title={[row.status,row.asmName,row.city,dates(row),row.purpose || row.brand+' · '+row.store+' · '+row.displayType].join(' · ')}>
            <b><i aria-label={row.status} />{pad(row.serial)}. {travel?row.asmName:row.store}</b>
            <span>{row.city} · {travel?dates(row):row.displayType}</span>
            {!travel && <span>{row.brand} {row.hasPhoto && <Camera size={12}/>}</span>}
          </button>)}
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

function Entry({tracker,initial,user,people,rows,demo,close,saved}) {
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
        {field('city','City',120,distinct(rows,'city'))}
        {['start','end'].map((key,i)=><label key={key}>{i?'To':'From'}<input type="date" required min={i?draft.start:'1900-01-01'}
          max="9999-12-31" value={draft[key]} onChange={event=>change(key,event.target.value)}/></label>)}
        {travel?<label className="wide">Purpose of visit<textarea required maxLength={500} value={draft.purpose||''}
          onChange={event=>change('purpose',event.target.value)}/></label>:<>
          {field('brand','Brand',120,distinct(rows,'brand'))}{field('store','Store name',160,distinct(rows,'store'))}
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
      <footer><button disabled={busy} type="button" onClick={close}>{editing?'Cancel':'Close'}</button>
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
  const visible=filterRows(rows,filters);
  const changeYear=next=>{setYear(next);setFilters({});setMessage('');};
  const add=()=>{
    const date=year===yearNow()?businessDateKey():year+'-01-01';
    const manager=managers.get(filters.asm);
    const {brand,city}=filters;
    setEntry({start:date,end:date,status:'Planned',brand,city,asmId:manager?.asmId,asmName:manager?.asmName,
      ...(user.role==='ASM'?{asmId:user.id,asmName:user.name}:{})});
  };
  const saved=row=>{
    if(row.start>year+'-12-31'||row.end<year+'-01-01') changeYear(Number(row.start.slice(0,4)));
    if(!filterRows([row],filters).length) setFilters({});
    setEntry(null);setMessage('Saved #'+pad(row.serial));refresh(n=>n+1);
  };
  return <section className="ft">
    <div className="ft-top"><h1>{titles[tracker]} Tracker</h1>
      <div className="ft-years"><button aria-label="Previous year" disabled={year<=1900} onClick={()=>changeYear(year-1)}><ChevronLeft/></button>
        <strong>{year}</strong><button aria-label="Next year" disabled={year>=9999} onClick={()=>changeYear(year+1)}><ChevronRight/></button></div>
      <div className="ft-toggle"><button aria-pressed={!sheet} onClick={()=>setSheet(false)}><CalendarDays/>Year</button>
        <button aria-pressed={sheet} onClick={()=>setSheet(true)}><List/>Master sheet</button></div>
      <button className="blue" disabled={!data || !!data.error} onClick={add}><Plus/>{travel?'Add trip':'Add display'}</button>
    </div>
    <div className="ft-tools">
      {Object.entries(travel?{asm:'ASM'}:{brand:'Brand',asm:'ASM',city:'City'}).map(([field,label])=>
        <label key={field}>{label}<select aria-label={label} value={filters[field]||''} onChange={event=>setFilters({...filters,[field]:event.target.value})}>
          <option value="">All</option>{field==='asm'?[...managers].sort(([,a],[,b])=>a.asmName.localeCompare(b.asmName)).map(([id,row])=>{
            const person=data.people.find(p=>p.id===row.asmId);
            return <option key={id} value={id}>{row.asmName}{person?' ('+person.login+')':''}</option>;
          }):distinct(rows,field).map(v=><option key={v}>{v}</option>)}</select></label>)}
      <button onClick={()=>setFilters({})}>Show all</button>
      <button title="Refresh" aria-label="Refresh" onClick={()=>{refresh(n=>n+1);setMessage('');}}><RefreshCw/></button>
      {!previewOnly && user.role!=='ASM' && <button className="ft-demo" onClick={()=>{setDemo(!demo);setLocalYear(yearNow());setFilters({});setMessage('');}}>{demo?'Return to live data':'Try sample data'}</button>}
      <span className="ft-count" role="status">{message && message+' · '}{visible.length} {visible.length===1?'activity':'activities'}</span>
    </div>
    <div className="ft-legend">{statuses[tracker].map(status=><Status key={status} value={status}/>)}
      {demo && <strong>Sample data · Edits reset on reload</strong>}</div>
    {!data?<p>Loading activities…</p>:data.error?<p role="alert" className="error">{data.error}</p>:<>
      {!visible.length && <p className="ft-empty">{rows.length?'No activities match these filters.':'No activities for '+year+'. Add the first one to get started.'}</p>}
      {sheet?<Sheet travel={travel} rows={visible} open={setEntry}/>:<Calendar year={year} travel={travel} rows={visible} open={setEntry}/>}
    </>}
    {entry && <Entry tracker={tracker} initial={entry} people={data?.people||[]} user={user} rows={rows} demo={demo} close={()=>setEntry(null)} saved={saved}/>}
  </section>;
}
