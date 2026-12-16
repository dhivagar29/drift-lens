import { formatTimestamp } from '../lib/format';
import type { Scenario, Snapshot } from '../lib/snapshot';
import { InfoIcon } from './Icons';

interface ScenarioBriefProps {
  scenario: Scenario;
  position: number;
  count: number;
}

function Source({
  term,
  snapshot,
  variant,
}: {
  term: string;
  snapshot: Snapshot;
  variant: string;
}) {
  return (
    <div className={`source source--${variant}`}>
      <dt className="source__term">{term}</dt>
      <dd className="source__detail">
        <span className="source__label">{snapshot.label}</span>
        <time className="source__time" dateTime={snapshot.capturedAt}>
          {formatTimestamp(snapshot.capturedAt)}
        </time>
      </dd>
    </div>
  );
}

export function ScenarioBrief({ scenario, position, count }: ScenarioBriefProps) {
  return (
    <section className="brief" aria-labelledby="scenario-title">
      <p className="eyebrow">
        Scenario {position} of {count}
      </p>
      <h1 id="scenario-title" className="brief__title">
        {scenario.title}
      </h1>
      <p className="brief__summary">{scenario.summary}</p>

      <dl className="brief__sources">
        <Source term="Desired" snapshot={scenario.desired} variant="desired" />
        <Source term="Actual" snapshot={scenario.actual} variant="actual" />
        <div className="source source--account">
          <dt className="source__term">Account</dt>
          <dd className="source__detail">
            <span className="source__label mono">{scenario.actual.account}</span>
            <span className="source__time">{scenario.actual.region}</span>
          </dd>
        </div>
      </dl>

      <details className="tour">
        <summary className="tour__summary">What to look for</summary>
        <ol className="tour__steps">
          {scenario.tour.map((hint) => (
            <li key={hint}>{hint}</li>
          ))}
        </ol>
      </details>

      <p className="synthetic-note">
        <InfoIcon />
        <span>
          <strong>Synthetic data.</strong> Every account, resource, IP address and domain in this
          lab is invented.
        </span>
      </p>
    </section>
  );
}
