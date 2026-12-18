import React, { useEffect, useState } from 'react';
import { DatabaseBackup, Download, Upload } from 'lucide-react';
import { fullBackup } from '../core/api.js';

export default function BackupPage() {
  const [backup, setBackup] = useState(undefined);
  const [starting, setStarting] = useState(false);
  const [statusError, setStatusError] = useState('');
  const [createError, setCreateError] = useState('');
  const preparing = starting || backup?.state === 'RUNNING';

  useEffect(() => {
    if (starting) return;
    const controller = new AbortController();
    let timer;
    async function check() {
      try {
        const current = await fullBackup.status(controller.signal);
        if (controller.signal.aborted) return;
        setBackup(current);
        setStatusError('');
        if (current?.state === 'RUNNING') timer = setTimeout(check, 2000);
        if (current?.state === 'READY') {
          timer = setTimeout(check, Math.max(1000, Date.parse(current.expiresAt) - Date.now() + 1000));
        }
      } catch (failure) {
        if (controller.signal.aborted) return;
        setStatusError(failure.message);
        timer = setTimeout(check, 5000);
      }
    }
    check();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [starting]);

  async function createBackup() {
    setStarting(true);
    setCreateError('');
    try {
      setBackup(await fullBackup.start());
    } catch (failure) {
      setCreateError(failure.message);
    } finally {
      setStarting(false);
    }
  }

  return <>
    <div className="pagehead">
      <div>
        <h1>Backup</h1>
        <p>Download the kiosk database and promoter photos in one ZIP. Save an archive for recovery or restore its data using the separate restore action.</p>
      </div>
    </div>
    <section className="panel" aria-label="Full backup">
      <div className="toolbar">
        <button type="button" className="blue" disabled={preparing || backup === undefined} onClick={createBackup}>
          <DatabaseBackup aria-hidden="true" />{preparing ? 'Preparing backup…' : 'Create full backup'}
        </button>
        <a className="backup-download" href={fullBackup.updateUrl}>
          <Upload aria-hidden="true" size={16} /> Save or restore backup
        </a>
        {!starting && backup?.state === 'READY' && <a className="backup-download" href={fullBackup.downloadUrl(backup.id)} download={backup.filename}>
          <Download aria-hidden="true" size={16} /> Download backup ZIP
        </a>}
      </div>
      <div className="toolbar" aria-live="polite">
        {(createError || statusError) && <span className="error" role="alert">{createError || statusError}</span>}
        {!statusError && backup === undefined && <span>Checking for a backup…</span>}
        {preparing && <span>You can leave this page while the backup runs.</span>}
        {backup?.state === 'FAILED' && !starting && <span role="alert">Backup failed. Try creating it again.</span>}
        {backup?.state === 'READY' && !starting && <span>The download is available for one hour after creation.</span>}
      </div>
    </section>
  </>;
}
