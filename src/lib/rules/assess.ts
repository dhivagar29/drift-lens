import type { DriftItem, FieldChange } from '../diff';
import { compilePattern, patternTouches, type PathPattern } from '../path';
import { RULES } from './catalog';
import { conditionPaths, evaluate, type Condition } from './conditions';
import { compareSeverity, type ChangeCondition, type Rule, type Severity } from './types';

/** The review context attached to every drifted item. */
export interface Review {
  /** The most severe finding's severity. */
  severity: Severity;
  /** Matched rules, most severe first (catalog order breaks ties). The first is primary. */
  findings: readonly Rule[];
  /** For each field change, in `item.changes` order, the findings that concern it. */
  related: readonly (readonly Rule[])[];
}

function stateHolds(condition: Condition, item: DriftItem): boolean {
  switch (item.kind) {
    case 'added':
      return evaluate(condition, item.actual.attributes);
    case 'removed':
      return evaluate(condition, item.desired.attributes);
    case 'changed':
      return (
        evaluate(condition, item.actual.attributes) && !evaluate(condition, item.desired.attributes)
      );
    case 'unchanged':
      return false;
  }
}

function touchesAny(patterns: readonly string[], change: FieldChange): boolean {
  return patterns.some((pattern) =>
    patternTouches(compilePattern(pattern), change.path, [change.before, change.after]),
  );
}

function changesHold(condition: ChangeCondition, changes: readonly FieldChange[]): boolean {
  const { anyIn, allIn } = condition;
  if (anyIn && !changes.some((change) => touchesAny(anyIn, change))) return false;
  if (allIn && (changes.length === 0 || !changes.every((change) => touchesAny(allIn, change)))) {
    return false;
  }
  return true;
}

/** Whether a rule's kind, type, state and change conditions all hold for the item. */
export function ruleMatches(rule: Rule, item: DriftItem): boolean {
  if (item.kind === 'unchanged' || !rule.kinds.includes(item.kind)) return false;
  if (rule.types && !rule.types.includes(item.type)) return false;
  if (rule.when && !stateHolds(rule.when, item)) return false;
  if (rule.changes && !changesHold(rule.changes, item.changes)) return false;
  return true;
}

/** The field patterns a rule inspects; changes touching them are "related" to the finding. */
export function ruleFields(rule: Rule): PathPattern[] {
  return [
    ...(rule.when ? conditionPaths(rule.when) : []),
    ...(rule.changes?.anyIn ?? []),
    ...(rule.changes?.allIn ?? []),
  ].map(compilePattern);
}

/**
 * Assesses one drift item against the rule catalog. Returns `null` for in-sync items.
 * Throws if no rule (not even a fallback) covers the item's kind: that is a catalog bug.
 */
export function assessItem(item: DriftItem, rules: readonly Rule[] = RULES): Review | null {
  if (item.kind === 'unchanged') return null;

  const matched = rules.filter((rule) => !rule.fallback && ruleMatches(rule, item));
  const candidates =
    matched.length > 0 ? matched : rules.filter((rule) => rule.fallback && ruleMatches(rule, item));
  const findings = candidates
    .map((rule, order) => ({ rule, order }))
    .sort((a, b) => compareSeverity(a.rule.severity, b.rule.severity) || a.order - b.order)
    .map(({ rule }) => rule);

  const primary = findings[0];
  if (!primary) {
    throw new Error(`No rule or fallback rule covers ${item.kind} item "${item.address}"`);
  }

  const fields = new Map(findings.map((rule) => [rule, ruleFields(rule)]));
  const related = item.changes.map((change) =>
    findings.filter((rule) =>
      (fields.get(rule) ?? []).some((pattern) =>
        patternTouches(pattern, change.path, [change.before, change.after]),
      ),
    ),
  );

  return { severity: primary.severity, findings, related };
}
