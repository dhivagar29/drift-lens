import { DRIFT_KINDS, type DriftKind } from '../lib/diff';
import type { SortKey } from '../lib/query';
import { SEVERITIES, type Severity } from '../lib/rules/types';
import { DEFAULT_FILTERS, defaultViewState, type ViewState } from '../lib/viewState';

export type ViewAction =
  | { type: 'scenario'; scenarioId: string }
  | { type: 'select'; address: string | null }
  | { type: 'toggleKind'; kind: DriftKind }
  | { type: 'showKind'; kind: DriftKind }
  | { type: 'toggleSeverity'; severity: Severity }
  | { type: 'resourceType'; resourceType: string | null }
  | { type: 'query'; query: string }
  | { type: 'hideReviewed'; value: boolean }
  | { type: 'showVolatile'; value: boolean }
  | { type: 'sort'; key: SortKey }
  | { type: 'toggleReversed' }
  | { type: 'resetFilters' }
  | { type: 'replace'; state: ViewState };

/** Adds or removes a value, keeping the canonical order of `all`. */
function toggle<T>(list: readonly T[], value: T, all: readonly T[]): T[] {
  const next = new Set(list);
  if (next.has(value)) next.delete(value);
  else next.add(value);
  return all.filter((candidate) => next.has(candidate));
}

export function viewReducer(state: ViewState, action: ViewAction): ViewState {
  switch (action.type) {
    case 'scenario':
      // A new scenario starts with fresh filters and selection; display preferences persist.
      return {
        ...defaultViewState(action.scenarioId),
        showVolatile: state.showVolatile,
        sort: state.sort,
        reversed: state.reversed,
      };
    case 'select':
      return { ...state, selected: action.address };
    case 'toggleKind':
      return { ...state, kinds: toggle(state.kinds, action.kind, DRIFT_KINDS) };
    case 'showKind':
      return state.kinds.includes(action.kind)
        ? state
        : { ...state, kinds: toggle(state.kinds, action.kind, DRIFT_KINDS) };
    case 'toggleSeverity':
      return { ...state, severities: toggle(state.severities, action.severity, SEVERITIES) };
    case 'resourceType':
      return { ...state, type: action.resourceType };
    case 'query':
      return { ...state, query: action.query };
    case 'hideReviewed':
      return { ...state, hideReviewed: action.value };
    case 'showVolatile':
      return { ...state, showVolatile: action.value };
    case 'sort':
      return { ...state, sort: action.key };
    case 'toggleReversed':
      return { ...state, reversed: !state.reversed };
    case 'resetFilters':
      return { ...state, ...DEFAULT_FILTERS };
    case 'replace':
      return action.state;
  }
}
