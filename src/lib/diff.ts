import {
  compareStrings,
  deepEqual,
  isJsonObject,
  isJsonPrimitive,
  primitiveToken,
  type JsonObject,
  type JsonPrimitive,
  type JsonValue,
} from './json';
import { compilePattern, matchesPath, type FieldPath, type PathPattern } from './path';

/** A managed or discovered piece of infrastructure, keyed by `type` + `id`. */
export interface Resource {
  type: string;
  id: string;
  attributes: JsonObject;
}

/**
 * How a resource differs between the desired state (code) and the actual state (live):
 * - `added`: only in actual - created out-of-band and unmanaged;
 * - `removed`: only in desired - deleted or missing in the live environment;
 * - `changed`: in both, with at least one field-level difference;
 * - `unchanged`: in both and equal, once ignored fields are excluded.
 */
export type DriftKind = 'added' | 'removed' | 'changed' | 'unchanged';
export const DRIFT_KINDS: readonly DriftKind[] = ['added', 'removed', 'changed', 'unchanged'];

export type ChangeOp = 'added' | 'removed' | 'changed';

/** One field-level difference. `before`/`after` are omitted when the field is absent. */
export interface FieldChange {
  op: ChangeOp;
  path: FieldPath;
  before?: JsonValue;
  after?: JsonValue;
}

interface DriftItemBase {
  /** `type.id`, unique within a snapshot. */
  address: string;
  type: string;
  id: string;
  changes: readonly FieldChange[];
}
export type DriftItem =
  | (DriftItemBase & { kind: 'added'; desired?: undefined; actual: Resource })
  | (DriftItemBase & { kind: 'removed'; desired: Resource; actual?: undefined })
  | (DriftItemBase & { kind: 'changed' | 'unchanged'; desired: Resource; actual: Resource });

export interface DiffOptions {
  /** Path patterns to skip entirely, e.g. `**.last_modified` (see `compilePattern`). */
  ignore?: readonly string[];
  /** Path patterns of arrays whose element order is meaningful (compared by position). */
  orderedArrays?: readonly string[];
  /** Keys that identify objects inside arrays, tried in order. */
  identityKeys?: readonly string[];
  /** Treat `null` and a missing field as the same "no value" (default `true`). */
  nullEqualsAbsent?: boolean;
}

export const DEFAULT_IDENTITY_KEYS: readonly string[] = ['id', 'name', 'key', 'sid'];

interface DiffContext {
  ignore: readonly PathPattern[];
  ordered: readonly PathPattern[];
  identityKeys: readonly string[];
  nullEqualsAbsent: boolean;
  changes: FieldChange[];
}

export function resourceAddress(resource: Pick<Resource, 'type' | 'id'>): string {
  return `${resource.type}.${resource.id}`;
}

function isIgnored(ctx: DiffContext, path: FieldPath): boolean {
  return ctx.ignore.some((pattern) => matchesPath(pattern, path));
}

function record(ctx: DiffContext, change: FieldChange): void {
  if (!isIgnored(ctx, change.path)) ctx.changes.push(change);
}

function isAbsent(ctx: DiffContext, value: JsonValue | undefined): value is undefined | null {
  return value === undefined || (ctx.nullEqualsAbsent && value === null);
}

/** Builds a change, keeping `null` (an explicit empty value) but dropping `undefined`. */
function change(
  op: ChangeOp,
  path: FieldPath,
  before: JsonValue | undefined,
  after: JsonValue | undefined,
): FieldChange {
  return {
    op,
    path,
    ...(before === undefined ? {} : { before }),
    ...(after === undefined ? {} : { after }),
  };
}

