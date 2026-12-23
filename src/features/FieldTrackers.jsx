import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Clock3, Eye, ImageOff, LayoutGrid, MapPin, Pencil, Plus, Tag, X } from 'lucide-react';
import { request } from '../core/api.js';
import RowActions from '../shared/RowActions.jsx';
import { businessDateKey } from '../core/businessTime.js';
import { calendar, channels, dates, displayMonthCount, displayPeriod, examples, filterRows, monthDays, monthRows, months, pad, statuses, titles, tone, weeks, zones } from './fieldCalendar.js';
import { indiaCities, indiaStates } from './indiaLocations.js';
import './field-trackers.css';

const endpoint = tracker => '/admin/trackers/'+tracker;
const yearNow = () => Number(businessDateKey().slice(0,4));
const samples = new Map();
const byDate = (a,b) => a.start.localeCompare(b.start) || a.serial-b.serial;
const distinct = (rows,key) => [...new Set(rows.map(row=>row[key]).filter(Boolean))].sort((a,b)=>a.localeCompare(b));

function displayDuration({start,end}) {
  const count = displayMonthCount(start,end);
  return count === 1 ? '1 month' : `${count} months`;
}

function Status({value}) {
  return <span className={'ft-status '+tone(value)}><i />{value}</span>;
}

function VisibilityTimeline({year,month,rows,open,demo,add}) {
  const today=businessDateKey();
  const periods=month?[month]:months.map((_,i)=>i+1);
  const [photos,setPhotos]=useState({});
  useEffect(()=>{
    if(demo) return;
    const controller=new AbortController();
    const urls=[];
    setPhotos({});
    for(const row of rows.filter(row=>row.hasPhoto)) {
      request(endpoint('visibility')+'/'+row.serial+'/photo','GET',undefined,true,{binary:true,signal:controller.signal})
        .then(blob=>{
          if(controller.signal.aborted) return;
          const url=URL.createObjectURL(blob);
          urls.push(url);
          setPhotos(previous=>({...previous,[row.serial]:url}));
        }).catch(()=>{
          if(!controller.signal.aborted) setPhotos(previous=>({...previous,[row.serial]:null}));
        });
    }
    return ()=>{controller.abort();urls.forEach(url=>URL.revokeObjectURL(url));};
  },[rows,demo]);
  return <div className="ft-scroll" role="region" tabIndex={0} aria-label={month?'Monthly store displays':'Yearly store displays'}>
    <div className={'ft-visibility '+(month?'ft-visibility-month':'')}>
      {periods.map(period=><section className="ft-visibility-column" key={period} aria-label={months[period-1]}>
        <div className={'ft-month '+(today.startsWith(year+'-'+pad(period))?'now':'')}>{months[period-1]}</div>
        <div className="ft-visibility-cards">
          {monthRows(rows,year,period).map(row=>{
            const photo = demo ? row.image : photos[row.serial];
            const duration = displayDuration(row);
            return <button type="button" key={row.serial} className={'ft-visibility-card '+tone(row.status)}
              aria-label={`${row.store}, type ${row.displayType || 'unspecified'}, duration ${duration}, brand ${row.brand || 'unspecified'}, ${row.status}`}
              onClick={()=>open(row)}>
              <span className="ft-visibility-heading">
                <b>{row.store}</b>
                <i aria-hidden="true" />
              </span>
              <span className="ft-visibility-media">
                {photo ? <img src={photo} alt="" loading="lazy"/> : <ImageOff aria-hidden="true" />}
              </span>
              <span className="ft-visibility-meta">
                <span><LayoutGrid aria-hidden="true" /><span>{row.displayType || '—'}</span></span>
                <span className="ft-visibility-duration"><Clock3 aria-hidden="true" /><span>{duration}</span></span>
                <span className="ft-visibility-brand"><Tag aria-hidden="true" /><span>{row.brand || '—'}</span></span>
              </span>
            </button>;
          })}
        </div>
        <div className="ft-calendar-add">
          <button type="button" aria-label={'Add display for '+months[period-1]+' '+year} onClick={()=>add(period)}><Plus size={14}/>Add display</button>
        </div>
      </section>)}
    </div>
  </div>;
}

