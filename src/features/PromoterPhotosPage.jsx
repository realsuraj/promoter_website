import React, { useEffect, useRef, useState } from 'react';
import { ImageOff, MapPin, RefreshCw, Trash2 } from 'lucide-react';
import { readPromoterPhoto, request } from '../core/api.js';
import './promoter-photos.css';

const photoType = photo => ({
  ISSUE:'Issue report', PROFILE: 'Profile photo', WORK: 'Work photo', PUNCH_IN: 'Attendance photo',
})[photo.kind];
const photoTime = (value, zone) => new Intl.DateTimeFormat('en-IN', {
  dateStyle:'medium', timeStyle:'short', timeZone:zone || 'Asia/Kolkata',
}).format(new Date(value));

const photoCoordinates = photo => photo.latitude == null || photo.longitude == null ? '' :
  `${photo.latitude.toFixed(6)}, ${photo.longitude.toFixed(6)}`;

export function PhotoImage({photo, thumbnail = false, compact = false}) {
  const [image, setImage] = useState({url:'', failed:false});
  useEffect(() => {
    const controller = new AbortController();
    let objectUrl;
    async function load() {
      try {
        const blob = await readPromoterPhoto(photo.imageUrl, {thumbnail, signal:controller.signal});
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setImage({url:objectUrl, failed:false});
      } catch {
        if (!controller.signal.aborted) setImage({url:'', failed:true});
      }
    }
    void load();
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [photo.imageUrl, thumbnail]);
  if (!image.url || image.failed) return <span className="photo-placeholder">
    {image.failed && <ImageOff aria-hidden="true" />}
    <span className={compact ? 'photo-status-hidden' : undefined}>{image.failed ? 'Image unavailable' : 'Loading image…'}</span>
  </span>;
  return <img src={image.url} alt={`${photoType(photo)} by ${photo.promoterName}`}
    onError={() => setImage({url:'', failed:true})} />;
}

function PhotoLocation({photo}) {
  const coordinates = photoCoordinates(photo);
  if (!coordinates) return null;
  return <a className="photo-location" href={`https://www.google.com/maps?q=${photo.latitude},${photo.longitude}`}
    target="_blank" rel="noopener noreferrer"><MapPin aria-hidden="true" />{coordinates}</a>;
}

export function PhotoCard({photo,onView,children}) {
  return <article className="panel photo-card">
    <button className="photo-preview" type="button" onClick={() => onView(photo)}
      aria-label={`View ${photoType(photo).toLowerCase()} by ${photo.promoterName}`}>
      <PhotoImage photo={photo} thumbnail />
    </button>
    <div className="photo-card-body">
      <h2>{photo.promoterName}</h2>
      <p>{photo.employeeCode} · {photo.locationName || 'Unassigned'}</p>
      <p>{photoType(photo)} · {photoTime(photo.capturedAt || photo.uploadedAt, photo.timezone)}</p>
      <PhotoLocation photo={photo} />
      {children}
    </div>
  </article>;
}

export function DeletePhotoAction({photo,onDeleted,disabled}) {
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const subject = photo.kind === 'ISSUE' ? 'issue report' : 'photo';

  async function remove() {
    if (busy || !window.confirm(`Delete the ${subject} from ${photo.promoterName}?`)) return;
    setBusy(true);
    setError('');
    try {
      const id = photo.id ?? photo.imageUrl.split('/').at(-1);
      await request('/admin/promoter-photos/'+encodeURIComponent(id),'DELETE');
      onDeleted(photo);
    } catch (failure) {
      setError(`Could not delete the ${subject}. ${failure.message}`);
      setBusy(false);
    }
  }

  return <div className="photo-delete-action">
    <button type="button" className="red" disabled={disabled || busy} onClick={() => void remove()}>
      <Trash2 aria-hidden="true" />{busy ? 'Deleting…' : `Delete ${subject}`}
    </button>
    {error && <p className="error" role="alert">{error}</p>}
  </div>;
}

export function PhotoDetails({photo, onClose, onDeleted}) {
  const dialog = useRef(null);
  useEffect(() => { dialog.current.showModal(); }, []);
  const at = value => photoTime(value, photo.timezone);
  return <dialog className="dialog photo-dialog" ref={dialog} onClose={onClose} aria-labelledby="photo-detail-title">
    <header><h2 id="photo-detail-title">{photo.promoterName}</h2></header>
    <div className="photo-detail-body">
      <div className="photo-detail-image"><PhotoImage photo={photo} /></div>
      <dl>
        <dt>Employee ID</dt><dd>{photo.employeeCode}</dd>
        <dt>Store name</dt><dd>{photo.locationName || 'Unassigned'}</dd>
        <dt>Photo</dt><dd>{photoType(photo)} · {photo.source === 'CAMERA' ? 'Camera' : 'Gallery'}</dd>
        {photo.capturedAt && <><dt>Camera time</dt><dd>{at(photo.capturedAt)}</dd></>}
        <dt>Uploaded</dt><dd>{at(photo.uploadedAt)} · {photo.timezone}</dd>
        {photo.locationAt && <>
          <dt>GPS time</dt><dd>{at(photo.locationAt)}</dd>
          <dt>GPS coordinates</dt><dd><PhotoLocation photo={photo} /></dd>
          <dt>GPS accuracy</dt><dd>{photo.accuracyMeters.toFixed(1)} m</dd>
        </>}
        {photo.note && <><dt>Note</dt><dd>{photo.note}</dd></>}
      </dl>
    </div>
    <form method="dialog"><footer>
      {onDeleted && <DeletePhotoAction photo={photo} onDeleted={onDeleted} />}
      <button className="plain" autoFocus>Close</button>
    </footer></form>
  </dialog>;
}

export default function PromoterPhotosPage({ navigation }) {
  const [kind, setKind] = useState('');
  const [revision, setRevision] = useState(0);
  const [photos, setPhotos] = useState([]);
  const [next, setNext] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);
  const pending = useRef(null);

  async function load(filter, before) {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setLoading(true);
    setError('');
    if (!before) { setPhotos([]); setNext(null); }
    const params = new URLSearchParams({...(filter && {kind:filter}), ...(before && {before})});
    try {
      const page = await request(`/admin/promoter-photos?${params}`, 'GET', undefined, true, {signal:controller.signal});
      if (controller.signal.aborted) return;
      setPhotos(current => before ? [...current, ...page.items] : page.items);
      setNext(page.nextBefore);
    } catch {
      if (!controller.signal.aborted) setError('Could not load promoter photos.');
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  useEffect(() => { void load(kind); return () => pending.current?.abort(); }, [kind, revision]);

  return <>
    <div className="pagehead"><h1>Employer</h1></div>
    {navigation}
    <div className="photo-toolbar">
      <label>Photo type <select value={kind} onChange={event => setKind(event.target.value)}>
        <option value="">All photos</option><option value="WORK">Work photos</option><option value="PROFILE">Profile photos</option>
        <option value="ISSUE">Issue reports</option><option value="PUNCH_IN">Attendance photos</option>
      </select></label>
      <button className="plain" type="button" disabled={loading} onClick={() => setRevision(value => value + 1)}><RefreshCw />Refresh</button>
    </div>
    <section className="photo-gallery" aria-label="Photo gallery" tabIndex={0}>
      {error && <p role="alert" className="error">{error}</p>}
      {!photos.length && <p className="photo-empty" role="status">{loading ? 'Loading photos…' : error ? '' : 'No photos uploaded yet.'}</p>}
      <div className="photo-grid">
        {photos.map(photo => <PhotoCard key={photo.id} photo={photo} onView={setSelected} />)}
      </div>
      {next && <button type="button" className="plain photo-more" disabled={loading} onClick={() => void load(kind,next)}>
        {loading ? 'Loading photos…' : 'Load more'}
      </button>}
    </section>
    {selected && <PhotoDetails photo={selected} onClose={() => setSelected(null)} onDeleted={photo => {
      setPhotos(current => current.filter(item => item.id !== photo.id));
      setSelected(null);
    }} />}
  </>;
}
