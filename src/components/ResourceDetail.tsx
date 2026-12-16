import type { Ref } from 'react';
import type { AnalyzedItem } from '../lib/analysis';
import type { FieldChange } from '../lib/diff';
import { formatTimestamp, formatValue, pluralize } from '../lib/format';
import { compareStrings, type JsonObject, type JsonValue } from '../lib/json';
import { formatPath } from '../lib/path';
import type { Review } from '../lib/rules/assess';
import type { Rule } from '../lib/rules/types';
import type { Scenario } from '../lib/snapshot';
import { ACTION_LABELS, CHANGE_OP_LABELS, resourceTypeLabel } from '../lib/vocabulary';
import { ActionBadge, KindBadge, SeverityBadge } from './Badges';
import { ActionIcon, CheckCircleIcon, CircleIcon, KindIcon, LinkIcon, SeverityIcon } from './Icons';

interface ResourceDetailProps {
  item: AnalyzedItem;
  scenario: Scenario;
  reviewed: boolean;
  onToggleReviewed: () => void;
  onCopyLink: () => void;
  headingId: string;
  headingRef?: Ref<HTMLHeadingElement>;
}

function Value({ value }: { value: JsonValue | undefined }) {
  if (value === undefined) return <span className="value value--absent">not set</span>;
  const { text, block } = formatValue(value);
  return block ? (
    <pre className="value value--block">{text}</pre>
  ) : (
    <code className="value">{text}</code>
  );
}

function FindingFacts({ rule }: { rule: Rule }) {
  return (
    <dl className="facts">
      <div className="facts__row">
        <dt>Why it matters</dt>
        <dd>{rule.why}</dd>
      </div>
      <div className="facts__row">
        <dt>Likely cause</dt>
        <dd>{rule.likelyCause}</dd>
      </div>
    </dl>
  );
}

