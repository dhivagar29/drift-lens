import { diffResources, type DriftItem, type DriftKind } from './diff';
import { formatPath } from './path';
import { assessItem, type Review } from './rules/assess';
import type { Severity } from './rules/types';
import type { Scenario } from './snapshot';
import { KIND_LABELS, SEVERITY_LABELS, resourceTypeLabel } from './vocabulary';
import { VOLATILE_FIELDS } from './volatile';

/** A drift item with its review context and a pre-built search haystack. */
export type AnalyzedItem = DriftItem & {
  review: Review | null;
  searchText: string;
};

/** Points per item, by severity. Documented in the README; info never moves the score. */
export const SEVERITY_WEIGHTS: Record<Severity, number> = {
  critical: 25,
  high: 10,
  medium: 4,
  low: 1,
  info: 0,
};

export type ScoreBand = 'in-sync' | 'low' | 'elevated' | 'high' | 'severe';

export const SCORE_BAND_LABELS: Record<ScoreBand, string> = {
  'in-sync': 'In sync',
  low: 'Low',
  elevated: 'Elevated',
  high: 'High',
  severe: 'Severe',
};

export interface DriftSummary {
  total: number;
  drifted: number;
  byKind: Record<DriftKind, number>;
  bySeverity: Record<Severity, number>;
  /** 0-100: the sum of severity weights, capped at 100. */
  score: number;
  band: ScoreBand;
}

export interface Analysis {
  items: readonly AnalyzedItem[];
  summary: DriftSummary;
  /** Resource types present in either snapshot, sorted by label. */
  types: readonly string[];
}

export function scoreBand(score: number, drifted: number): ScoreBand {
  if (drifted === 0) return 'in-sync';
  if (score >= 75) return 'severe';
  if (score >= 50) return 'high';
  if (score >= 25) return 'elevated';
  return 'low';
}

export function summarize(items: readonly Pick<AnalyzedItem, 'kind' | 'review'>[]): DriftSummary {
  const byKind: Record<DriftKind, number> = { added: 0, removed: 0, changed: 0, unchanged: 0 };
  const bySeverity: Record<Severity, number> = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  let weight = 0;
  for (const item of items) {
    byKind[item.kind] += 1;
    if (item.review) {
      bySeverity[item.review.severity] += 1;
      weight += SEVERITY_WEIGHTS[item.review.severity];
    }
  }
  const drifted = items.length - byKind.unchanged;
  const score = Math.min(100, weight);
  return {
    total: items.length,
    drifted,
    byKind,
    bySeverity,
    score,
    band: scoreBand(score, drifted),
  };
}

function searchText(item: DriftItem, review: Review | null): string {
  return [
    item.address,
    resourceTypeLabel(item.type),
    KIND_LABELS[item.kind],
    review ? SEVERITY_LABELS[review.severity] : '',
    ...(review?.findings.map((rule) => rule.title) ?? []),
    ...item.changes.map((change) => formatPath(change.path)),
  ]
    .join('\n')
    .toLowerCase();
}

export interface AnalysisOptions {
  /** Skip the volatile metadata fields listed in `VOLATILE_FIELDS`. */
  ignoreVolatile: boolean;
}

/** Runs the whole pipeline for a scenario: diff, assess, summarise. */
export function analyzeScenario(scenario: Scenario, options: AnalysisOptions): Analysis {
  const drift = diffResources(scenario.desired.resources, scenario.actual.resources, {
    ignore: options.ignoreVolatile ? VOLATILE_FIELDS : [],
  });
  const items = drift.map((item): AnalyzedItem => {
    const review = assessItem(item);
    return { ...item, review, searchText: searchText(item, review) };
  });
  const types = [...new Set(items.map((item) => item.type))].sort((a, b) =>
    resourceTypeLabel(a).localeCompare(resourceTypeLabel(b), 'en'),
  );
  return { items, summary: summarize(items), types };
}
