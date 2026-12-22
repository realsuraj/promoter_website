import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { repository } from '../core/api.js';

const nameKey = name => String(name || '').trim().replace(/\s+/g, ' ').toLowerCase();
const sorted = rows => [...rows].sort((a, b) => a.name.localeCompare(b.name));

export default function useMasterList(resource, enabled) {
  const repo = useMemo(() => repository(resource), [resource]);
  const [options, setOptions] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const mounted = useRef(false);
  const revision = useRef(0);

  useEffect(() => {
    mounted.current = true;
    if (!enabled) {
      setOptions([]);
      setError('');
      setLoading(false);
      return () => { mounted.current = false; };
    }
    async function refresh() {
      const request = ++revision.current;
      setLoading(true);
      try {
        const rows = await repo.list();
        if (mounted.current && request === revision.current) {
          setOptions(sorted(rows));
          setError('');
        }
      } catch (failure) {
        if (mounted.current && request === revision.current) setError(failure.message);
      } finally {
        if (mounted.current && request === revision.current) setLoading(false);
      }
    }
    void refresh();
    window.addEventListener('kiosk-records-changed', refresh);
    return () => {
      mounted.current = false;
      revision.current++;
      window.removeEventListener('kiosk-records-changed', refresh);
    };
  }, [repo, enabled]);

  const create = useCallback(async (name, city) => {
    let saved = options.find(option => nameKey(option.name) === nameKey(name));
    if (!saved) {
      try {
        saved = await repo.save(resource === 'locations' ? { name, city } : { name });
      } catch (failure) {
        // Another admin may have added the same name since the dropdown loaded.
        const latest = await repo.list().catch(() => []);
        saved = latest.find(option => nameKey(option.name) === nameKey(name));
        if (!saved) throw failure;
      }
    }
    if (mounted.current) {
      setOptions(current => sorted([...current.filter(option => option.id !== saved.id), saved]));
      setError('');
    }
    return saved;
  }, [repo, options, resource]);

  const upsert = useCallback(record => {
    setOptions(current => sorted([...current.filter(option => option.id !== record.id), record]));
  }, []);
  return { options, error, loading, create, upsert };
}
