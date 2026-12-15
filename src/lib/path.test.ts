import { describe, expect, it } from 'vitest';
import type { JsonValue } from './json';
import { compilePattern, formatPath, matchesPath, patternTouches, selectValues } from './path';

describe('formatPath', () => {
  it('joins object keys with dots and indexes with brackets', () => {
    expect(formatPath(['ingress', 0, 'cidr_blocks', 1])).toBe('ingress[0].cidr_blocks[1]');
  });

  it('renders identity segments as key=value', () => {
    expect(formatPath(['ingress', { key: 'name', value: 'ssh' }, 'to_port'])).toBe(
      'ingress[name=ssh].to_port',
    );
    expect(formatPath(['rules', { key: 'id', value: 7 }])).toBe('rules[id=7]');
  });

  it('quotes keys and identities that are not bare words', () => {
    expect(formatPath(['tags', 'cost center'])).toBe('tags["cost center"]');
    expect(formatPath(['rules', { key: 'name', value: 'allow all' }])).toBe(
      'rules[name="allow all"]',
    );
  });

  it('renders the root path as an empty string', () => {
    expect(formatPath([])).toBe('');
  });
});

describe('compilePattern', () => {
  it('rejects empty patterns and empty segments', () => {
    expect(() => compilePattern('')).toThrow(/must not be empty/);
    expect(() => compilePattern('tags..owner')).toThrow(/empty segment/);
  });

  it('caches compiled patterns', () => {
    expect(compilePattern('tags.owner')).toBe(compilePattern('tags.owner'));
  });
});

describe('matchesPath', () => {
  const matches = (pattern: string, path: (string | number)[]) =>
    matchesPath(compilePattern(pattern), path);

  it('matches literal keys exactly', () => {
    expect(matches('acl', ['acl'])).toBe(true);
    expect(matches('acl', ['acl', 'grants'])).toBe(false);
    expect(matches('tags.owner', ['tags', 'owner'])).toBe(true);
    expect(matches('tags.owner', ['tags', 'team'])).toBe(false);
  });

  it('matches any single segment, including array elements, with *', () => {
    expect(matches('ingress.*.description', ['ingress', 0, 'description'])).toBe(true);
    expect(
      matchesPath(compilePattern('ingress.*.description'), [
        'ingress',
        { key: 'name', value: 'ssh' },
        'description',
      ]),
    ).toBe(true);
    expect(matches('ingress.*', ['ingress'])).toBe(false);
  });

  it('never matches array elements with a literal token', () => {
    expect(matches('ingress.0', ['ingress', 0])).toBe(false);
  });

  it('matches zero or more segments with **', () => {
    expect(matches('**.etag', ['etag'])).toBe(true);
    expect(matches('**.etag', ['objects', 3, 'etag'])).toBe(true);
    expect(matches('**.etag', ['etag', 'value'])).toBe(false);
    expect(matches('policy.**', ['policy'])).toBe(true);
    expect(matches('policy.**', ['policy', 'statements', 0])).toBe(true);
  });
});

describe('selectValues', () => {
  const doc: JsonValue = {
    acl: 'private',
    ingress: [
      { name: 'https', cidr_blocks: ['10.0.0.0/16'] },
      { name: 'ssh', cidr_blocks: ['192.0.2.0/24', '0.0.0.0/0'] },
    ],
    policy: { statements: [{ sid: 'A', actions: ['s3:GetObject'] }] },
  };

  it('selects literal paths', () => {
    expect(selectValues(doc, compilePattern('acl'))).toEqual(['private']);
    expect(selectValues(doc, compilePattern('missing'))).toEqual([]);
  });

  it('expands * over array elements and object keys', () => {
    expect(selectValues(doc, compilePattern('ingress.*.cidr_blocks.*'))).toEqual([
      '10.0.0.0/16',
      '192.0.2.0/24',
      '0.0.0.0/0',
    ]);
  });

  it('expands ** over any depth', () => {
    expect(selectValues(doc, compilePattern('**.sid'))).toEqual(['A']);
  });

  it('returns nothing for an undefined root', () => {
    expect(selectValues(undefined, compilePattern('acl'))).toEqual([]);
  });
});

describe('patternTouches', () => {
  const pattern = compilePattern('ingress.*.cidr_blocks');

  it('is true for the matching path and for paths inside it', () => {
    expect(patternTouches(pattern, ['ingress', 0, 'cidr_blocks'])).toBe(true);
    expect(patternTouches(pattern, ['ingress', 0, 'cidr_blocks', 1])).toBe(true);
  });

  it('is true when a changed value contains a matching field', () => {
    const rule = { name: 'ssh', cidr_blocks: ['0.0.0.0/0'] };
    expect(patternTouches(pattern, ['ingress', { key: 'name', value: 'ssh' }], [rule])).toBe(true);
  });

  it('is false for unrelated paths and values', () => {
    expect(patternTouches(pattern, ['ingress', 0, 'description'], ['temp'])).toBe(false);
    expect(patternTouches(pattern, ['tags'], [{ owner: 'ops' }])).toBe(false);
  });
});
