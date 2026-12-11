import React,{useState} from 'react';
import {Upload} from 'lucide-react';
import {demo,importSales} from '../core/api.js';
import './sql-import.css';

export default function SqlImport({onImported}){
  const [open,setOpen]=useState(false),[files,setFiles]=useState([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[result,setResult]=useState(null);
  async function submit(event){
    event.preventDefault();setBusy(true);setError('');setResult(null);
    try{const summary=await importSales(files);setResult(summary);setFiles([]);event.target.reset();onImported();}
    catch(failure){setError(failure.message);}
    finally{setBusy(false);}
  }
  return <section className="importpanel panel">
    <button className="blue" onClick={()=>setOpen(!open)} aria-expanded={open}><Upload/>Import sales &amp; presence</button>
    {open&&<form onSubmit={submit}>
      <p>Choose the mobile return CSV. Records must belong to an admin-issued candidate file and use its assigned products. Existing records are skipped; an open presence record can be updated with its checkout time.</p>
      <p>Original sale dates and prices are preserved. The complete import is saved together; errors leave your data unchanged.</p>
      {demo?<p className="notice">Connect the Java API to import CSV backups. Imports are unavailable in demo mode.</p>:<div className="importcontrols">
        <label>CSV backup <input type="file" accept=".csv,text/csv" required disabled={busy} onChange={event=>{setFiles(Array.from(event.target.files));setError('');setResult(null);}}/></label>
        <button className="green" type="submit" disabled={busy||!files.length}>{busy?'Importing…':'Import sales and presence'}</button>
      </div>}
    </form>}
    {error&&<p className="error" role="alert">{error}</p>}
    {result&&<p role="status">Imported {result.salesAdded} sales, {result.presenceAdded} check-ins, and {result.locationSamplesAdded||0} GPS samples. Updated {result.presenceUpdated} checkouts. Skipped {result.salesSkipped} sales, {result.presenceSkipped} check-ins, and {result.locationSamplesSkipped||0} GPS samples already saved.</p>}
  </section>;
}
