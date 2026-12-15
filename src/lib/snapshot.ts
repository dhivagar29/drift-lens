import { resourceAddress, type Resource } from './diff';
import { isJsonObject, isJsonValue } from './json';

/** A point-in-time view of an environment: what code declares, or what a scan found. */
export interface Snapshot {
  /** Where the snapshot came from, e.g. "IaC desired state · main @ 7c41e2a". */
  label: string;
  /** ISO 8601 UTC timestamp. */
  capturedAt: string;
  /** 12-digit account id (always the synthetic 123456789012 in this lab). */
  account: string;
  region: string;
  resources: Resource[];
}

/** A review exercise: a desired and an actual snapshot plus the story around them. */
export interface Scenario {
  id: string;
  title: string;
  summary: string;
  /** Short hints on what to look for, shown as a guided tour. */
  tour: string[];
  desired: Snapshot;
  actual: Snapshot;
}

export class ScenarioValidationError extends Error {
  readonly issues: readonly string[];

  constructor(source: string, issues: readonly string[]) {
    super(`Invalid scenario ${source}:\n- ${issues.join('\n- ')}`);
    this.name = 'ScenarioValidationError';
    this.issues = issues;
  }
}

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const RESOURCE_TYPE = /^[a-z][a-z0-9]*(_[a-z0-9]+)*$/;
const RESOURCE_ID = /^\S+$/;
const ACCOUNT_ID = /^\d{12}$/;
const REGION = /^[a-z]{2}(-[a-z]+)+-\d$/;
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

type Issues = string[];

function readString(
  record: Record<string, unknown>,
  key: string,
  where: string,
  issues: Issues,
  format?: { pattern: RegExp; description: string },
): string {
  const value = record[key];
  if (typeof value !== 'string' || value.trim() === '') {
    issues.push(`${where}.${key}: expected a non-empty string`);
    return '';
  }
  if (format && !format.pattern.test(value)) {
    issues.push(`${where}.${key}: expected ${format.description}, got "${value}"`);
  }
  return value;
}

function parseResource(input: unknown, where: string, issues: Issues): Resource | undefined {
  if (!isJsonObject(input)) {
    issues.push(`${where}: expected an object`);
    return undefined;
  }
  const type = readString(input, 'type', where, issues, {
    pattern: RESOURCE_TYPE,
    description: 'a snake_case resource type',
  });
  const id = readString(input, 'id', where, issues, {
    pattern: RESOURCE_ID,
    description: 'an id without whitespace',
  });
  const { attributes } = input;
  if (!isJsonObject(attributes) || !isJsonValue(attributes)) {
    issues.push(`${where}.attributes: expected a JSON object`);
    return undefined;
  }
  return { type, id, attributes };
}

function parseSnapshot(input: unknown, where: string, issues: Issues): Snapshot {
  const snapshot: Snapshot = { label: '', capturedAt: '', account: '', region: '', resources: [] };
  if (!isJsonObject(input)) {
    issues.push(`${where}: expected an object`);
    return snapshot;
  }
  snapshot.label = readString(input, 'label', where, issues);
  snapshot.capturedAt = readString(input, 'capturedAt', where, issues, {
    pattern: ISO_UTC,
    description: 'an ISO 8601 UTC timestamp',
  });
  if (ISO_UTC.test(snapshot.capturedAt) && Number.isNaN(Date.parse(snapshot.capturedAt))) {
    issues.push(`${where}.capturedAt: "${snapshot.capturedAt}" is not a real date`);
  }
  snapshot.account = readString(input, 'account', where, issues, {
    pattern: ACCOUNT_ID,
    description: 'a 12-digit account id',
  });
  snapshot.region = readString(input, 'region', where, issues, {
    pattern: REGION,
    description: 'a region such as us-east-1',
  });

  const { resources } = input;
  if (!Array.isArray(resources)) {
    issues.push(`${where}.resources: expected an array`);
    return snapshot;
  }
  const seen = new Set<string>();
  resources.forEach((entry, index) => {
    const resource = parseResource(entry, `${where}.resources[${index}]`, issues);
    if (!resource) return;
    const address = resourceAddress(resource);
    if (seen.has(address))
      issues.push(`${where}.resources[${index}]: duplicate address "${address}"`);
    seen.add(address);
    snapshot.resources.push(resource);
  });
  return snapshot;
}

/** Validates untrusted JSON as a scenario, reporting every problem found at once. */
export function parseScenario(input: unknown, source = 'input'): Scenario {
  const issues: Issues = [];
  if (!isJsonObject(input)) throw new ScenarioValidationError(source, ['expected an object']);

  const id = readString(input, 'id', 'scenario', issues, {
    pattern: SLUG,
    description: 'a kebab-case id',
  });
  const title = readString(input, 'title', 'scenario', issues);
  const summary = readString(input, 'summary', 'scenario', issues);
  const tour = parseTour(input.tour, issues);
  const desired = parseSnapshot(input.desired, 'desired', issues);
  const actual = parseSnapshot(input.actual, 'actual', issues);

  if (issues.length > 0) throw new ScenarioValidationError(source, issues);
  return { id, title, summary, tour, desired, actual };
}

function parseTour(value: unknown, issues: Issues): string[] {
  if (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((hint): hint is string => typeof hint === 'string' && hint.trim() !== '')
  ) {
    return value;
  }
  issues.push('scenario.tour: expected a non-empty array of strings');
  return [];
}