function walk(
  ctx: DiffContext,
  before: JsonValue | undefined,
  after: JsonValue | undefined,
  path: FieldPath,
): void {
  if (isIgnored(ctx, path)) return;
  const beforeAbsent = isAbsent(ctx, before);
  const afterAbsent = isAbsent(ctx, after);
  if (beforeAbsent && afterAbsent) return;
  if (beforeAbsent) {
    ctx.changes.push(change('added', path, before, after));
    return;
  }
  if (afterAbsent) {
    ctx.changes.push(change('removed', path, before, after));
    return;
  }
  if (isJsonObject(before) && isJsonObject(after)) {
    diffObjects(ctx, before, after, path);
  } else if (Array.isArray(before) && Array.isArray(after)) {
    diffArrays(ctx, before, after, path);
  } else if (!deepEqual(before, after)) {
    ctx.changes.push(change('changed', path, before, after));
  }
}

function diffObjects(
  ctx: DiffContext,
  before: JsonObject,
  after: JsonObject,
  path: FieldPath,
): void {
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort(compareStrings);
  for (const key of keys) walk(ctx, before[key], after[key], [...path, key]);
}

/**
 * Arrays are compared with the first strategy that applies:
 * 1. paths listed in `orderedArrays` - by position;
 * 2. objects that all carry a unique identity key - matched by identity, order ignored;
 * 3. scalars only - as multisets (values added or removed), order ignored;
 * 4. anything else - by position.
 */
function diffArrays(
  ctx: DiffContext,
  before: JsonValue[],
  after: JsonValue[],
  path: FieldPath,
): void {
  if (ctx.ordered.some((pattern) => matchesPath(pattern, path))) {
    diffByPosition(ctx, before, after, path);
    return;
  }
  const identityKey = findIdentityKey(ctx.identityKeys, before, after);
  if (identityKey !== undefined) {
    diffByIdentity(ctx, before, after, path, identityKey);
  } else if (before.every(isJsonPrimitive) && after.every(isJsonPrimitive)) {
    diffAsMultiset(ctx, before, after, path);
  } else {
    diffByPosition(ctx, before, after, path);
  }
}

function diffByPosition(
  ctx: DiffContext,
  before: JsonValue[],
  after: JsonValue[],
  path: FieldPath,
): void {
  const length = Math.max(before.length, after.length);
  for (let index = 0; index < length; index += 1) {
    const elementPath = [...path, index];
    if (index >= after.length)
      record(ctx, change('removed', elementPath, before[index], undefined));
    else if (index >= before.length)
      record(ctx, change('added', elementPath, undefined, after[index]));
    else walk(ctx, before[index], after[index], elementPath);
  }
}

type Identity = string | number;

function identityOf(item: JsonValue, key: string): Identity | undefined {
  if (!isJsonObject(item)) return undefined;
  const value = item[key];
  return typeof value === 'string' || typeof value === 'number' ? value : undefined;
}

function hasUniqueIdentity(items: readonly JsonValue[], key: string): boolean {
  const seen = new Set<string>();
  for (const item of items) {
    const identity = identityOf(item, key);
    if (identity === undefined) return false;
    const token = primitiveToken(identity);
    if (seen.has(token)) return false;
    seen.add(token);
  }
  return true;
}

function findIdentityKey(
  keys: readonly string[],
  before: readonly JsonValue[],
  after: readonly JsonValue[],
): string | undefined {
  if (before.length === 0 && after.length === 0) return undefined;
  return keys.find((key) => hasUniqueIdentity(before, key) && hasUniqueIdentity(after, key));
}

function compareIdentities(a: Identity, b: Identity): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (typeof a === 'number') return -1;
  if (typeof b === 'number') return 1;
  return compareStrings(a, b);
}

interface Identified {
  identity: Identity;
  item: JsonValue;
}

function indexByIdentity(items: readonly JsonValue[], key: string): Map<string, Identified> {
  const byIdentity = new Map<string, Identified>();
  for (const item of items) {
    const identity = identityOf(item, key);
    if (identity !== undefined) byIdentity.set(primitiveToken(identity), { identity, item });
  }
  return byIdentity;
}

