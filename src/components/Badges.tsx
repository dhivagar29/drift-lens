import type { DriftKind } from '../lib/diff';
import type { ActionId, Severity } from '../lib/rules/types';
import { ACTION_LABELS, KIND_LABELS, SEVERITY_LABELS } from '../lib/vocabulary';
import { ActionIcon, KindIcon, SeverityIcon } from './Icons';

/** Severity is always conveyed by shape, text and colour together. */
export function SeverityBadge({ severity }: { severity: Severity }) {
  return (
    <span className="badge badge--severity" data-severity={severity}>
      <SeverityIcon severity={severity} className="badge__icon" />
      {SEVERITY_LABELS[severity]}
    </span>
  );
}

export function KindBadge({ kind }: { kind: DriftKind }) {
  return (
    <span className="badge badge--kind" data-kind={kind}>
      <KindIcon kind={kind} className="badge__icon" />
      {KIND_LABELS[kind]}
    </span>
  );
}

export function ActionBadge({ action }: { action: ActionId }) {
  return (
    <span className="badge badge--action" data-action={action}>
      <ActionIcon action={action} className="badge__icon" />
      {ACTION_LABELS[action]}
    </span>
  );
}
