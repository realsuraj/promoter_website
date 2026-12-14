import React,{useEffect,useState} from 'react';
import {Download,X} from 'lucide-react';
import {repository,request} from '../core/api.js';
import {isProductAvailableAt} from './productPricing.js';
import './sql-import.css';

const stockFor=(candidate,product)=>product.locationStocks?.find(item=>candidate.locationId?item.locationId===candidate.locationId:item.locationName===candidate.location)?.stock??0;

function availableCatalog(products, candidate) {
  const active = products.filter(product => product.status === 'Active' && product.productType === 'SALE');
  const local = active.filter(product => isProductAvailableAt(product, candidate.locationId ??
    product.locationStocks?.find(stock => stock.locationName === candidate.location)?.locationId));
  const packsWithChildren = products => new Set(products.flatMap(product => product.parentIds ?? []));
  const allPacks = packsWithChildren(active);
  const localPacks = packsWithChildren(local);
  return local.filter(product => !allPacks.has(product.id) || localPacks.has(product.id));
}

export default function AccessExport({candidate,revision,onClose}){
  const [sourceRevision,setSourceRevision]=useState(0);
  const [products,setProducts]=useState([]),[selected,setSelected]=useState([]),[password,setPassword]=useState(''),[confirm,setConfirm]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[success,setSuccess]=useState('');
  useEffect(()=>{const refresh=()=>setSourceRevision(value=>value+1);window.addEventListener('kiosk-records-changed',refresh);return()=>window.removeEventListener('kiosk-records-changed',refresh);},[]);
  useEffect(()=>{let current=true;repository('products').list().then(catalog=>{if(!current)return;const available=availableCatalog(catalog,candidate);setProducts(available);setSelected(values=>values.filter(productId=>available.some(product=>product.id===productId)));}).catch(failure=>current&&setError(failure.message));return()=>{current=false;};},[revision,sourceRevision,candidate]);
  const parents=products.filter(product=>product.role!=='CHILD');
  const children=products.filter(product=>product.role==='CHILD');
  const includedIds=new Set(selected);
  for(const product of products){
    if(product.role==='CHILD'&&product.parentIds?.some(id=>includedIds.has(id)))includedIds.add(product.id);
  }
  for(const product of children.filter(item=>selected.includes(item.id))){
    for(const parentId of product.parentIds||[])includedIds.add(parentId);
  }
  for(const product of products){
    if(product.role==='CHILD'&&product.parentIds?.some(id=>includedIds.has(id)))includedIds.add(product.id);
  }
  const includedProducts=products.filter(product=>includedIds.has(product.id));
  const toggleProduct=(productId,checked)=>setSelected(values=>checked?[...new Set([...values,productId])]:values.filter(id=>id!==productId));
  async function submit(event){
    event.preventDefault();setError('');setSuccess('');
    if(!password||!confirm){setError('Enter and confirm a file password.');return;}
    if(password!==confirm){setError('The passwords do not match.');return;}
    if(!selected.length){setError('Select at least one product.');return;}
    setBusy(true);
    try{
      const data=await request('/admin/promoters/'+encodeURIComponent(candidate.id)+'/access-file','POST',{password,productIds:selected});
      const columns=['format','version','kdf','iterations','salt','nonce','ciphertext'];
      const csv=[columns.join(','),columns.map(key=>`"${String(data[key]??'').replaceAll('"','""')}"`).join(',')].join('\r\n');
      const url=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}));
      const anchor=document.createElement('a');anchor.href=url;anchor.download='promoter-'+candidate.employeeCode+'.csv';anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
      setPassword('');setConfirm('');setSuccess('Login CSV downloaded. Give the promoter this CSV and its password to sign in offline.');
    }catch(failure){setError(failure.message);}finally{setBusy(false);}
  }
  const productChoices=(items)=><div className="productchoices">{items.map(product=><label key={product.id}><input type="checkbox" checked={selected.includes(product.id)} onChange={event=>toggleProduct(product.id,event.target.checked)}/>{product.imageUrl&&<img className="access-product-thumb" src={product.imageUrl} alt=""/>}<span>{product.name} · {product.sku} · {stockFor(candidate,product)} available</span></label>)}</div>;
  return <div className="overlay" onClick={()=>!busy&&onClose()}>
    <section className="dialog access-export-dialog" role="dialog" aria-modal="true" aria-labelledby="access-export-title" onClick={event=>event.stopPropagation()}>
      <header><h2 id="access-export-title">Export login CSV</h2><button type="button" aria-label="Close" onClick={onClose} disabled={busy}><X/></button></header>
      <div className="access-export-body">
        <p>Create a password-protected login CSV for this promoter's offline mobile access.</p>
        <div className="access-candidate"><strong>{candidate.name}</strong><span>{candidate.employeeCode}</span></div>
        <form onSubmit={submit}>
          <div className="accessfields">
            <label>File password<input required type="password" minLength={4} maxLength={200} autoComplete="new-password" value={password} disabled={busy} onChange={event=>setPassword(event.target.value)}/></label>
            <label>Confirm password<input required type="password" minLength={4} maxLength={200} autoComplete="new-password" value={confirm} disabled={busy} onChange={event=>setConfirm(event.target.value)}/></label>
          </div>
          <fieldset disabled={busy}>
            <legend>Assigned products</legend>
            <button type="button" className="plain" onClick={()=>setSelected(products.map(product=>product.id))}>Select all</button>
            <button type="button" className="plain" onClick={()=>setSelected([])}>Clear selection</button>
            {!products.length&&<p>No active sale products are available at this promoter’s location.</p>}
            {parents.length>0&&<><p className="access-child-note">Parent packs ({parents.length})</p>{productChoices(parents)}</>}
            {children.length>0&&<><p className="access-child-note">Child products ({children.length})</p>{productChoices(children)}</>}
            {includedProducts.length>selected.length&&<p className="access-child-note">{includedProducts.length} products will be included, including linked parent packs or children needed for the selected products.</p>}
          </fieldset>
          <footer className="access-export-actions"><button type="button" className="plain" onClick={onClose} disabled={busy}>Cancel</button><button className="blue" disabled={busy||!selected.length}><Download/>{busy?'Creating CSV...':'Download login CSV'}</button></footer>
        </form>
        {error&&<p className="error" role="alert">{error}</p>}{success&&<p className="access-success" role="status">{success}</p>}
      </div>
    </section>
  </div>;
}
