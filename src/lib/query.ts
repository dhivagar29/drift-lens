import type { AnalyzedItem } from './analysis';
import { DRIFT_KINDS, type DriftKind } from './diff';
import { compareStrings } from './json';
import { SEVERITIES, type Severity } from './rules/types';
import { resourceTypeLabel } from './vocabulary';

export interface Filters {
  kinds: readonly DriftKind[];
  /** Applies to drifted items only; in-sync items are governed by `kinds` alone. */
  severities: readonly Severity[];
  /** A resource type, or `null` for all types. */
  type: string | null;
  /** Free text; every whitespace-separated term must match. */
  query: string;
  hideReviewed: boolean;
}

export const SORT_KEYS = ['severity', 'kind', 'address', 'type'] as const;
export type SortKey = (typeof SORT_KEYS)[number];

export const SORT_LABELS: Record<SortKey, string> = {
  severity: 'Severity',
  kind: 'Drift kind',
  address: 'Resource name',
  type: 'Resource type',
};

export interface SortOrder {
  key: SortKey;
  /** Flips the primary ordering; ties still break by address, A to Z. */
  reversed: boolean;
}

export function matchesQuery(item: Pick<AnalyzedItem, 'searchText'>, query: string): boolean {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  return terms.every((term) => item.searchText.includes(term));
}

export function filterItems(
  items: readonly AnalyzedItem[],
  filters: Filters,
  isReviewed: (address: string) => boolean,
): AnalyzedItem[] {
  return items.filter(
    (item) =>
      filters.kinds.includes(item.kind) &&
      (item.review === null || filters.severities.includes(item.review.severity)) &&
      (filters.type === null || item.type === filters.type) &&
      !(filters.hideReviewed && isReviewed(item.address)) &&
      matchesQuery(item, filters.query),
  );
}

/** Severity rank, most severe first; in-sync items rank last. */
const severityRank = (item: AnalyzedItem) =>
  item.review ? SEVERITIES.indexOf(item.review.severity) : SEVERITIES.length;
const kindRank = (item: AnalyzedItem) => DRIFT_KINDS.indexOf(item.kind);

const PRIMARY: Record<SortKey, (a: AnalyzedItem, b: AnalyzedItem) => number> = {
  severity: (a, b) => severityRank(a) - severityRank(b) || kindRank(a) - kindRank(b),
  kind: (a, b) => kindRank(a) - kindRank(b) || severityRank(a) - severityRank(b),
  address: (a, b) => compareStrings(a.address, b.address),
  type: (a, b) =>
    resourceTypeLabel(a.type).localeCompare(resourceTypeLabel(b.type), 'en') ||
    severityRank(a) - severityRank(b),
};

export function sortItems(items: readonly AnalyzedItem[], order: SortOrder): AnalyzedItem[] {
  const direction = order.reversed ? -1 : 1;
  const primary = PRIMARY[order.key];
  return [...items].sort(
    (a, b) => direction * primary(a, b) || compareStrings(a.address, b.address),
  );
}

export function queryItems(
  items: readonly AnalyzedItem[],
  filters: Filters,
  order: SortOrder,
  isReviewed: (address: string) => boolean,
): AnalyzedItem[] {
  return sortItems(filterItems(items, filters, isReviewed), order);
}
