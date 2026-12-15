import { deepEqual, type JsonValue } from '../json';
import { compilePattern, selectValues } from '../path';

/**
 * A declarative predicate over a resource's attributes. Field conditions select every
 * value matching `path` (a path pattern, see `compilePattern`) and hold when ANY selected
 * value passes the test; combine them with `all`, `any` and `not`.
 */
export type Condition =
  | { all: readonly Condition[] }
  | { any: readonly Condition[] }
  | { not: Condition }
  | FieldCondition;

export type FieldCondition = { path: string } & (
  | { equals: JsonValue }
  | { oneOf: readonly JsonValue[] }
  /** `true`: some non-null value exists at the path; `false`: none does. */
  | { exists: boolean }
  /** Regular expression source, tested against string values. */
  | { matches: string }
  | { below: number }
  | { atMost: number }
  | { atLeast: number }
  /** Some selected value satisfies the nested condition, evaluated relative to that value. */
  | { some: Condition }
);

const regexCache = new Map<string, RegExp>();

function regex(source: string): RegExp {
  let compiled = regexCache.get(source);
  if (!compiled) {
    compiled = new RegExp(source);
    regexCache.set(source, compiled);
  }
  return compiled;
}

const isNumber = (value: JsonValue): value is number => typeof value === 'number';

export function evaluate(condition: Condition, root: JsonValue | undefined): boolean {
  if ('all' in condition) return condition.all.every((inner) => evaluate(inner, root));
  if ('any' in condition) return condition.any.some((inner) => evaluate(inner, root));
  if ('not' in condition) return !evaluate(condition.not, root);

  const values = selectValues(root, compilePattern(condition.path));
  if ('exists' in condition) return values.some((value) => value !== null) === condition.exists;
  if ('equals' in condition) return values.some((value) => deepEqual(value, condition.equals));
  if ('oneOf' in condition) {
    return values.some((value) => condition.oneOf.some((option) => deepEqual(value, option)));
  }
  if ('matches' in condition) {
    const pattern = regex(condition.matches);
    return values.some((value) => typeof value === 'string' && pattern.test(value));
  }
  if ('below' in condition) return values.filter(isNumber).some((value) => value < condition.below);
  if ('atMost' in condition) {
    return values.filter(isNumber).some((value) => value <= condition.atMost);
  }
  if ('atLeast' in condition) {
    return values.filter(isNumber).some((value) => value >= condition.atLeast);
  }
  return values.some((value) => evaluate(condition.some, value));
}

/** Every field pattern a condition inspects, with nested `some` paths made absolute. */
export function conditionPaths(condition: Condition, prefix = ''): string[] {
  if ('all' in condition) return condition.all.flatMap((inner) => conditionPaths(inner, prefix));
  if ('any' in condition) return condition.any.flatMap((inner) => conditionPaths(inner, prefix));
  if ('not' in condition) return conditionPaths(condition.not, prefix);
  const path = `${prefix}${condition.path}`;
  if ('some' in condition) return conditionPaths(condition.some, `${path}.`);
  return [path];
}
