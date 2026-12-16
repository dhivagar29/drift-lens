import { DRIFT_KINDS, type DriftKind } from './diff';
import { SORT_KEYS, type Filters, type SortKey } from './query';
import { SEVERITIES, type Severity } from './rules/types';

/** Everything needed to reproduce a view; serialised into the URL hash for sharing. */
export interface ViewState extends Filters {
  scenarioId: string;
  /** Address of the selected resource. */
  selected: string | null;
  /** Show volatile metadata fields instead of ignoring them. */
  showVolatile: boolean;
  sort: SortKey;
  reversed: boolean;
}

export const DEFAULT_FILTERS: Filters = {
  kinds: ['added', 'removed', 'changed'],
  severities: SEVERITIES,
  type: null,
  query: '',
  hideReviewed: false,
};

export function defaultViewState(scenarioId: string): ViewState {
  return {
    ...DEFAULT_FILTERS,
    scenarioId,
    selected: null,
    showVolatile: false,
    sort: 'severity',
    reversed: false,
  };
}

const sameList = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((value) => b.includes(value));

/** How many filter controls (kind, severity, type, hide reviewed) differ from the defaults. */
export function countActiveFilters(state: Filters): number {
  return [
    !sameList(state.kinds, DEFAULT_FILTERS.kinds),
    !sameList(state.severities, DEFAULT_FILTERS.severities),
    state.type !== DEFAULT_FILTERS.type,
    state.hideReviewed !== DEFAULT_FILTERS.hideReviewed,
  ].filter(Boolean).length;
}

export function filtersAreDefault(state: Filters): boolean {
  return countActiveFilters(state) === 0 && state.query === DEFAULT_FILTERS.query;
}

/**
 * Keeps known values only, in canonical order, so equal states serialise identically.
 * An empty value means "none selected"; a value with nothing recognisable falls back.
 */
function parseList<T extends string>(
  raw: string | null,
  allowed: readonly T[],
  fallback: readonly T[],
): T[] {
  if (raw === null) return [...fallback];
  if (raw === '') return [];
  const requested = new Set(raw.split(',').map((value) => value.trim()));
  const known = allowed.filter((value) => requested.has(value));
  return known.length > 0 ? known : [...fallback];
}

const isSortKey = (value: string | null): value is SortKey =>
  SORT_KEYS.some((key) => key === value);

const nonEmpty = (value: string | null): string | null =>
  value === null || value === '' ? null : value;

/**
 * Reads a view from a URL hash such as `#scenario=clean-baseline&kinds=added,changed`.
 * Unknown or malformed values fall back to defaults instead of failing.
 */
export function parseViewHash(hash: string, scenarioIds: readonly string[]): ViewState {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const requestedScenario = params.get('scenario');
  const scenarioId =
    requestedScenario !== null && scenarioIds.includes(requestedScenario)
      ? requestedScenario
      : (scenarioIds[0] ?? '');
  const defaults = defaultViewState(scenarioId);
  const sort = params.get('sort');

  return {
    scenarioId,
    selected: nonEmpty(params.get('item')),
    kinds: parseList<DriftKind>(params.get('kinds'), DRIFT_KINDS, defaults.kinds),
    severities: parseList<Severity>(params.get('severity'), SEVERITIES, defaults.severities),
    type: nonEmpty(params.get('type')),
    query: params.get('q') ?? '',
    hideReviewed: params.get('reviewed') === 'hide',
    showVolatile: params.get('volatile') === 'show',
    sort: isSortKey(sort) ? sort : defaults.sort,
    reversed: params.get('order') === 'reversed',
  };
}

/** Writes only what differs from the defaults, so the default view has an empty hash. */
export function serializeViewHash(state: ViewState, defaultScenarioId: string): string {
  const defaults = defaultViewState(state.scenarioId);
  const params = new URLSearchParams();
  if (state.scenarioId !== defaultScenarioId) params.set('scenario', state.scenarioId);
  if (state.selected) params.set('item', state.selected);
  if (!sameList(state.kinds, defaults.kinds)) {
    params.set('kinds', DRIFT_KINDS.filter((kind) => state.kinds.includes(kind)).join(','));
  }
  if (!sameList(state.severities, defaults.severities)) {
    params.set('severity', SEVERITIES.filter((sev) => state.severities.includes(sev)).join(','));
  }
  if (state.type) params.set('type', state.type);
  if (state.query) params.set('q', state.query);
  if (state.hideReviewed) params.set('reviewed', 'hide');
  if (state.showVolatile) params.set('volatile', 'show');
  if (state.sort !== defaults.sort) params.set('sort', state.sort);
  if (state.reversed) params.set('order', 'reversed');
  return params.toString();
}