function Calendar({year,month,rows,travel,open,demo,addDisplay,addTrip}) {
  if (!travel) return <VisibilityTimeline year={year} month={month} rows={rows} open={open} demo={demo} add={addDisplay}/>;
  const today = businessDateKey();
  const tripAction = date => <div className="ft-calendar-add">
    <button type="button" aria-label={`Add trip on ${date}`} onClick={()=>addTrip(date)}>
      <Plus size={14} aria-hidden="true" />Add trip
    </button>
  </div>;
  const card = row=><button type="button" className={'ft-event '+tone(row.status)} key={row.serial}
    onClick={()=>open(row)} aria-label={[row.asmName,dates(row),row.city,row.status].filter(Boolean).join(', ')}>
    <span className="ft-event-heading"><b>{row.asmName}</b><i aria-hidden="true" /></span>
    <span className="ft-event-detail"><CalendarDays aria-hidden="true" /><span>{dates(row)}</span></span>
    <span className="ft-event-detail"><MapPin aria-hidden="true" /><span>{row.city}</span></span>
  </button>;
  if (month) {
    const days=monthDays(year,month);
    return <div className="ft-scroll ft-travel-scroll" role="region" tabIndex={0} aria-label="Month calendar">
      <div className="ft-grid ft-days">
        {['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(d=><div className="ft-month" key={d}>{d}</div>)}
        {days.map((date,i)=>date?<div key={date} aria-label={date} className={'ft-cell '+(date===today?'now':'')}>
          <time dateTime={date}>{Number(date.slice(8))}</time>
          {rows.filter(r=>r.start<=date && r.end>=date).map(card)}
          {tripAction(date)}
        </div>:<div className="ft-cell ft-blank" key={i}/>)}
      </div>
    </div>;
  }
  return <div className="ft-scroll ft-travel-scroll" tabIndex={0} role="region" aria-label="Year calendar">
    <div className="ft-grid">
      <div className="ft-month ft-week">Week</div>
      {months.map((month,i)=><div key={month} className={'ft-month '+(today.startsWith(year+'-'+pad(i+1))?'now':'')}>{month}</div>)}
      {calendar(year,rows).map((cells,i)=><React.Fragment key={i}>
        <div className="ft-week"><b>W{i+1}</b><small>{weeks[i]}</small></div>
        {cells.map(({first,last,entries})=><div key={first} className={'ft-cell '+(today>=first && today<=last?'now':'')}
          aria-label={first+' to '+last}>
          {entries.map(card)}
          {tripAction(today>=first && today<=last ? today : first)}
        </div>)}
      </React.Fragment>)}
    </div>
  </div>;
}

function Sheet({rows,travel,open}) {
  return <div className="ft-scroll"><table><thead><tr>
    <th>No.</th>{!travel && <th>Brand</th>}<th>ASM</th><th>{travel?'Travel city':'City'}</th><th>Zone</th>
    {travel?<th>Purpose</th>:<><th>Store name</th><th>Channel</th><th>Visibility type</th><th>Duration</th><th>Photo</th></>}
    <th>From</th><th>To</th><th>Status</th><th>Details</th>
  </tr></thead><tbody>{rows.map(row=><tr key={row.serial}>
    <td>{pad(row.serial)}</td>{!travel && <td>{row.brand}</td>}<td>{row.asmName}</td><td>{row.city}</td><td>{row.zone || 'Unassigned'}</td>
    {travel?<td>{row.purpose}</td>:<><td>{row.store}</td><td>{row.channel || 'Unassigned'}</td><td>{row.displayType}</td><td>{displayDuration(row)}</td><td>{row.hasPhoto?'Yes':'—'}</td></>}
    <td>{row.start}</td><td>{row.end}</td><td><Status value={row.status}/></td>
    <td><RowActions label={`More actions for record ${pad(row.serial)}`} items={[
      { label: 'View details', icon: Eye, onSelect: () => open(row) },
    ]} /></td>
  </tr>)}</tbody></table></div>;
}

function SearchChoice({label,id,value,options,onChange,placeholder,required=false}) {
  const input=useRef(null);
  useEffect(()=>{
    const valid=!value||options.includes(value);
    input.current.setCustomValidity(valid?'':'Select a '+label.toLowerCase()+' from the search results.');
  },[value,options,label]);
  return <label>{label}<input ref={input} type="text" list={id} value={value||''} required={required} placeholder={placeholder} autoComplete="off"
    onChange={event=>onChange(options.find(option=>option.toLowerCase()===event.target.value.toLowerCase())||event.target.value)}/>
    <datalist id={id}>{options.map(option=><option key={option} value={option}/>)}</datalist>
  </label>;
}

function IndiaCitySelect({value,existing,onChange}) {
  const originalCity=useRef(value);
  const [states,setStates]=useState([]);
  const [stateCode,setStateCode]=useState('');
  const [stateText,setStateText]=useState('');
  const [cities,setCities]=useState([]);
  const [loading,setLoading]=useState(true);
  useEffect(()=>{
    let active=true;
    indiaStates().then(items=>{
      if(!active) return;
      setStates(items);
      const selected=items.find(state=>value?.endsWith(', '+state.name));
      setStateCode(selected?.iso2||'');setStateText(selected?.name||'');
      setLoading(false);
    });
    return ()=>{active=false;};
  },[]);
  useEffect(()=>{
    let active=true;
    setCities([]);
    if(stateCode){
      setLoading(true);
      indiaCities(stateCode).then(items=>{if(active)setCities(items);}).catch(()=>{}).finally(()=>{if(active)setLoading(false);});
    }
    return ()=>{active=false;};
  },[stateCode]);
  const state=states.find(item=>item.iso2===stateCode);
  const options=state?cities.map(city=>city+', '+state.name):[];
  const cityNames=new Set(cities.map(city=>city.toLowerCase()));
  const savedCities=[...new Set([...existing,originalCity.current].filter(Boolean))].filter(city=>!options.includes(city) &&
    (!state||city===originalCity.current||city.endsWith(', '+state.name)||cityNames.has(city.toLowerCase()))).sort((a,b)=>a.localeCompare(b));
  return <>
    <SearchChoice label="State / UT" id="ft-india-states" value={stateText} options={states.map(item=>item.name)} placeholder={states.length?'Search state':'Loading Indian states…'} onChange={text=>{
      setStateText(text);
      const next=states.find(item=>item.name===text)?.iso2||'';
      if(next!==stateCode){setStateCode(next);setCities([]);setLoading(!!next);onChange('');}
    }}/>
    <SearchChoice label="City" id="ft-india-cities" required value={value} options={[...options,...savedCities]} placeholder={loading?'Loading cities…':'Search city'} onChange={city=>{
      const matchingState=states.find(item=>city.endsWith(', '+item.name));
      if(matchingState){setStateCode(matchingState.iso2);setStateText(matchingState.name);}
      onChange(city);
    }}/>
  </>;
}

function MonthPicker({value,onChange}) {
  const [open,setOpen]=useState(false);
  const [year,setYear]=useState(Number(value.slice(0,4)));
  const [month,setMonth]=useState(Number(value.slice(5,7)));
  return <div className="ft-month-picker">
    <label>Start month<button type="button" aria-expanded={open} onClick={()=>{
      setYear(Number(value.slice(0,4)));setMonth(Number(value.slice(5,7)));setOpen(!open);
    }}>{months[Number(value.slice(5,7))-1]} {value.slice(0,4)} <CalendarDays size={16}/></button></label>
    {open && <div className="ft-month-picker-panel">
      <div className="ft-picker-year">
        <button type="button" aria-label="Previous year" disabled={year<=1900} onClick={()=>setYear(year-1)}><ChevronLeft size={16}/></button>
        <input aria-label="Year" type="number" min={1900} max={9999} value={year} onChange={e=>setYear(Number(e.target.value))} onKeyDown={e=>{if(e.key==='Enter')e.preventDefault();}}/>
        <button type="button" aria-label="Next year" disabled={year>=9999} onClick={()=>setYear(year+1)}><ChevronRight size={16}/></button>
      </div>
      <div className="ft-picker-months">{months.map((label,i)=><button type="button" key={label} aria-pressed={month===i+1} onClick={()=>setMonth(i+1)}>{label}</button>)}</div>
      <div className="ft-picker-actions"><button type="button" onClick={()=>setOpen(false)}>Cancel</button>
        <button type="button" className="blue" disabled={!Number.isInteger(year)||year<1900||year>9999} onClick={()=>{onChange(year+'-'+pad(month));setOpen(false);}}>OK</button>
      </div>
    </div>}
  </div>;
}

function TripDatePicker({label,value,min='1900-01-01',onChange,open,onOpen}) {
  const [year,setYear]=useState(Number(value.slice(0,4)));
  const [month,setMonth]=useState(Number(value.slice(5,7)));
  const [selected,setSelected]=useState(value);
  const validYear=Number.isInteger(year)&&year>=1900&&year<=9999;
  const viewMonth=year+'-'+pad(month);
  const days=validYear?monthDays(year,month):[];
  const today=businessDateKey();
  function showDate(date) {
    setSelected(date);setYear(Number(date.slice(0,4)));setMonth(Number(date.slice(5,7)));
  }
  function move(step) {
    const next=month+step;
    if(next<1||next>12)setYear(year+step);
    setMonth(next<1?12:next>12?1:next);
  }
  return <div className="ft-month-picker">
    <label>{label}<button type="button" aria-expanded={open} onClick={()=>{showDate(value);onOpen(!open);}}>
      {value.slice(8)} {months[Number(value.slice(5,7))-1]} {value.slice(0,4)} <CalendarDays size={16}/>
    </button></label>
    {open && <div className="ft-month-picker-panel">
      <div className="ft-picker-year">
        <button type="button" aria-label="Previous month" disabled={!validYear||year===1900&&month===1} onClick={()=>move(-1)}><ChevronLeft size={16}/></button>
        <select aria-label="Month" value={month} onChange={e=>setMonth(Number(e.target.value))}>
          {months.map((item,i)=><option value={i+1} key={item}>{item}</option>)}
        </select>
        <input aria-label="Year" type="number" min={1900} max={9999} value={year} onChange={e=>setYear(Number(e.target.value))} onKeyDown={e=>{if(e.key==='Enter')e.preventDefault();}}/>
        <button type="button" aria-label="Next month" disabled={!validYear||year===9999&&month===12} onClick={()=>move(1)}><ChevronRight size={16}/></button>
      </div>
      <div className="ft-picker-days">
        {['M','T','W','T','F','S','S'].map((day,i)=><span key={i}>{day}</span>)}
        {days.map((day,i)=>day?<button type="button" key={day} disabled={day<min} title={day} aria-label={day} aria-pressed={day===selected} onClick={()=>setSelected(day)}>{Number(day.slice(8))}</button>:<span key={'blank-'+i}/>)}
      </div>
      <div className="ft-picker-actions">
        <button type="button" disabled={today<min} onClick={()=>showDate(today)}>Today</button>
        <button type="button" onClick={()=>onOpen(false)}>Cancel</button>
        <button type="button" className="blue" disabled={!validYear||!selected.startsWith(viewMonth)||selected<min} onClick={()=>{onChange(selected);onOpen(false);}}>OK</button>
      </div>
    </div>}
  </div>;
}

function MasterSelect({label,value,options,onChange,canAdd,onAdd,maxLength,disabled=false}) {
  const [adding,setAdding]=useState(false);
  const [name,setName]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const addValue='__ft_add_new__';
  async function save() {
    setBusy(true);setError('');
    try {await onAdd(name.trim());setAdding(false);setName('');}
    catch(e){setError(e.message);}
    finally{setBusy(false);}
  }
  return <div className="ft-master-select">
    <label>{label}<select required disabled={disabled||busy} value={adding?addValue:value||''} onChange={event=>{
      if(event.target.value===addValue){setAdding(true);onChange('');}
      else{setAdding(false);setError('');onChange(event.target.value);}
    }}><option value="">Select {label.toLowerCase()}</option>
      {options.map(item=><option key={item} value={item}>{item}</option>)}
      {canAdd && <option value={addValue}>+ Add new {label.toLowerCase()}</option>}
    </select></label>
    {adding && <div className="ft-inline-master">
      <input aria-label={'New '+label.toLowerCase()} placeholder={'Enter '+label.toLowerCase()} value={name} maxLength={maxLength} disabled={busy||disabled} onChange={e=>setName(e.target.value)}
        onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();if(!busy&&!disabled&&name.trim())save();}}}/>
      <button type="button" disabled={busy||disabled||!name.trim()} onClick={save}>{busy?'Adding…':'Add'}</button>
      <button type="button" disabled={busy} onClick={()=>{setAdding(false);setName('');setError('');}}>Cancel</button>
      {error && <small role="alert" className="error">{error}</small>}
    </div>}
  </div>;
}

