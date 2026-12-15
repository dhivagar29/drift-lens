import { isJsonObject, type JsonValue } from './json';

/**
 * One step into a JSON document: an object key, an array index, or an array element
 * matched by identity (for example `{ key: 'name', value: 'ssh' }` for `ingress[name=ssh]`).
 */
export type PathSegment = string | number | IdentitySegment;
export interface IdentitySegment {
  key: string;
  value: string | number;
}
export type FieldPath = readonly PathSegment[];

const BARE_KEY = /^[A-Za-z_$][\w$-]*$/;
const BARE_IDENTITY = /^[\w.:/@-]+$/;

/** Renders a path for people: `ingress[name=ssh].cidr_blocks[1]`, `tags["cost center"]`. */
export function formatPath(path: FieldPath): string {
  let out = '';
  for (const segment of path) {
    if (typeof segment === 'number') {
      out += `[${segment}]`;
    } else if (typeof segment === 'string') {
      if (!BARE_KEY.test(segment)) out += `[${JSON.stringify(segment)}]`;
      else out += out === '' ? segment : `.${segment}`;
    } else {
      const value =
        typeof segment.value === 'string' && !BARE_IDENTITY.test(segment.value)
          ? JSON.stringify(segment.value)
          : String(segment.value);
      out += `[${segment.key}=${value}]`;
    }
  }
  return out;
}

/**
 * Path patterns are dot-separated tokens:
 * - a literal token matches an object key with exactly that name;
 * - `*` matches any single segment (an object key or an array element);
 * - `**` matches zero or more segments.
 * Array elements are only matched by wildcards, so `ingress.*.cidr_blocks` matches
 * `ingress[0].cidr_blocks` and `ingress[name=ssh].cidr_blocks` alike.
 */
export type PatternToken = { kind: 'literal'; key: string } | { kind: 'any' } | { kind: 'deep' };

export interface PathPattern {
  readonly source: string;
  readonly tokens: readonly PatternToken[];
}

const patternCache = new Map<string, PathPattern>();

export function compilePattern(source: string): PathPattern {
  const cached = patternCache.get(source);
  if (cached) return cached;
  if (source.trim() === '') throw new Error('Path pattern must not be empty');
  const tokens = source.split('.').map((part): PatternToken => {
    if (part === '') throw new Error(`Invalid path pattern "${source}": empty segment`);
    if (part === '**') return { kind: 'deep' };
    if (part === '*') return { kind: 'any' };
    return { kind: 'literal', key: part };
  });
  const pattern = { source, tokens };
  patternCache.set(source, pattern);
  return pattern;
}

function tokenMatches(token: PatternToken, segment: PathSegment): boolean {
  return token.kind === 'any' || (token.kind === 'literal' && segment === token.key);
}

function matchFrom(
  tokens: readonly PatternToken[],
  ti: number,
  path: FieldPath,
  pi: number,
): boolean {
  const token = tokens[ti];
  if (token === undefined) return pi === path.length;
  if (token.kind === 'deep') {
    for (let next = pi; next <= path.length; next += 1) {
      if (matchFrom(tokens, ti + 1, path, next)) return true;
    }
    return false;
  }
  const segment = path[pi];
  return (
    segment !== undefined && tokenMatches(token, segment) && matchFrom(tokens, ti + 1, path, pi + 1)
  );
}

/** True when the whole path matches the pattern. */
export function matchesPath(pattern: PathPattern, path: FieldPath): boolean {
  return matchFrom(pattern.tokens, 0, path, 0);
}

function childEntries(node: JsonValue): [PathSegment, JsonValue][] {
  if (Array.isArray(node)) return node.map((child, index) => [index, child]);
  if (isJsonObject(node)) return Object.entries(node);
  return [];
}

/** Every value inside `root` whose path matches the pattern, in document order. */
export function selectValues(root: JsonValue | undefined, pattern: PathPattern): JsonValue[] {
  const found: JsonValue[] = [];
  const visit = (node: JsonValue, ti: number): void => {
    const token = pattern.tokens[ti];
    if (token === undefined) {
      found.push(node);
      return;
    }
    if (token.kind === 'deep') {
      visit(node, ti + 1);
      for (const [, child] of childEntries(node)) visit(child, ti);
      return;
    }
    for (const [segment, child] of childEntries(node)) {
      if (tokenMatches(token, segment)) visit(child, ti + 1);
    }
  };
  if (root !== undefined) visit(root, 0);
  return found;
}

function containsMatch(pattern: PathPattern, path: PathSegment[], node: JsonValue): boolean {
  if (matchesPath(pattern, path)) return true;
  return childEntries(node).some(([segment, child]) => {
    path.push(segment);
    const hit = containsMatch(pattern, path, child);
    path.pop();
    return hit;
  });
}

/**
 * True when a change at `path` concerns a field the pattern describes: the pattern matches
 * the path itself, one of its ancestors (the change sits inside a matching field), or a
 * descendant present in one of the changed values (the change replaces a matching field).
 */
export function patternTouches(
  pattern: PathPattern,
  path: FieldPath,
  values: readonly (JsonValue | undefined)[] = [],
): boolean {
  for (let length = path.length; length >= 0; length -= 1) {
    if (matchesPath(pattern, path.slice(0, length))) return true;
  }
  return values.some((value) => value !== undefined && containsMatch(pattern, [...path], value));
}
