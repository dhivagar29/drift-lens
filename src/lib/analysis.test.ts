import { describe, expect, it } from 'vitest';
import { resource } from '../test/builders';
import { analyzeScenario, scoreBand, summarize, type AnalyzedItem } from './analysis';
import type { Severity } from './rules/types';
import type { Scenario, Snapshot } from './snapshot';

const snapshot = (resources: Snapshot['resources']): Snapshot => ({
  label: 'test',
  capturedAt: '2026-11-13T09:00:00Z',
  account: '123456789012',
  region: 'us-east-1',
  resources,
});

const scenario: Scenario = {
  id: 'analysis-test',
  title: 'Analysis test',
  summary: 'Fixture.',
  tour: ['Fixture.'],
  desired: snapshot([
    resource('aws_s3_bucket', 'example-reports', { acl: 'private', etag: 'a' }),
    resource('aws_lambda_function', 'fn', { timeout: 30, last_modified: 't1' }),
    resource('aws_vpc', 'demo-vpc', { cidr_block: '10.0.0.0/16' }),
  ]),
  actual: snapshot([
    resource('aws_s3_bucket', 'example-reports', { acl: 'public-read', etag: 'b' }),
    resource('aws_lambda_function', 'fn', { timeout: 30, last_modified: 't2' }),
    resource('aws_vpc', 'demo-vpc', { cidr_block: '10.0.0.0/16' }),
    resource('aws_iam_policy', 'hotfix', {
      statements: [{ sid: 'All', effect: 'Allow', actions: ['*'], resources: ['*'] }],
    }),
  ]),
};

const item = (
  kind: AnalyzedItem['kind'],
  severity?: Severity,
): Pick<AnalyzedItem, 'kind' | 'review'> => ({
  kind,
  review: severity ? { severity, findings: [], related: [] } : null,
});

describe('summarize', () => {
  it('counts items by kind and severity', () => {
    const summary = summarize([
      item('added', 'critical'),
      item('changed', 'low'),
      item('changed', 'info'),
      item('removed', 'high'),
      item('unchanged'),
    ]);
    expect(summary.total).toBe(5);
    expect(summary.drifted).toBe(4);
    expect(summary.byKind).toEqual({ added: 1, removed: 1, changed: 2, unchanged: 1 });
    expect(summary.bySeverity).toEqual({ critical: 1, high: 1, medium: 0, low: 1, info: 1 });
  });

  it('weights severities into a score capped at 100', () => {
    expect(summarize([item('changed', 'critical'), item('changed', 'high')]).score).toBe(35);
    expect(summarize([item('changed', 'medium'), item('changed', 'low')]).score).toBe(5);
    expect(summarize([item('changed', 'info')]).score).toBe(0);
    expect(summarize(Array.from({ length: 5 }, () => item('added', 'critical'))).score).toBe(100);
  });

  it('summarises an empty comparison as in sync', () => {
    expect(summarize([])).toMatchObject({ total: 0, drifted: 0, score: 0, band: 'in-sync' });
  });
});

describe('scoreBand', () => {
  it('maps scores to bands, reserving in-sync for zero drift', () => {
    expect(scoreBand(0, 0)).toBe('in-sync');
    expect(scoreBand(0, 3)).toBe('low');
    expect(scoreBand(24, 1)).toBe('low');
    expect(scoreBand(25, 1)).toBe('elevated');
    expect(scoreBand(50, 1)).toBe('high');
    expect(scoreBand(75, 1)).toBe('severe');
    expect(scoreBand(100, 1)).toBe('severe');
  });
});

describe('analyzeScenario', () => {
  it('diffs, assesses and summarises a scenario', () => {
    const analysis = analyzeScenario(scenario, { ignoreVolatile: true });
    expect(
      analysis.items.map((entry) => [entry.address, entry.kind, entry.review?.severity]),
    ).toEqual([
      ['aws_iam_policy.hotfix', 'added', 'critical'],
      ['aws_lambda_function.fn', 'unchanged', undefined],
      ['aws_s3_bucket.example-reports', 'changed', 'critical'],
      ['aws_vpc.demo-vpc', 'unchanged', undefined],
    ]);
    expect(analysis.summary.score).toBe(50);
  });

  it('includes volatile fields when asked to', () => {
    const analysis = analyzeScenario(scenario, { ignoreVolatile: false });
    const fn = analysis.items.find((entry) => entry.id === 'fn');
    expect(fn?.kind).toBe('changed');
    expect(fn?.review?.findings[0]?.id).toBe('volatile-metadata-only');
  });

  it('lists the resource types present, sorted by label', () => {
    expect(analyzeScenario(scenario, { ignoreVolatile: true }).types).toEqual([
      'aws_iam_policy',
      'aws_lambda_function',
      'aws_s3_bucket',
      'aws_vpc',
    ]);
  });

  it('builds a lower-case search text from names, labels, findings and fields', () => {
    const bucket = analyzeScenario(scenario, { ignoreVolatile: true }).items.find(
      (entry) => entry.id === 'example-reports',
    );
    expect(bucket?.searchText).toContain('aws_s3_bucket.example-reports');
    expect(bucket?.searchText).toContain('s3 bucket');
    expect(bucket?.searchText).toContain('changed');
    expect(bucket?.searchText).toContain('critical');
    expect(bucket?.searchText).toContain('bucket acl grants public access');
    expect(bucket?.searchText).toContain('acl');
  });
});
