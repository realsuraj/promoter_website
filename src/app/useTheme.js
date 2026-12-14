import { useEffect, useLayoutEffect, useState } from 'react';

const storageKey = 'kiosk-admin-theme';
const systemQuery = '(prefers-color-scheme: dark)';

function savedTheme() {
  try {
    const value = window.localStorage.getItem(storageKey);
    return value === 'light' || value === 'dark' ? value : null;
  } catch {
    return null;
  }
}

export default function useTheme() {
  const [preference, setPreference] = useState(savedTheme);
  const [systemDark, setSystemDark] = useState(() => window.matchMedia(systemQuery).matches);
  const theme = preference ?? (systemDark ? 'dark' : 'light');

  useEffect(() => {
    const media = window.matchMedia(systemQuery);
    const sync = () => setSystemDark(media.matches);
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark';
    setPreference(next);
    try {
      window.localStorage.setItem(storageKey, next);
    } catch {
      // The current page can still change themes when storage is unavailable.
    }
  }

  return { theme, toggleTheme };
}
