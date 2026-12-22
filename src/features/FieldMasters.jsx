import React, { useEffect, useRef, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { request } from '../core/api.js';
import LocationCityFields from '../shared/LocationCityFields.jsx';

export default function FieldMasters({masters,user,update,close}) {
  const dialog=useRef(null);
  const [type,setType]=useState('brand');
  const [name,setName]=useState('');
  const [city,setCity]=useState('');
  const [search,setSearch]=useState('');
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  useEffect(()=>{const el=dialog.current;el.showModal();return ()=>el.close();},[]);
  const store=type==='store';
  const list=store?masters.stores:masters.brands.map(name=>({name}));
  const matches=list.filter(row=>(row.name+' '+(row.city||'')).toLowerCase().includes(search.trim().toLowerCase()));
  async function save(item,remove=false) {
    if(remove && !window.confirm('Delete '+item.name+(store?' in '+item.city:'')+' from the master list?'))return;
    setBusy(true);setError('');setMessage('');
    try {
      const next=await request('/admin/trackers/visibility/masters',remove?'DELETE':'POST',{type,...item});
      update(next);
      if(!remove){setName('');setCity('');setSearch('');}
      setMessage(item.name+(remove?' removed.':' added.'));
    }catch(e){setError(e.message);}finally{setBusy(false);}
  }
  return <dialog ref={dialog} className="ft-dialog ft-masters" aria-label="Brand and store masters"
    onCancel={e=>{e.preventDefault();if(!busy)close();}}>
    <header><h2>Brand &amp; store masters</h2><button type="button" aria-label="Close lists" disabled={busy} onClick={close}><X/></button></header>
    <div className="ft-toggle">{['brand','store'].map(key=><button type="button" key={key} disabled={busy} aria-pressed={key===type}
      onClick={()=>{setType(key);setSearch('');setMessage('');setError('');setName('');setCity('');}}>
      {key==='brand'?'Brands':'Stores'} ({key==='brand'?masters.brands.length:masters.stores.length})
    </button>)}</div>
    <form onSubmit={e=>{e.preventDefault();save({name:name.trim(),city:store?city.trim():null});}}>
      <label>{store?'Store name':'Brand name'}<input required maxLength={store?160:120} value={name} onChange={e=>setName(e.target.value)}/></label>
      {store && <LocationCityFields key={type + ':' + message} value={city} onChange={setCity} disabled={busy} />}
      <button className="blue" disabled={busy||!name.trim()||(store&&!city.trim())}><Plus/>Add {type}</button>
    </form>
    {error && <p className="error" role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
    <input type="search" placeholder={store?'Find store or city':'Find brand'} aria-label="Search master list" value={search} onChange={e=>setSearch(e.target.value)}/>
    <ul>{matches.map(item=><li key={JSON.stringify(item)}><span>{item.name}{store && <small>{item.city}</small>}</span>
      {user.role==='SUPER_ADMIN' && <button type="button" disabled={busy} aria-label={'Delete '+item.name+' '+(item.city||'')} onClick={()=>save(item,true)}><Trash2/></button>}
    </li>)}</ul>
    {!matches.length && <p>No matching entries.</p>}
    <footer><button type="button" disabled={busy} onClick={close}>Done</button></footer>
  </dialog>;
}
