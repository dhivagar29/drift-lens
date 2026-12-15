import { describe, expect, it } from 'vitest';
import { resource } from '../test/builders';
import { analyzeScenario } from './analysis';
import { filterItems, matchesQuery, queryItems, sortItems, type Filters } from './query';
import type { Snapshot } from './snapshot';
import { DEFAULT_FILTERS } from './viewState';

const snapshot = (resources: Snapshot['resources']): Snapshot => ({
  label: 'test',
  capturedAt: '2026-11-13T09:00:00Z',
  account: '123456789012',
  region: 'us-east-1',
  resources,
});

const { items } = analyzeScenario(
  {
    id: 'query-test',
    title: 'Query test',
    summary: 'Fixture.',
    tour: ['Fixture.'],
    desired: snapshot([
      resource('aws_s3_bucket', 'alpha-bucket', {
        acl: 'private',
        server_side_encryption: { enabled: true },
      }),
      resource('aws_lb', 'beta-lb', { idle_timeout: 60 }),
      resource('aws_iam_role', 'gamma-role', { max_session_duration: 3600 }),
      resource('aws_vpc', 'delta-vpc', { cidr_block: '10.0.0.0/16' }),
      resource('aws_s3_bucket', 'epsilon-bucket', { acl: 'private', tags: { owner: 'a' } }),
    ]),
    actual: snapshot([
      resource('aws_s3_bucket', 'alpha-bucket', {
        acl: 'public-read',
        server_side_encryption: { enabled: true },
      }),
      resource('aws_lb', 'beta-lb', { idle_timeout: 300 }),
      resource('aws_vpc', 'delta-vpc', { cidr_block: '10.0.0.0/16' }),
      resource('aws_s3_bucket', 'epsilon-bucket', { acl: 'private', tags: { owner: 'b' } }),
      resource('aws_instance', 'zeta-box', { public_ip: '203.0.113.9' }),
    ]),
  },
  { ignoreVolatile: true },
);

const ALL: Filters = {
  ...DEFAULT_FILTERS,
  kinds: ['added', 'removed', 'changed', 'unchanged'],
};
const nothingReviewed = () => false;
const ids = (list: readonly { id: string }[]) => list.map((entry) => entry.id);

describe('filterItems', () => {
  it('hides in-sync resources by default', () => {
    expect(ids(filterItems(items, DEFAULT_FILTERS, nothingReviewed))).not.toContain('delta-vpc');
    expect(ids(filterItems(items, ALL, nothingReviewed))).toContain('delta-vpc');
  });

  it('filters by drift kind', () => {
    expect(
      ids(filterItems(items, { ...ALL, kinds: ['added', 'removed'] }, nothingReviewed)),
    ).toEqual(['gamma-role', 'zeta-box']);
  });

  it('filters drifted items by severity, leaving in-sync items to the kind filter', () => {
    const critical = filterItems(items, { ...ALL, severities: ['critical'] }, nothingReviewed);
    expect(ids(critical)).toEqual(['alpha-bucket', 'delta-vpc']);
    expect(filterItems(items, { ...DEFAULT_FILTERS, severities: [] }, nothingReviewed)).toEqual([]);
  });

  it('filters by resource type', () => {
    expect(ids(filterItems(items, { ...ALL, type: 'aws_s3_bucket' }, nothingReviewed))).toEqual([
      'alpha-bucket',
      'epsilon-bucket',
    ]);
  });

  it('hides reviewed items on request', () => {
    const reviewed = (address: string) => address === 'aws_lb.beta-lb';
    expect(ids(filterItems(items, { ...ALL, hideReviewed: true }, reviewed))).not.toContain(
      'beta-lb',
    );
    expect(ids(filterItems(items, ALL, reviewed))).toContain('beta-lb');
  });

  it('searches names, labels, findings and changed fields', () => {
    const search = (query: string) => ids(filterItems(items, { ...ALL, query }, nothingReviewed));
    expect(search('ALPHA')).toEqual(['alpha-bucket']);
    expect(search('public access')).toEqual(['alpha-bucket']);
    expect(search('idle_timeout')).toEqual(['beta-lb']);
    expect(search('ec2 instance')).toEqual(['zeta-box']);
    expect(search('bucket tags')).toEqual(['epsilon-bucket']);
    expect(search('nothing-matches-this')).toEqual([]);
    expect(search('   ')).toHaveLength(items.length);
  });
});

describe('matchesQuery', () => {
  it('requires every term to match', () => {
    const entry = { searchText: 'aws_s3_bucket.alpha-bucket\ns3 bucket\ncritical' };
    expect(matchesQuery(entry, 'alpha critical')).toBe(true);
    expect(matchesQuery(entry, 'alpha high')).toBe(false);
  });
});

describe('sortItems', () => {
  it('sorts by severity, most severe first, with in-sync items last', () => {
    expect(ids(sortItems(items, { key: 'severity', reversed: false }))).toEqual([
      'alpha-bucket',
      'zeta-box',
      'gamma-role',
      'beta-lb',
      'epsilon-bucket',
      'delta-vpc',
    ]);
  });

  it('reverses the primary order while ties still break alphabetically', () => {
    expect(ids(sortItems(items, { key: 'severity', reversed: true }))).toEqual([
      'delta-vpc',
      'epsilon-bucket',
      'beta-lb',
      'gamma-role',
      'zeta-box',
      'alpha-bucket',
    ]);
  });

  it('sorts by drift kind', () => {
    expect(ids(sortItems(items, { key: 'kind', reversed: false }))).toEqual([
      'zeta-box',
      'gamma-role',
      'alpha-bucket',
      'beta-lb',
      'epsilon-bucket',
      'delta-vpc',
    ]);
  });

  it('sorts by address and by type label', () => {
    expect(ids(sortItems(items, { key: 'address', reversed: false }))).toEqual([
      'gamma-role',
      'zeta-box',
      'beta-lb',
      'alpha-bucket',
      'epsilon-bucket',
      'delta-vpc',
    ]);
    expect(ids(sortItems(items, { key: 'type', reversed: false }))).toEqual([
      'zeta-box',
      'gamma-role',
      'beta-lb',
      'alpha-bucket',
      'epsilon-bucket',
      'delta-vpc',
    ]);
  });

  it('does not mutate its input', () => {
    const before = ids(items);
    sortItems(items, { key: 'address', reversed: true });
    expect(ids(items)).toEqual(before);
  });
});

describe('queryItems', () => {
  it('filters, then sorts', () => {
    const result = queryItems(
      items,
      { ...DEFAULT_FILTERS, type: 'aws_s3_bucket' },
      { key: 'severity', reversed: true },
      nothingReviewed,
    );
    expect(ids(result)).toEqual(['epsilon-bucket', 'alpha-bucket']);
  });
});
