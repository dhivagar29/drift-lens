import { useCallback, useEffect, useState } from 'react';
import { readStorage, STORAGE_KEYS, writeStorage } from './storage';
import { useMediaQuery } from './useMediaQuery';

export type Theme = 'light' | 'dark';

const isTheme = (value: string | null): value is Theme => value === 'light' || value === 'dark';

/**
 * The colour theme follows the OS until the user picks one; an explicit choice is stored
 * and applied as `data-theme` on the root element (see tokens.css).
 */
export function useTheme() {
  const prefersDark = useMediaQuery('(prefers-color-scheme: dark)');
  const [preference, setPreference] = useState<Theme | null>(() => {
    const stored = readStorage(STORAGE_KEYS.theme);
    return isTheme(stored) ? stored : null;
  });
  const theme: Theme = preference ?? (prefersDark ? 'dark' : 'light');

  useEffect(() => {
    const root = document.documentElement;
    if (preference) root.dataset.theme = preference;
    else root.removeAttribute('data-theme');
    writeStorage(STORAGE_KEYS.theme, preference);
  }, [preference]);

  const toggleTheme = useCallback(() => {
    setPreference(theme === 'dark' ? 'light' : 'dark');
  }, [theme]);

  return { theme, toggleTheme };
}

/** A boolean preference persisted in localStorage. */
export function useStoredFlag(key: string, initial: boolean) {
  const [value, setValue] = useState(() => {
    const stored = readStorage(key);
    return stored === null ? initial : stored === 'true';
  });
  useEffect(() => {
    writeStorage(key, String(value));
  }, [key, value]);
  return [value, setValue] as const;
}

export function reviewKey(scenarioId: string, address: string): string {
  return `${scenarioId}/${address}`;
}

function readReviewed(): Set<string> {
  const raw = readStorage(STORAGE_KEYS.reviewed);
  if (raw === null) return new Set();
  try {
    const parsed: unknown = JSON.parse(raw);
    return new Set(
      Array.isArray(parsed) ? parsed.filter((key): key is string => typeof key === 'string') : [],
    );
  } catch {
    return new Set();
  }
}

/** "Mark reviewed" state, keyed by scenario and address, persisted in localStorage. */
export function useReviewed() {
  const [reviewed, setReviewed] = useState<ReadonlySet<string>>(readReviewed);

  useEffect(() => {
    writeStorage(
      STORAGE_KEYS.reviewed,
      reviewed.size > 0 ? JSON.stringify([...reviewed].sort()) : null,
    );
  }, [reviewed]);

  const toggleReviewed = useCallback((key: string) => {
    setReviewed((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const clearReviewed = useCallback((keys: readonly string[]) => {
    setReviewed((current) => {
      const next = new Set(current);
      for (const key of keys) next.delete(key);
      return next;
    });
  }, []);

  return { reviewed, toggleReviewed, clearReviewed };
}
