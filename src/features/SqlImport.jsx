import React,{useId,useRef,useState} from 'react';
import {Upload} from 'lucide-react';
import {importSales} from '../core/api.js';
import './sql-import.css';

export default function SqlImport({onImported,onFinished,iconOnly=false}){
  const [open,setOpen]=useState(false),[files,setFiles]=useState([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[result,setResult]=useState(null);
  const dialog=useRef(null);
  const titleId=useId();
  async function submit(event){
    event.preventDefault();setBusy(true);setError('');setResult(null);
    try{const summary=await importSales(files);setResult(summary);setFiles([]);event.target.reset();onImported(summary);}
    catch(failure){setError(failure.message);}
    finally{setBusy(false);onFinished?.();}
  }
  const content = <>
    {(iconOnly || open)&&<form onSubmit={submit}>
      <p>Choose a sales or presence CSV from the mobile app. Importing a CSV restores matching deleted check-ins and GPS samples.</p>
      <p>Original sale dates and prices are preserved. The complete import is saved together; errors leave your data unchanged.</p>
      <div className="importcontrols">
        <label>CSV backup <input type="file" accept=".csv,text/csv" required disabled={busy} onChange={event=>{setFiles(Array.from(event.target.files));setError('');setResult(null);}}/></label>
        <button className="green" type="submit" disabled={busy||!files.length}>{busy?'Importing…':'Import sales and presence'}</button>
      </div>
    </form>}
    {error&&<p className="error" role="alert">{error}</p>}
    {result&&<div role="status">
      <p>Imported {result.salesAdded} sales, {result.presenceAdded} check-ins, and {result.locationSamplesAdded||0} GPS samples. Updated {result.presenceUpdated} checkouts.</p>
      {(result.presenceRestored > 0 || result.locationSamplesRestored > 0) &&
        <p>Restored {result.presenceRestored||0} deleted check-ins and {result.locationSamplesRestored||0} deleted GPS samples.</p>}
      {result.locationSamplesUpdated > 0 &&
        <p>Matched {result.locationSamplesUpdated} saved GPS samples to kiosk coordinates registered on the phone.</p>}
      {(result.salesSkipped > 0 || result.presenceSkipped > 0 || result.locationSamplesSkipped > 0) &&
        <p>Skipped {result.salesSkipped} sales, {result.presenceSkipped} check-ins, and {result.locationSamplesSkipped||0} GPS samples already saved.</p>}
      {!!result.workDates?.length && <p>Attendance work dates · {result.workDates.join(', ')}</p>}
    </div>}
  </>;
  if (iconOnly) return <>
    <button type="button" className="blue" aria-label="Import sales &amp; presence" title="Import sales &amp; presence"
      aria-haspopup="dialog" onClick={() => dialog.current.showModal()}><Upload aria-hidden="true" /></button>
    <dialog className="dialog sql-import-dialog" ref={dialog} aria-labelledby={titleId}>
      <header><h2 id={titleId}>Import sales &amp; presence</h2></header>
      <div className="sql-import-body">{content}</div>
      <form method="dialog"><footer><button className="plain">Close</button></footer></form>
    </dialog>
  </>;
  return <section className="importpanel panel">
    <button className="blue" onClick={()=>setOpen(!open)} aria-expanded={open}><Upload/>Import sales &amp; presence</button>
    {content}
  </section>;
}
