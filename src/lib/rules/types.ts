import type { DriftKind } from '../diff';
import type { Condition } from './conditions';

/** Severities from most to least urgent. Array order is the ranking used everywhere. */
export const SEVERITIES = ['critical', 'high', 'medium', 'low', 'info'] as const;
export type Severity = (typeof SEVERITIES)[number];

/** Negative when `a` is more severe than `b`. */
export function compareSeverity(a: Severity, b: Severity): number {
  return SEVERITIES.indexOf(a) - SEVERITIES.indexOf(b);
}

/** What the reviewer should do about a drift item. */
export const ACTION_IDS = ['revert-live', 'reconcile-code', 'investigate', 'acknowledge'] as const;
export type ActionId = (typeof ACTION_IDS)[number];

/** Drift kinds a rule can apply to; in-sync resources are never assessed. */
export type DriftedKind = Exclude<DriftKind, 'unchanged'>;

/**
 * A condition on the item's field changes (only meaningful for `changed` items).
 * Patterns are path patterns; a change "touches" a pattern when it sits at, inside or
 * above a matching field (see `patternTouches`).
 */
export interface ChangeCondition {
  /** At least one change touches one of these patterns. */
  anyIn?: readonly string[];
  /** There is at least one change, and every change touches one of these patterns. */
  allIn?: readonly string[];
}

/**
 * A documented review rule. A rule matches an item when the kind and type filters pass,
 * `when` holds and `changes` holds. `when` is evaluated against:
 * - the actual attributes for `added` items,
 * - the desired attributes for `removed` items,
 * - both for `changed` items: it must hold in actual but NOT in desired, i.e. the drift
 *   introduced the risky state. Pre-existing, reviewed configuration is never re-flagged.
 * Fallback rules apply only when no regular rule matched.
 */
export interface Rule {
  id: string;
  title: string;
  severity: Severity;
  kinds: readonly DriftedKind[];
  /** Resource types the rule applies to; omit for all types. */
  types?: readonly string[];
  when?: Condition;
  changes?: ChangeCondition;
  fallback?: boolean;
  /** Why the drift matters. */
  why: string;
  likelyCause: string;
  action: ActionId;
  /** Why this action is the right call. */
  rationale: string;
}
