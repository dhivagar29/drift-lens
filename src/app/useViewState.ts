import { useEffect, useReducer } from 'react';
import { parseViewHash, serializeViewHash } from '../lib/viewState';
import { viewReducer } from './viewReducer';

/** Hash writes are coalesced so fast typing never trips browser history rate limits. */
export const HASH_WRITE_DELAY_MS = 120;

/**
 * View state that lives in the URL hash: read on load, written back (without adding
 * history entries) as it changes, and re-read when the hash is edited by hand.
 */
export function useViewState(scenarioIds: readonly string[]) {
  const defaultScenarioId = scenarioIds[0] ?? '';
  const [state, dispatch] = useReducer(viewReducer, scenarioIds, (ids) =>
    parseViewHash(window.location.hash, ids),
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const hash = serializeViewHash(state, defaultScenarioId);
      if (window.location.hash.replace(/^#/, '') === hash) return;
      const url = hash ? `#${hash}` : `${window.location.pathname}${window.location.search}`;
      window.history.replaceState(window.history.state, '', url);
    }, HASH_WRITE_DELAY_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [state, defaultScenarioId]);

  useEffect(() => {
    const onHashChange = () => {
      dispatch({ type: 'replace', state: parseViewHash(window.location.hash, scenarioIds) });
    };
    window.addEventListener('hashchange', onHashChange);
    return () => {
      window.removeEventListener('hashchange', onHashChange);
    };
  }, [scenarioIds]);

  return [state, dispatch] as const;
}
