export const demo=import.meta.env.VITE_DEMO_MODE === 'true';
const base=import.meta.env.VITE_API_BASE_URL||'/api/v1';
let token=null;
export async function request(path,method='GET',body){const multipart=body instanceof FormData;const res=await fetch(base+path,{method,credentials:'include',headers:{Accept:'application/json',...(body&&!multipart?{'Content-Type':'application/json'}:{}),...(token?{Authorization:`Bearer ${token}`}:{})},...(body?{body:multipart?body:JSON.stringify(body)}:{})});if(!res.ok){const error=await res.json().catch(()=>null);throw new Error(error?.message||`Request failed (${res.status})`);}return res.status===204?null:res.json();}
export async function importSales(files){if(demo)throw new Error('CSV import requires API mode.');const body=new FormData();for(const file of files)body.append('files',file);return request('/admin/import/sales','POST',body);}
export async function updateProductLocationStocks(product,stocks){if(demo){const key='kiosk-demo-products';const rows=JSON.parse(localStorage.getItem(key)||'null')||await repository('products').list();const locationStocks=product.locationStocks.map(location=>({...location,stock:stocks.find(item=>item.locationId===location.locationId)?.stock??location.stock}));const updated={...product,locationStocks,stock:locationStocks.reduce((sum,location)=>sum+location.stock,0),stockByLocation:locationStocks.map(location=>`${location.locationName}: ${location.stock}`).join(' · ')};localStorage.setItem(key,JSON.stringify(rows.map(row=>row.id===product.id?updated:row)));window.dispatchEvent(new Event('kiosk-records-changed'));return updated;}return request('/admin/products/'+encodeURIComponent(product.id)+'/stock','PATCH',{stocks});}
export async function login(username,password){if(demo){if(username!=='admin'||password!=='demo1234')throw new Error('Invalid demo credentials');return {name:'Administrator'};}const data=await request('/auth/login','POST',{username,password});token=data.accessToken;return data.user||{name:username};}
export async function logout(){try{if(!demo)await request('/auth/logout','POST');}finally{token=null;}}
export function repository(resource,seed=[]){
  const key='kiosk-demo-'+resource;
  const read=()=>JSON.parse(localStorage.getItem(key)||JSON.stringify(seed));
  const write=rows=>localStorage.setItem(key,JSON.stringify(rows));
  const changed=()=>window.dispatchEvent(new Event('kiosk-records-changed'));
  return {
    async list(){if(demo){const rows=read();if(resource!=='products')return rows;const obsolete=new Set(['PRD-001','PRD-002','PRD-003']);const cleaned=rows.filter(row=>!obsolete.has(row.sku));const bySku=new Map(seed.map(row=>[row.sku,{...row}]));for(const row of cleaned)bySku.set(row.sku,{...bySku.get(row.sku),...row});const catalog=[...bySku.values()];if(JSON.stringify(catalog)!==JSON.stringify(rows))write(catalog);return catalog;}const rows=await request('/admin/'+resource);return Array.isArray(rows)?rows:rows.content;},
    async save(row){
      let item;
      if(!demo)item=await request('/admin/'+resource+(row.id?'/'+encodeURIComponent(row.id):''),row.id?'PATCH':'POST',Object.fromEntries(Object.entries(row).filter(([name])=>name!=='id')));
      else {const rows=read();if(resource==='locations'){row={...row,name:String(row.name||'').trim()};if(rows.some(existing=>existing.id!==row.id&&existing.name.toLowerCase()===row.name.toLowerCase()))throw new Error('A location with this name already exists.');}item={...row,id:row.id||crypto.randomUUID()};write(row.id?rows.map(existing=>existing.id===row.id?item:existing):[...rows,item]);}
      changed();return item;
    },
    async remove(id){if(!demo)await request('/admin/'+resource+'/'+encodeURIComponent(id),'DELETE');else {if(resource==='locations'){const [promoters,products]=await Promise.all([repository('promoters').list(),repository('products').list()]);if(promoters.some(promoter=>promoter.locationId===id)||products.some(product=>product.locationStocks?.some(location=>location.locationId===id&&location.stock>0)))throw new Error('This location is assigned to a promoter or has stock. Reassign those records before deleting it.');}write(read().filter(row=>row.id!==id));}changed();}
  };
}