function Assessment({ review }: { review: Review }) {
  const [primary, ...others] = review.findings;
  if (!primary) return null;
  return (
    <div className="detail__section">
      <h3 className="section-title">Assessment</h3>
      <div className="finding" data-severity={primary.severity}>
        <p className="finding__title">
          <SeverityIcon severity={primary.severity} className="finding__icon" />
          {primary.title}
        </p>
        <FindingFacts rule={primary} />
      </div>

      <div className="action-callout" data-action={primary.action}>
        <p className="action-callout__eyebrow">Suggested action</p>
        <p className="action-callout__title">
          <ActionIcon action={primary.action} className="action-callout__icon" />
          {ACTION_LABELS[primary.action]}
        </p>
        <p className="action-callout__rationale">{primary.rationale}</p>
      </div>

      {others.length > 0 && (
        <div className="also-flagged">
          <h4 className="also-flagged__title">Also flagged</h4>
          <ul className="also-flagged__list">
            {others.map((rule) => (
              <li key={rule.id}>
                <details className="disclosure">
                  <summary className="disclosure__summary">
                    <SeverityBadge severity={rule.severity} />
                    <span>{rule.title}</span>
                  </summary>
                  <div className="disclosure__body">
                    <FindingFacts rule={rule} />
                    <p className="disclosure__action">
                      <ActionBadge action={rule.action} /> {rule.rationale}
                    </p>
                  </div>
                </details>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function FieldChanges({
  changes,
  review,
}: {
  changes: readonly FieldChange[];
  review: Review | null;
}) {
  return (
    <div className="detail__section">
      <h3 className="section-title">
        Field changes <span className="section-title__count">{changes.length}</span>
      </h3>
      <ol className="changes">
        {changes.map((change, index) => {
          const flag = review?.related[index]?.[0];
          const path = formatPath(change.path);
          return (
            <li key={path} className="change" data-op={change.op}>
              <p className="change__head">
                <KindIcon kind={change.op} className="change__op" />
                <span className="visually-hidden">{CHANGE_OP_LABELS[change.op]}: </span>
                <code className="change__path">{path}</code>
              </p>
              {flag && (
                <p className="change__flag" data-severity={flag.severity}>
                  <SeverityIcon severity={flag.severity} className="change__flag-icon" />
                  <span>
                    Related to <strong>{flag.title}</strong>
                  </span>
                </p>
              )}
              <dl className="change__values">
                <div className="change__side change__side--desired">
                  <dt>Desired</dt>
                  <dd>
                    <Value value={change.before} />
                  </dd>
                </div>
                <div className="change__side change__side--actual">
                  <dt>Actual</dt>
                  <dd>
                    <Value value={change.after} />
                  </dd>
                </div>
              </dl>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function AttributeList({
  title,
  note,
  attributes,
}: {
  title: string;
  note: string;
  attributes: JsonObject;
}) {
  const keys = Object.keys(attributes).sort(compareStrings);
  return (
    <div className="detail__section">
      <h3 className="section-title">
        {title} <span className="section-title__count">{keys.length}</span>
      </h3>
      <p className="detail__note">{note}</p>
      <dl className="attributes">
        {keys.map((key) => (
          <div key={key} className="attributes__row">
            <dt className="attributes__key">{key}</dt>
            <dd>
              <Value value={attributes[key]} />
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function Evidence({ item }: { item: AnalyzedItem }) {
  switch (item.kind) {
    case 'changed':
      return <FieldChanges changes={item.changes} review={item.review} />;
    case 'added':
      return (
        <AttributeList
          title="Live attributes"
          note="Found by the live scan but not declared in code."
          attributes={item.actual.attributes}
        />
      );
    case 'removed':
      return (
        <AttributeList
          title="Desired attributes"
          note="Declared in code but missing from the live scan."
          attributes={item.desired.attributes}
        />
      );
    case 'unchanged':
      return (
        <AttributeList
          title="Attributes"
          note="Live state matches the desired state."
          attributes={item.actual.attributes}
        />
      );
  }
}

export function ResourceDetail({
  item,
  scenario,
  reviewed,
  onToggleReviewed,
  onCopyLink,
  headingId,
  headingRef,
}: ResourceDetailProps) {
  return (
    <div className="detail" data-severity={item.review?.severity ?? 'none'}>
      <div className="detail__header">
        <p className="eyebrow">{resourceTypeLabel(item.type)}</p>
        <h2 id={headingId} ref={headingRef} tabIndex={-1} className="detail__title">
          {item.id}
        </h2>
        <p className="detail__address">{item.address}</p>
        <p className="detail__badges">
          {item.review && <SeverityBadge severity={item.review.severity} />}{' '}
          <KindBadge kind={item.kind} />{' '}
          {item.kind === 'changed' && (
            <span className="detail__count">{pluralize(item.changes.length, 'field change')}</span>
          )}
        </p>
        <div className="detail__actions">
          {item.review && (
            <button
              type="button"
              className="button button--secondary review-toggle"
              aria-pressed={reviewed}
              onClick={onToggleReviewed}
            >
              {reviewed ? <CheckCircleIcon /> : <CircleIcon />}
              Mark reviewed
              <kbd className="button__key" aria-hidden="true">
                R
              </kbd>
            </button>
          )}
          <button type="button" className="button button--ghost" onClick={onCopyLink}>
            <LinkIcon />
            Copy link
          </button>
        </div>
      </div>

      {item.review ? (
        <Assessment review={item.review} />
      ) : (
        <div className="detail__section">
          <h3 className="section-title">Assessment</h3>
          <p className="detail__note">In sync. Nothing to review for this resource.</p>
        </div>
      )}

      <Evidence item={item} />

      <dl className="provenance">
        <div className="provenance__row">
          <dt>Desired</dt>
          <dd>
            {scenario.desired.label}, {formatTimestamp(scenario.desired.capturedAt)}
          </dd>
        </div>
        <div className="provenance__row">
          <dt>Actual</dt>
          <dd>
            {scenario.actual.label}, {formatTimestamp(scenario.actual.capturedAt)}
          </dd>
        </div>
      </dl>
    </div>
  );
}
