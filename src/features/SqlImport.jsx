import React,{useState} from 'react';
import {Upload} from 'lucide-react';
import {importSales} from '../core/api.js';
import './sql-import.css';

export default function SqlImport({onImported,onFinished}){
  const [open,setOpen]=useState(false),[files,setFiles]=useState([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[result,setResult]=useState(null);
  async function submit(event){
    event.preventDefault();setBusy(true);setError('');setResult(null);
    try{const summary=await importSales(files);setResult(summary);setFiles([]);event.target.reset();onImported();}
    catch(failure){setError(failure.message);}
    finally{setBusy(false);onFinished?.();}
  }
  return <section className="importpanel panel">
    <button className="blue" onClick={()=>setOpen(!open)} aria-expanded={open}><Upload/>Import sales &amp; presence</button>
    {open&&<form onSubmit={submit}>
      <p>Choose a sales or presence CSV from the mobile app. GPS fixes and punch records appear under the promoter’s attendance day. Existing records are skipped and open check-ins can receive their checkout time.</p>
      <p>Original sale dates and prices are preserved. The complete import is saved together; errors leave your data unchanged.</p>
      <div className="importcontrols">
        <label>CSV backup <input type="file" accept=".csv,text/csv" required disabled={busy} onChange={event=>{setFiles(Array.from(event.target.files));setError('');setResult(null);}}/></label>
        <button className="green" type="submit" disabled={busy||!files.length}>{busy?'Importing…':'Import sales and presence'}</button>
      </div>
    </form>}
    {error&&<p className="error" role="alert">{error}</p>}
    {result&&<p role="status">Imported {result.salesAdded} sales, {result.presenceAdded} check-ins, and {result.locationSamplesAdded||0} GPS samples. Updated {result.presenceUpdated} checkouts. Skipped {result.salesSkipped} sales, {result.presenceSkipped} check-ins, and {result.locationSamplesSkipped||0} GPS samples already saved.</p>}
  </section>;
}