function diffByIdentity(
  ctx: DiffContext,
  before: readonly JsonValue[],
  after: readonly JsonValue[],
  path: FieldPath,
  key: string,
): void {
  const beforeById = indexByIdentity(before, key);
  const afterById = indexByIdentity(after, key);
  const identities = new Map<string, Identity>();
  for (const [token, { identity }] of [...beforeById, ...afterById])
    identities.set(token, identity);
  const ordered = [...identities].sort(([, a], [, b]) => compareIdentities(a, b));
  for (const [token, identity] of ordered) {
    walk(ctx, beforeById.get(token)?.item, afterById.get(token)?.item, [
      ...path,
      { key, value: identity },
    ]);
  }
}

/** Indexes of `items` that have no counterpart in `against`, counting duplicates. */
function unmatchedIndexes(
  items: readonly JsonPrimitive[],
  against: readonly JsonPrimitive[],
): number[] {
  const remaining = new Map<string, number>();
  for (const value of against) {
    const token = primitiveToken(value);
    remaining.set(token, (remaining.get(token) ?? 0) + 1);
  }
  const indexes: number[] = [];
  items.forEach((value, index) => {
    const token = primitiveToken(value);
    const count = remaining.get(token) ?? 0;
    if (count > 0) remaining.set(token, count - 1);
    else indexes.push(index);
  });
  return indexes;
}

function diffAsMultiset(
  ctx: DiffContext,
  before: readonly JsonPrimitive[],
  after: readonly JsonPrimitive[],
  path: FieldPath,
): void {
  for (const index of unmatchedIndexes(before, after)) {
    record(ctx, change('removed', [...path, index], before[index], undefined));
  }
  for (const index of unmatchedIndexes(after, before)) {
    record(ctx, change('added', [...path, index], undefined, after[index]));
  }
}

function createContext(options: DiffOptions): Omit<DiffContext, 'changes'> {
  return {
    ignore: (options.ignore ?? []).map(compilePattern),
    ordered: (options.orderedArrays ?? []).map(compilePattern),
    identityKeys: options.identityKeys ?? DEFAULT_IDENTITY_KEYS,
    nullEqualsAbsent: options.nullEqualsAbsent ?? true,
  };
}

/** Field-level differences between two JSON values, in deterministic (sorted) order. */
export function diffValues(
  before: JsonValue | undefined,
  after: JsonValue | undefined,
  options: DiffOptions = {},
): FieldChange[] {
  const ctx: DiffContext = { ...createContext(options), changes: [] };
  walk(ctx, before, after, []);
  return ctx.changes;
}

function indexByAddress(resources: readonly Resource[], side: string): Map<string, Resource> {
  const byAddress = new Map<string, Resource>();
  for (const resource of resources) {
    const address = resourceAddress(resource);
    if (byAddress.has(address)) {
      throw new Error(`Duplicate resource address "${address}" in ${side} state`);
    }
    byAddress.set(address, resource);
  }
  return byAddress;
}

/**
 * Compares desired and actual resources by address and classifies every resource.
 * Results are sorted by address so output never depends on input order.
 */
export function diffResources(
  desired: readonly Resource[],
  actual: readonly Resource[],
  options: DiffOptions = {},
): DriftItem[] {
  const desiredByAddress = indexByAddress(desired, 'desired');
  const actualByAddress = indexByAddress(actual, 'actual');
  const context = createContext(options);
  const items: DriftItem[] = [];

  for (const [address, want] of desiredByAddress) {
    const base = { address, type: want.type, id: want.id };
    const have = actualByAddress.get(address);
    if (have === undefined) {
      items.push({ ...base, kind: 'removed', desired: want, changes: [] });
      continue;
    }
    const ctx: DiffContext = { ...context, changes: [] };
    walk(ctx, want.attributes, have.attributes, []);
    const kind = ctx.changes.length > 0 ? 'changed' : 'unchanged';
    items.push({ ...base, kind, desired: want, actual: have, changes: ctx.changes });
  }
  for (const [address, have] of actualByAddress) {
    if (!desiredByAddress.has(address)) {
      items.push({
        address,
        type: have.type,
        id: have.id,
        kind: 'added',
        actual: have,
        changes: [],
      });
    }
  }
  return items.sort((a, b) => compareStrings(a.address, b.address));
}
