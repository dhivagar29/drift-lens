/**
 * localStorage access that never throws: storage can be disabled, full or sandboxed,
 * and the app must keep working (preferences just will not persist).
 */
export const STORAGE_KEYS = {
  theme: 'drift-lens:theme',
  reviewed: 'drift-lens:reviewed',
  shortcuts: 'drift-lens:shortcuts',
} as const;

export function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStorage(key: string, value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // Persisting is best effort; in-memory state still works.
  }
}
