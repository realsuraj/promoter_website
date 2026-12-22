import React, { useEffect, useState } from 'react';
import { Mail, Phone, RefreshCw } from 'lucide-react';
import { request } from '../core/api.js';
import { DeletePhotoAction, PhotoCard, PhotoDetails } from './PromoterPhotosPage.jsx';

const time = value => new Date(value).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'})+' IST';

function IssueCard({issue, onView, onRemove}) {
  const {photo, mobile, email, resolution, resolvedAt} = issue;
  const [note,setNote] = useState('');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  async function resolve(event) {
    event.preventDefault();
    if (!note.trim() || busy) return;
    setError('');
    setBusy(true);
    try {
      await request('/admin/promoter-issues/'+photo.id+'/resolve','POST',{note:note.trim()});
      onRemove(photo);
    } catch (e) {
      setError(e.message || 'Could not resolve this issue.');
      setBusy(false);
    }
  }
  return <PhotoCard photo={photo} onView={onView}>
    <div className="issue-body">
      {photo.note && <p className="issue-description">{photo.note}</p>}
      <div className="issue-contacts">
        {mobile && <a href={'tel:'+mobile.replace(/[^+0-9]/g,'')}><Phone size={16}/>{mobile}</a>}
        {email && <a href={'mailto:'+encodeURIComponent(email).replace('%40','@')}><Mail size={16}/>{email}</a>}
        {!mobile && !email && <p>No contact details on file</p>}
      </div>
      {resolvedAt ? <div><p>Resolved {time(resolvedAt)}</p>{resolution}</div> :
        <form onSubmit={resolve}>
          <label>Resolution after contact
            <textarea required maxLength={500} rows={3} value={note} disabled={busy} onChange={e=>setNote(e.target.value)} />
          </label>
          {error && <p role="alert" className="error">{error}</p>}
          <button disabled={busy || !note.trim()}>{busy?'Saving...':'Mark resolved'}</button>
        </form>}
      <DeletePhotoAction photo={photo} onDeleted={onRemove} disabled={busy} />
    </div>
  </PhotoCard>;
}

function IssueList({resolved}) {
  const [rows,setRows] = useState([]);
  const [before,setBefore] = useState('');
  const [more,setMore] = useState(false);
  const [loading,setLoading] = useState(true);
  const [selected,setSelected] = useState(null);
  const [error,setError] = useState('');
  useEffect(()=>{
    const controller = new AbortController();
    const params = new URLSearchParams({resolved});
    if (before) params.set('before',before);
    setLoading(true);
    request('/admin/promoter-issues?'+params,'GET',undefined,true,{signal:controller.signal})
      .then(page=>{
        if(controller.signal.aborted) return;
        setRows(previous=>before?[...previous,...page]:page);
        if (page.length) setCursor(page.at(-1).photo.id);
        setMore(page.length===25);
      }).catch(()=>{if(!controller.signal.aborted) setError('Could not load issues. Try refreshing.');})
      .finally(()=>{if(!controller.signal.aborted) setLoading(false);});
    return ()=>controller.abort();
  },[resolved,before]);
  const [cursor,setCursor] = useState('');
  function removeIssue(photo) {
    setRows(items => items.filter(item => item.photo.id !== photo.id));
    setSelected(current => current?.id === photo.id ? null : current);
  }

  return <>
    <section className="photo-gallery" aria-label="Issue reports" tabIndex={0}>
      {error && <p role="alert" className="error">{error}</p>}
      {!loading && !rows.length && !error && !more && <p className="photo-empty">No {resolved?'resolved':'open'} issues.</p>}
      <div className="photo-grid issue-grid">{rows.map(issue=><IssueCard key={issue.photo.id} issue={issue}
        onView={setSelected} onRemove={removeIssue}/>)}</div>
      {loading && <p className="photo-empty" role="status">Loading issues…</p>}
      {more && !loading && !error && <button type="button" className="plain photo-more" onClick={()=>setBefore(cursor)}>Load more</button>}
    </section>
    {selected && <PhotoDetails photo={selected} onClose={()=>setSelected(null)} onDeleted={removeIssue}/>}
  </>;
}

export default function PromoterIssues({ navigation }) {
  const [resolved,setResolved] = useState(false);
  const [revision,refresh] = useState(0);
  return <>
    <div className="pagehead"><h1>Employer</h1></div>
    {navigation}
    <div className="photo-toolbar">
      {[false,true].map(value=><button key={String(value)} aria-pressed={resolved===value}
        className={resolved===value?'':'plain'} onClick={()=>setResolved(value)}>{value?'Resolved':'Open'}</button>)}
      <button className="plain" onClick={()=>refresh(n=>n+1)}><RefreshCw/>Refresh</button>
    </div>
    <IssueList key={String(resolved)+revision} resolved={resolved}/>
  </>;
}
