import { describe, expect, it } from 'vitest';
import { parseScenario, ScenarioValidationError } from './snapshot';

const snapshot = (overrides: Record<string, unknown> = {}) => ({
  label: 'IaC desired state',
  capturedAt: '2026-11-13T09:00:00Z',
  account: '123456789012',
  region: 'us-east-1',
  resources: [{ type: 'aws_s3_bucket', id: 'example-bucket', attributes: { acl: 'private' } }],
  ...overrides,
});

const scenario = (overrides: Record<string, unknown> = {}) => ({
  id: 'test-scenario',
  title: 'Test scenario',
  summary: 'A scenario used in tests.',
  tour: ['Look at the bucket.'],
  desired: snapshot(),
  actual: snapshot(),
  ...overrides,
});

function issuesFor(input: unknown): readonly string[] {
  try {
    parseScenario(input, 'test.json');
  } catch (error) {
    if (error instanceof ScenarioValidationError) return error.issues;
    throw error;
  }
  return [];
}

describe('parseScenario', () => {
  it('accepts a valid scenario and returns typed data', () => {
    const parsed = parseScenario(scenario(), 'test.json');
    expect(parsed.id).toBe('test-scenario');
    expect(parsed.desired.resources).toEqual([
      { type: 'aws_s3_bucket', id: 'example-bucket', attributes: { acl: 'private' } },
    ]);
  });

  it('rejects non-objects', () => {
    expect(() => parseScenario(null)).toThrow(ScenarioValidationError);
    expect(() => parseScenario([])).toThrow(/expected an object/);
  });

  it('reports every problem at once, with locations', () => {
    const issues = issuesFor(
      scenario({
        id: 'Not A Slug',
        title: '',
        tour: [],
        desired: snapshot({ capturedAt: 'yesterday', account: '42', region: 'mars' }),
        actual: snapshot({ resources: 'none' }),
      }),
    );
    expect(issues).toEqual([
      'scenario.id: expected a kebab-case id, got "Not A Slug"',
      'scenario.title: expected a non-empty string',
      'scenario.tour: expected a non-empty array of strings',
      'desired.capturedAt: expected an ISO 8601 UTC timestamp, got "yesterday"',
      'desired.account: expected a 12-digit account id, got "42"',
      'desired.region: expected a region such as us-east-1, got "mars"',
      'actual.resources: expected an array',
    ]);
  });

  it('validates resources', () => {
    const issues = issuesFor(
      scenario({
        desired: snapshot({
          resources: [
            'bucket',
            { type: 'S3 Bucket', id: 'has space', attributes: {} },
            { type: 'aws_s3_bucket', id: 'x', attributes: [] },
            { type: 'aws_s3_bucket', id: 'dup', attributes: {} },
            { type: 'aws_s3_bucket', id: 'dup', attributes: {} },
          ],
        }),
      }),
    );
    expect(issues).toEqual([
      'desired.resources[0]: expected an object',
      'desired.resources[1].type: expected a snake_case resource type, got "S3 Bucket"',
      'desired.resources[1].id: expected an id without whitespace, got "has space"',
      'desired.resources[2].attributes: expected a JSON object',
      'desired.resources[4]: duplicate address "aws_s3_bucket.dup"',
    ]);
  });

  it('rejects impossible dates that look like ISO timestamps', () => {
    expect(
      issuesFor(scenario({ actual: snapshot({ capturedAt: '2026-13-45T99:00:00Z' }) })),
    ).toEqual(['actual.capturedAt: "2026-13-45T99:00:00Z" is not a real date']);
  });

  it('includes the source and issues in the error message', () => {
    expect(() => parseScenario(scenario({ title: 7 }), 'broken.json')).toThrow(
      'Invalid scenario broken.json:\n- scenario.title: expected a non-empty string',
    );
  });
});