function Entry({tracker,initial,user,people,rows,demo,close,saved,masters,updateMasters,removed}) {
  const travel = tracker==='travel';
  const [draft,setDraft] = useState(initial);
  const [editing,setEditing] = useState(!initial.serial);
  const [file,setFile] = useState(null);
  const [preview,setPreview] = useState('');
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [openDate,setOpenDate]=useState('');
  const canAddMaster=demo||!['ASM','BRAND_MANAGER'].includes(user.role);
  const duration=displayMonthCount(draft.start,draft.end);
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
  function changeCity(city) {change('city',city);}
  async function addBrand(name) {
    const match=masters.brands.find(item=>item.toLowerCase()===name.toLowerCase());
    if(match){change('brand',match);return;}
    const next=demo?{...masters,brands:[...masters.brands,name]}:
      await request(endpoint('visibility')+'/masters','POST',{type:'brand',name});
    updateMasters(next);
    change('brand',name);
  }
  const nameOptions=people.map(person=>({person,label:people.filter(item=>item.name.toLowerCase()===person.name.toLowerCase()).length>1?person.name+' ('+person.login+')':person.name}));
  const nameValue=nameOptions.find(item=>item.person.id===draft.asmId)?.label||draft.asmName||'';
  function changeName(value) {
    const match=nameOptions.find(item=>item.label.toLowerCase()===value.toLowerCase());
    setDraft(old=>({...old,asmId:match?.person.id||null,asmName:match?.person.name||value}));
  }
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
      const row = Object.fromEntries(Object.entries(draft).filter(([key])=>!['image','hasPhoto','location'].includes(key))
        .map(([key,v])=>[key,typeof v==='string'?v.trim():v]));
      if (row.zone === initial.zone && !zones.includes(row.zone)) delete row.zone;
      const required = ['city',...(row.asmId?[]:['asmName']),...(travel?['purpose']:['brand','store','displayType'])];
      if (user.role==='BRAND_MANAGER' && !row.asmId) throw new Error('Select a registered name from the suggestions.');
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
        body.append('activity',new Blob([JSON.stringify({...row,createOutlet:!travel})],{type:'application/json'}));
        if(file) body.append('photo',file);
        const result=await request(endpoint(tracker),'POST',body);
        row.serial=result.serial;
      }
      saved(row);
    } catch(e) { setError(e.message);setBusy(false); }
  }
  const details = [['ASM name',draft.asmName],[travel?'Travel city':'City',draft.city],['Zone',draft.zone || 'Unassigned'],
    ...(travel?[['From',draft.start],['To',draft.end],['Purpose',draft.purpose]]:[['Period',dates(draft)],['Brand',draft.brand],['Store name',draft.store],['Channel',draft.channel || 'Unassigned'],['Visibility',draft.displayType]])];
  return <dialog ref={dialog} className="ft-dialog" aria-labelledby="ft-title" onCancel={event=>{event.preventDefault();if(!busy)close();}}>
    <header><h2 id="ft-title">{initial.serial?(editing?'Edit ':'')+titles[tracker]+' #'+pad(initial.serial):travel?'Add trip':'Add display'}</h2>
      <button type="button" aria-label="Close" disabled={busy} onClick={close}><X/></button></header>
    <form onSubmit={submit}>
      {editing?<fieldset disabled={busy} className="ft-form">
        {!travel && <label className="wide">Store name<input required maxLength={160} placeholder="Enter store name" value={draft.store||''} onChange={event=>change('store',event.target.value)}/></label>}
        <label className="wide">Name<input required maxLength={200} value={nameValue} readOnly={user.role==='ASM'} list="ft-person-names" autoComplete="off"
          placeholder="Enter name" onChange={event=>changeName(event.target.value)}/>
          <datalist id="ft-person-names">{[...new Set([...nameOptions.map(item=>item.label),...distinct(rows,'asmName')])].map(name=><option key={name} value={name}/>)}</datalist>
        </label>
        <IndiaCitySelect value={draft.city} existing={distinct(travel?rows:masters.stores,'city')} onChange={changeCity}/>
        <label>Zone<select value={draft.zone || ''} onChange={event=>change('zone',event.target.value)}>
          <option value="" disabled={!!initial.zone}>Unassigned</option>
          {initial.zone && !zones.includes(initial.zone) && <option value={initial.zone}>{initial.zone} (previous zone)</option>}
          {zones.map(zone=><option key={zone}>{zone}</option>)}
        </select></label>
        {!travel && <label>Channel<select value={draft.channel || ''} onChange={event=>change('channel',event.target.value)}>
          <option value="" disabled={!!initial.channel}>Unassigned</option>
          {channels.map(channel=><option key={channel}>{channel}</option>)}
        </select></label>}
        {travel?['start','end'].map((key,i)=><TripDatePicker key={key} label={i?'To':'From'} value={draft[key]} min={i?draft.start:'1900-01-01'}
          open={openDate===key} onOpen={open=>setOpenDate(open?key:'')} onChange={date=>setDraft(old=>({...old,[key]:date,...(key==='start'&&date>old.end?{end:date}:{})}))}/>):<>
          <MonthPicker value={draft.start.slice(0,7)} onChange={value=>setDraft(old=>({...old,...displayPeriod(value,duration)}))}/>
          <label>Duration<select value={duration} onChange={event=>setDraft(old=>({...old,...displayPeriod(old.start.slice(0,7),Number(event.target.value))}))}>
            {[...new Set([...Array.from({length:36},(_,i)=>i+1),duration])].sort((a,b)=>a-b).map(n=><option key={n} value={n}>{n} {n===1?'month':'months'}</option>)}
          </select></label>
          <small className="wide">Period: {dates(draft)}</small>
        </>}
        {travel?<label className="wide">Purpose of visit<textarea required maxLength={500} value={draft.purpose||''}
          onChange={event=>change('purpose',event.target.value)}/></label>:<>
          <MasterSelect label="Brand" value={draft.brand} options={masters.brands} canAdd={canAddMaster} maxLength={120}
            onChange={value=>change('brand',value)} onAdd={addBrand}/>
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
      {preview && <figure className="ft-display-evidence"><img alt={'Display at '+(draft.store||'outlet')} src={preview}/><figcaption>{draft.store}</figcaption></figure>}
      {error && <p role="alert" className="error">{error}</p>}
      <footer>{!editing && !demo && user.role==='SUPER_ADMIN' &&
        <button disabled={busy} className="red ft-delete" type="button" onClick={deleteActivity}>Delete {travel?'trip':'display'}</button>}
        <button disabled={busy} type="button" onClick={close}>{editing?'Cancel':'Close'}</button>
        {editing?<button key="save" disabled={busy} className="blue" type="submit">{busy?'Saving…':'Save activity'}</button>
        :<button key="edit" className="blue" type="button" onClick={()=>setEditing(true)}><Pencil/>Edit</button>}</footer>
    </form>
  </dialog>;
}

export default function FieldTrackers({tracker,user,previewOnly=false,selectedYear,onYearChange,routeFilters,onRouteFiltersChange}) {
  const [localYear,setLocalYear]=useState(yearNow);
  const [demo,setDemo]=useState(previewOnly);
  const year = demo ? localYear : selectedYear ?? localYear;
  const setYear = demo ? setLocalYear : onYearChange ?? setLocalYear;
  const [sheet,setSheet]=useState(false);
  const [month,setMonth]=useState(0);
  const [localFilters,setFilters]=useState({});
  const channel=routeFilters?.channel;
  const zone=routeFilters?.zone;
  const filters=useMemo(()=>({
    ...localFilters,
    ...(channel !== undefined && {channel}),
    ...(zone !== undefined && {zone}),
  }),[localFilters,channel,zone]);
  const [entry,setEntry]=useState(null);
  const [result,setResult]=useState(null);
  const [revision,refresh]=useState(0);
  const [message,setMessage]=useState('');
  const travel=tracker==='travel';
  const key=[tracker,year,demo,revision].join('/');
  useEffect(()=>{
    if(demo) {
      const scope=tracker+'/'+user.id;
      if(!samples.has(scope)) samples.set(scope,examples(tracker,yearNow(),businessDateKey()));
      const rows=samples.get(scope).filter(r=>r.start<=year+'-12-31' && r.end>=year+'-01-01').sort(byDate);
      const records=samples.get(scope);
      const masters={brands:distinct(records,'brand'),stores:[...new Map(records.filter(row=>row.store).map(row=>[JSON.stringify([row.store,row.city]),{name:row.store,city:row.city}])).values()]};
      setResult({key,rows,people:[],masters});return;
    }
    const controller=new AbortController();
    request(endpoint(tracker)+'?year='+year,'GET',undefined,true,{signal:controller.signal})
      .then(data=>{if(!controller.signal.aborted)setResult({key,...data});})
      .catch(e=>{if(!controller.signal.aborted)setResult({key,error:e.message});});
    return ()=>controller.abort();
  },[key,tracker,year,demo,user.id]);
  const data=result?.key===key?result:null;
  const rows=data?.rows||[];
  const visible=useMemo(()=>monthRows(filterRows(rows,filters),year,month),[rows,filters,year,month]);
  function changeFilter(field,value) {
    if (routeFilters && Object.hasOwn(routeFilters,field)) {
      onRouteFiltersChange({...routeFilters,[field]:value});
    } else {
      setFilters(current=>({...current,[field]:value}));
    }
  }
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
  function openNewEntry(date) {
    const {brand,city,store}=filters;
    const zone=zones.includes(filters.zone)?filters.zone:undefined;
    const channel=channels.includes(filters.channel)?filters.channel:undefined;
    setEntry({...(travel?{start:date,end:date}:displayPeriod(date.slice(0,7),1)),status:'Planned',brand,city,store,zone,channel,
      ...(user.role==='ASM'?{asmId:user.id,asmName:user.name}:{})});
  }
  function addDisplay(targetMonth=month) {
    const today=businessDateKey();
    const date=year===yearNow() && (!targetMonth||Number(today.slice(5,7))===targetMonth)?today:year+'-'+pad(targetMonth||1)+'-01';
    openNewEntry(date);
  }
  function changeView(view) {
    setSheet(view==='sheet');
    if (view==='year') setMonth(0);
    if (view==='month' && !month) setMonth(Number(businessDateKey().slice(5,7)));
  }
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
      <label className="ft-view-picker">View
        <select value={sheet?'sheet':month?'month':'year'} onChange={event=>changeView(event.target.value)}>
          <option value="year">Year</option>
          <option value="month">Month</option>
          <option value="sheet">Master sheet</option>
        </select>
      </label>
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
      {Object.entries(travel?{city:'Travel city',zone:'Zone'}:{store:'Store name',brand:'Brand',city:'City',channel:'Channel',zone:'Zone'}).map(([field,label])=>
        <label key={field}>{label}<select aria-label={label} value={filters[field]||''} onChange={event=>changeFilter(field,event.target.value)}>
          <option value="">All</option>{(field==='zone'?[...zones,'Unassigned']:field==='channel'?[...channels,'Unassigned']:distinct(rows,field))
            .map(v=><option key={v}>{v}</option>)}</select></label>)}
      {!previewOnly && !['ASM','BRAND_MANAGER'].includes(user.role) && <button className="ft-demo" onClick={()=>{setDemo(!demo);setLocalYear(yearNow());setFilters({});setMessage('');}}>{demo?'Return to live data':'Show demo data'}</button>}
      <span className="ft-count" role="status">{message && message+' · '}{visible.length} {visible.length===1?'activity':'activities'}</span>
    </div>
    <div className="ft-legend">{statuses[tracker].map(status=><Status key={status} value={status}/>)}
      {demo && <strong>Sample data · Edits reset on reload</strong>}</div>
    {!data?<p>Loading activities…</p>:data.error?<p role="alert" className="error">{data.error}</p>:<>
      {!visible.length && <p className="ft-empty">{rows.length?'No activities match this period and filters.':'No activities for '+year+'. Add the first one to get started.'}</p>}
      {sheet?<Sheet travel={travel} rows={visible} open={setEntry}/>:<Calendar year={year} month={month} travel={travel}
        rows={visible} open={setEntry} demo={demo} addDisplay={addDisplay} addTrip={openNewEntry}/>}
    </>}
    {entry && <Entry tracker={tracker} initial={entry} people={data?.people||[]} user={user} rows={rows} demo={demo} close={()=>setEntry(null)} saved={saved}
      masters={data?.masters} updateMasters={masters=>setResult(r=>({...r,masters}))} removed={removed}/>}
  </section>;
}
