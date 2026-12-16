import type { CSSProperties } from 'react';
import { SCORE_BAND_LABELS, SEVERITY_WEIGHTS, type DriftSummary } from '../lib/analysis';
import { DRIFT_KINDS } from '../lib/diff';
import { pluralize } from '../lib/format';
import { SEVERITIES } from '../lib/rules/types';
import { KIND_DESCRIPTIONS, KIND_LABELS, SEVERITY_LABELS } from '../lib/vocabulary';
import { KindIcon, SeverityIcon } from './Icons';

interface SummaryPanelProps {
  summary: DriftSummary;
  reviewedCount: number;
  onClearReviewed: () => void;
}

const SCORE_TICKS = [0, 25, 50, 75, 100];

const share = (part: number, whole: number) => (whole === 0 ? 0 : (part / whole) * 100);

export function SummaryPanel({ summary, reviewedCount, onClearReviewed }: SummaryPanelProps) {
  const weights = SEVERITIES.filter((severity) => SEVERITY_WEIGHTS[severity] > 0)
    .map((severity) => `${SEVERITY_LABELS[severity].toLowerCase()} ${SEVERITY_WEIGHTS[severity]}`)
    .join(' · ');

  return (
    <section className="summary" aria-labelledby="summary-heading">
      <h2 id="summary-heading" className="visually-hidden">
        Drift summary
      </h2>

      <div className="card score-card" data-band={summary.band}>
        <h3 className="card__title">Drift score</h3>
        <p className="score">
          <span className="score__value">{summary.score}</span>
          <span className="score__max">/ 100</span>
        </p>
        <p className="score__band">{SCORE_BAND_LABELS[summary.band]}</p>
        <div
          className="score-meter"
          aria-hidden="true"
          style={{ '--score': `${summary.score}%` } as CSSProperties}
        >
          <div className="score-meter__track">
            <div className="score-meter__fill" />
          </div>
          <div className="score-meter__ticks">
            {SCORE_TICKS.map((tick) => (
              <span key={tick}>{tick}</span>
            ))}
          </div>
        </div>
        <p className="card__note">
          Severity-weighted ({weights}), capped at 100.{' '}
          {pluralize(summary.drifted, 'drifted resource')} of {summary.total}.
        </p>
      </div>

      <div className="card kinds-card">
        <h3 className="card__title">By drift kind</h3>
        <ul className="kind-tiles">
          {DRIFT_KINDS.map((kind) => (
            <li key={kind} className="kind-tile" data-kind={kind}>
              <KindIcon kind={kind} className="kind-tile__icon" />
              <span className="kind-tile__count">{summary.byKind[kind]}</span>{' '}
              <span className="kind-tile__label">{KIND_LABELS[kind]}</span>{' '}
              <span className="kind-tile__hint">{KIND_DESCRIPTIONS[kind]}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="card severity-card">
        <h3 className="card__title">By severity</h3>
        <ul className="severity-bars">
          {SEVERITIES.map((severity) => (
            <li key={severity} className="severity-bars__row" data-severity={severity}>
              <span className="severity-bars__label">
                <SeverityIcon severity={severity} className="severity-bars__icon" />
                {SEVERITY_LABELS[severity]}
              </span>
              <span className="severity-bars__track" aria-hidden="true">
                <span
                  className="severity-bars__fill"
                  style={{ inlineSize: `${share(summary.bySeverity[severity], summary.drifted)}%` }}
                />
              </span>
              <span className="severity-bars__count">{summary.bySeverity[severity]}</span>
            </li>
          ))}
        </ul>

        <div className="review-progress">
          <p className="review-progress__text">
            Reviewed{' '}
            <strong>
              {reviewedCount} of {summary.drifted}
            </strong>
          </p>
          <div className="review-progress__track" aria-hidden="true">
            <div
              className="review-progress__fill"
              style={{ inlineSize: `${share(reviewedCount, summary.drifted)}%` }}
            />
          </div>
          {reviewedCount > 0 && (
            <button type="button" className="button button--text" onClick={onClearReviewed}>
              Clear review marks
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
