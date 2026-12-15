import { describe, expect, it } from 'vitest';
import { analyzeScenario } from '../lib/analysis';
import { isJsonObject, type JsonValue } from '../lib/json';
import { parseScenario } from '../lib/snapshot';
import { resourceTypeLabel } from '../lib/vocabulary';
import { getScenario, SCENARIO_IDS, SCENARIOS } from './scenarios';

/** Raw file contents, so the checks below see exactly what ships. */
const RAW_FILES = import.meta.glob<string>('./scenarios/*.json', {
  query: '?raw',
  import: 'default',
  eager: true,
});
const rawEntries = Object.entries(RAW_FILES);

/** Visits every value in a JSON document, with the object key it sits under (if any). */
function collect(
  value: JsonValue,
  visit: (key: string | null, value: JsonValue) => void,
  key: string | null = null,
): void {
  visit(key, value);
  if (Array.isArray(value)) {
    for (const child of value) collect(child, visit);
  } else if (isJsonObject(value)) {
    for (const [childKey, child] of Object.entries(value)) collect(child, visit, childKey);
  }
}

const SYNTHETIC_ACCOUNT = '123456789012';

/** RFC 1918 private ranges, RFC 5737 documentation ranges, and the "anywhere" address. */
function isSyntheticIpv4(address: string): boolean {
  const [a, b, c] = address.split('.').map(Number);
  if (a === undefined || b === undefined || c === undefined) return false;
  return (
    address === '0.0.0.0' ||
    a === 10 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0 && c === 2) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113)
  );
}

const SECRET_PATTERNS: [string, RegExp][] = [
  ['AWS access key id', /\b(?:AKIA|ASIA|AIDA|AROA)[A-Z0-9]{16}\b/],
  ['long base64-like secret', /[A-Za-z0-9+/]{40,}={0,2}/],
  ['private key block', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['GitHub token', /\bgh[pousr]_[A-Za-z0-9]{20,}/],
  ['Slack token', /\bxox[abprs]-[A-Za-z0-9-]{10,}/],
  ['JSON web token', /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/],
  ['API key', /\b(?:sk|pk|rk)_(?:live|test)_[A-Za-z0-9]{10,}/],
];

/** Attribute names that would hold a credential (`auth_token`, `secret_access_key`, ...). */
const SENSITIVE_KEY =
  /(?:^|_)(?:password|passwd|secret|token|api_?key|private_?key|access_?key|credentials?)$/i;

describe('bundled scenarios', () => {
  it('bundles four scenarios with unique ids, the first being the default', () => {
    expect(SCENARIO_IDS).toEqual([
      'console-hotfix-sprawl',
      'public-bucket-incident',
      'decommission-gone-wrong',
      'clean-baseline',
    ]);
    expect(getScenario('unknown-id').id).toBe('console-hotfix-sprawl');
  });

  it.each(rawEntries)('%s parses and matches its id', (file, raw) => {
    const parsed = parseScenario(JSON.parse(raw), file);
    expect(file).toBe(`./scenarios/${parsed.id}.json`);
    expect(parsed.desired.capturedAt < parsed.actual.capturedAt).toBe(true);
  });

  it.each(SCENARIOS.map((scenario) => [scenario.id, scenario] as const))(
    '%s uses only labelled resource types',
    (_id, scenario) => {
      for (const resource of [...scenario.desired.resources, ...scenario.actual.resources]) {
        expect(resourceTypeLabel(resource.type), resource.type).not.toBe(resource.type);
      }
    },
  );
});

describe('scenario data is synthetic', () => {
  it.each(rawEntries)('%s contains no secret-looking strings', (_file, raw) => {
    for (const [name, pattern] of SECRET_PATTERNS) expect(raw, name).not.toMatch(pattern);
  });

  it.each(rawEntries)('%s has no credential-like attribute names', (_file, raw) => {
    collect(JSON.parse(raw) as JsonValue, (key) => {
      if (key !== null) expect(key).not.toMatch(SENSITIVE_KEY);
    });
  });

  it.each(rawEntries)('%s only uses the synthetic account id', (_file, raw) => {
    const accounts = raw.match(/\b\d{12}\b/g) ?? [];
    expect(accounts.length).toBeGreaterThan(0);
    for (const account of accounts) expect(account).toBe(SYNTHETIC_ACCOUNT);
  });

  it.each(rawEntries)('%s only uses private or documentation IPv4 addresses', (_file, raw) => {
    for (const address of raw.match(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g) ?? []) {
      expect(isSyntheticIpv4(address), address).toBe(true);
    }
  });

  it.each(rawEntries)('%s only uses documentation IPv6 values', (_file, raw) => {
    collect(JSON.parse(raw) as JsonValue, (_key, value) => {
      if (typeof value === 'string' && value.includes('::') && !value.startsWith('arn:')) {
        expect(value === '::/0' || value.toLowerCase().startsWith('2001:db8:'), value).toBe(true);
      }
    });
  });

  it.each(rawEntries)(
    '%s only uses reserved example domains and no email addresses',
    (_file, raw) => {
      const hostnames =
        raw.match(/\b(?:[a-z0-9-]+\.)+(?:com|net|org|io|dev|app|cloud|co|ai|uk|de|in|us)\b/gi) ??
        [];
      for (const hostname of hostnames)
        expect(hostname, hostname).toMatch(/(?:^|\.)example\.(?:com|net|org)$/);
      expect(raw).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.-]+/);
    },
  );
});

describe('scenario drift profiles', () => {
  const profile = (id: string, ignoreVolatile = true) =>
    analyzeScenario(getScenario(id), { ignoreVolatile }).summary;

  it('console hotfix sprawl mixes every severity', () => {
    const summary = profile('console-hotfix-sprawl');
    expect(summary.byKind).toEqual({ added: 2, removed: 0, changed: 10, unchanged: 5 });
    expect(summary.bySeverity).toEqual({ critical: 2, high: 2, medium: 3, low: 4, info: 1 });
    expect(summary.score).toBe(86);
    expect(summary.band).toBe('severe');
  });

  it('public bucket incident centres on exposure', () => {
    const summary = profile('public-bucket-incident');
    expect(summary.byKind).toEqual({ added: 1, removed: 0, changed: 6, unchanged: 4 });
    expect(summary.bySeverity).toEqual({ critical: 2, high: 1, medium: 2, low: 1, info: 1 });
    expect(summary.score).toBe(69);
    expect(summary.band).toBe('high');
  });

  it('decommission gone wrong is dominated by missing resources', () => {
    const summary = profile('decommission-gone-wrong');
    expect(summary.byKind).toEqual({ added: 3, removed: 6, changed: 3, unchanged: 3 });
    expect(summary.bySeverity).toEqual({ critical: 3, high: 3, medium: 0, low: 5, info: 1 });
    expect(summary.score).toBe(100);
    expect(summary.band).toBe('severe');
  });

  it('clean baseline is in sync until volatile fields are shown', () => {
    const quiet = profile('clean-baseline');
    expect(quiet.byKind).toEqual({ added: 0, removed: 0, changed: 0, unchanged: 14 });
    expect(quiet.band).toBe('in-sync');
    const noisy = profile('clean-baseline', false);
    expect(noisy.byKind.changed).toBe(4);
    expect(noisy.bySeverity.info).toBe(4);
    expect(noisy.score).toBe(0);
  });
});
