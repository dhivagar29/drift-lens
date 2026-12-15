import { diffResources, type DiffOptions, type DriftItem, type Resource } from '../lib/diff';
import type { JsonObject } from '../lib/json';

export const resource = (type: string, id: string, attributes: JsonObject = {}): Resource => ({
  type,
  id,
  attributes,
});

function only(items: DriftItem[]): DriftItem {
  const [item] = items;
  if (items.length !== 1 || !item)
    throw new Error(`Expected exactly one drift item, got ${items.length}`);
  return item;
}

/** A drift item for a resource present in both states, diffed by the real engine. */
export const changedItem = (
  type: string,
  before: JsonObject,
  after: JsonObject,
  options?: DiffOptions,
): DriftItem =>
  only(
    diffResources([resource(type, 'subject', before)], [resource(type, 'subject', after)], options),
  );

/** A drift item for a resource that only exists in the actual state. */
export const addedItem = (type: string, attributes: JsonObject = {}): DriftItem =>
  only(diffResources([], [resource(type, 'subject', attributes)]));

/** A drift item for a resource that only exists in the desired state. */
export const removedItem = (type: string, attributes: JsonObject = {}): DriftItem =>
  only(diffResources([resource(type, 'subject', attributes)], []));
