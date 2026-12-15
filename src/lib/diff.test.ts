import { describe, expect, it } from 'vitest';
import {
  diffResources,
  diffValues,
  resourceAddress,
  type FieldChange,
  type Resource,
} from './diff';
import type { JsonObject } from './json';
import { formatPath } from './path';

/** Compact, readable form of a change list: `op path`. */
const summarize = (changes: readonly FieldChange[]) =>
  changes.map((change) => `${change.op} ${formatPath(change.path)}`);

const resource = (type: string, id: string, attributes: JsonObject = {}): Resource => ({
  type,
  id,
  attributes,
});

describe('diffValues', () => {
  describe('scalars and objects', () => {
    it('finds no changes between structurally equal values, whatever the key order', () => {
      expect(
        diffValues({ a: 1, b: { c: true, d: 'x' } }, { b: { d: 'x', c: true }, a: 1 }),
      ).toEqual([]);
    });

    it('reports a changed scalar with its before and after values', () => {
      expect(diffValues({ acl: 'private' }, { acl: 'public-read' })).toEqual([
        { op: 'changed', path: ['acl'], before: 'private', after: 'public-read' },
      ]);
    });

    it('treats a type change as a change, even when the text looks equal', () => {
      expect(diffValues({ port: 22 }, { port: '22' })).toEqual([
        { op: 'changed', path: ['port'], before: 22, after: '22' },
      ]);
    });

    it('reports added and removed fields', () => {
      expect(diffValues({ keep: 1, gone: 2 }, { keep: 1, fresh: 3 })).toEqual([
        { op: 'added', path: ['fresh'], after: 3 },
        { op: 'removed', path: ['gone'], before: 2 },
      ]);
    });

    it('recurses into nested objects and reports the full path', () => {
      const before = {
        public_access_block: { block_public_acls: true, block_public_policy: true },
      };
      const after = {
        public_access_block: { block_public_acls: false, block_public_policy: true },
      };
      expect(diffValues(before, after)).toEqual([
        {
          op: 'changed',
          path: ['public_access_block', 'block_public_acls'],
          before: true,
          after: false,
        },
      ]);
    });

    it('reports a whole added or removed subtree as a single change', () => {
      const logging = { enabled: true, target_bucket: 'example-logs' };
      expect(diffValues({}, { logging })).toEqual([
        { op: 'added', path: ['logging'], after: logging },
      ]);
      expect(diffValues({ logging }, {})).toEqual([
        { op: 'removed', path: ['logging'], before: logging },
      ]);
    });

    it('replaces an object with a scalar as one change', () => {
      expect(diffValues({ alias: { target: 'lb.example.net' } }, { alias: 'none' })).toEqual([
        { op: 'changed', path: ['alias'], before: { target: 'lb.example.net' }, after: 'none' },
      ]);
    });

    it('orders changes by key path, independent of input key order', () => {
      const changes = diffValues(
        { z: 1, a: 1, m: { y: 1, b: 1 } },
        { m: { b: 2, y: 2 }, a: 2, z: 2 },
      );
      expect(summarize(changes)).toEqual(['changed a', 'changed m.b', 'changed m.y', 'changed z']);
    });

    it('compares top-level scalars directly', () => {
      expect(diffValues(1, 2)).toEqual([{ op: 'changed', path: [], before: 1, after: 2 }]);
      expect(diffValues('same', 'same')).toEqual([]);
    });
  });

  describe('null and missing fields', () => {
    it('treats null and a missing field as the same empty value by default', () => {
      expect(diffValues({ kms_key_id: null }, {})).toEqual([]);
      expect(diffValues({}, { kms_key_id: null })).toEqual([]);
    });

    it('reports null → value as added, keeping the explicit null', () => {
      expect(diffValues({ kms_key_id: null }, { kms_key_id: 'alias/demo' })).toEqual([
        { op: 'added', path: ['kms_key_id'], before: null, after: 'alias/demo' },
      ]);
    });

    it('reports value → null as removed', () => {
      expect(diffValues({ kms_key_id: 'alias/demo' }, { kms_key_id: null })).toEqual([
        { op: 'removed', path: ['kms_key_id'], before: 'alias/demo', after: null },
      ]);
    });

    it('distinguishes null from missing when nullEqualsAbsent is false', () => {
      const strict = { nullEqualsAbsent: false };
      expect(diffValues({ kms_key_id: null }, {}, strict)).toEqual([
        { op: 'removed', path: ['kms_key_id'], before: null },
      ]);
      expect(diffValues({}, { kms_key_id: null }, strict)).toEqual([
        { op: 'added', path: ['kms_key_id'], after: null },
      ]);
      expect(diffValues({ kms_key_id: null }, { kms_key_id: 'alias/demo' }, strict)).toEqual([
        { op: 'changed', path: ['kms_key_id'], before: null, after: 'alias/demo' },
      ]);
    });

    it('handles undefined roots', () => {
      expect(diffValues(undefined, undefined)).toEqual([]);
      expect(diffValues(undefined, { a: 1 })).toEqual([{ op: 'added', path: [], after: { a: 1 } }]);
    });
  });

  describe('arrays', () => {
    const https = { name: 'https', from_port: 443, to_port: 443, cidr_blocks: ['10.0.0.0/16'] };
    const ssh = { name: 'ssh', from_port: 22, to_port: 22, cidr_blocks: ['0.0.0.0/0'] };

    it('matches objects by identity key, so reordering is not drift', () => {
      expect(diffValues({ ingress: [https, ssh] }, { ingress: [ssh, https] })).toEqual([]);
    });

    it('reports keyed elements added, removed or changed with identity paths', () => {
      const widened = { ...https, cidr_blocks: ['10.0.0.0/16', '0.0.0.0/0'] };
      expect(diffValues({ ingress: [https] }, { ingress: [widened, ssh] })).toEqual([
        {
          op: 'added',
          path: ['ingress', { key: 'name', value: 'https' }, 'cidr_blocks', 1],
          after: '0.0.0.0/0',
        },
        { op: 'added', path: ['ingress', { key: 'name', value: 'ssh' }], after: ssh },
      ]);
    });

    it('sorts keyed elements by identity, numbers before strings', () => {
      const before = {
        rules: [
          { id: 'b', v: 1 },
          { id: 10, v: 1 },
          { id: 2, v: 1 },
          { id: 'a', v: 1 },
        ],
      };
      const after = {
        rules: [
          { id: 'a', v: 2 },
          { id: 2, v: 2 },
          { id: 'b', v: 2 },
          { id: 10, v: 2 },
        ],
      };
      expect(summarize(diffValues(before, after))).toEqual([
        'changed rules[id=2].v',
        'changed rules[id=10].v',
        'changed rules[id=a].v',
        'changed rules[id=b].v',
      ]);
    });

    it('uses the first identity key that is present and unique on every element', () => {
      const before = {
        rules: [
          { name: 'a', sid: 'x', v: 1 },
          { name: 'b', sid: 'x', v: 1 },
        ],
      };
      const after = {
        rules: [
          { name: 'b', sid: 'x', v: 1 },
          { name: 'a', sid: 'x', v: 2 },
        ],
      };
      expect(summarize(diffValues(before, after))).toEqual(['changed rules[name=a].v']);
    });

    it('honours custom identity keys', () => {
      const before = { routes: [{ dest: '10.1.0.0/16', via: 'a' }] };
      const after = { routes: [{ dest: '10.1.0.0/16', via: 'b' }] };
      expect(summarize(diffValues(before, after, { identityKeys: ['dest'] }))).toEqual([
        'changed routes[dest=10.1.0.0/16].via',
      ]);
    });

    it('falls back to positions when identities are duplicated', () => {
      const before = {
        rules: [
          { name: 'dup', v: 1 },
          { name: 'dup', v: 2 },
        ],
      };
      const after = {
        rules: [
          { name: 'dup', v: 1 },
          { name: 'dup', v: 3 },
        ],
      };
      expect(summarize(diffValues(before, after))).toEqual(['changed rules[1].v']);
    });

    it('treats scalar arrays as multisets, so reordering is not drift', () => {
      expect(diffValues({ cidrs: ['a', 'b', 'c'] }, { cidrs: ['c', 'a', 'b'] })).toEqual([]);
    });

    it('reports scalars removed and added at their own indexes', () => {
      expect(
        diffValues(
          { cidrs: ['10.0.0.0/16', '192.0.2.0/24'] },
          { cidrs: ['0.0.0.0/0', '10.0.0.0/16'] },
        ),
      ).toEqual([
        { op: 'removed', path: ['cidrs', 1], before: '192.0.2.0/24' },
        { op: 'added', path: ['cidrs', 0], after: '0.0.0.0/0' },
      ]);
    });

    it('counts duplicates in scalar arrays', () => {
      expect(summarize(diffValues({ zones: ['a', 'a', 'b'] }, { zones: ['a', 'b'] }))).toEqual([
        'removed zones[1]',
      ]);
    });

    it('keeps 1 and "1" distinct in scalar arrays', () => {
      expect(summarize(diffValues({ ports: [1] }, { ports: ['1'] }))).toEqual([
        'removed ports[0]',
        'added ports[0]',
      ]);
    });

    it('reports null elements removed from scalar arrays', () => {
      expect(diffValues({ values: [1, null] }, { values: [1] })).toEqual([
        { op: 'removed', path: ['values', 1], before: null },
      ]);
    });

    it('compares arrays listed in orderedArrays by position', () => {
      const before = { command: ['serve', '--port', '80'] };
      const after = { command: ['--port', '80', 'serve'] };
      expect(diffValues(before, after)).toEqual([]);
      expect(summarize(diffValues(before, after, { orderedArrays: ['command'] }))).toEqual([
        'changed command[0]',
        'changed command[1]',
        'changed command[2]',
      ]);
    });

    it('compares arrays without identities by position, including trailing elements', () => {
      const before = { matrix: [[1], [2]] };
      const after = { matrix: [[1], [3], [4]] };
      expect(summarize(diffValues(before, after))).toEqual([
        'removed matrix[1][0]',
        'added matrix[1][0]',
        'added matrix[2]',
      ]);
      expect(summarize(diffValues(after, before))).toEqual([
        'removed matrix[1][0]',
        'added matrix[1][0]',
        'removed matrix[2]',
      ]);
    });

    it('matches by identity when one side is empty', () => {
      expect(diffValues({ ingress: [] }, { ingress: [ssh] })).toEqual([
        { op: 'added', path: ['ingress', { key: 'name', value: 'ssh' }], after: ssh },
      ]);
      expect(diffValues({ ingress: [] }, { ingress: [] })).toEqual([]);
    });
  });

  describe('ignore patterns', () => {
    it('ignores an exact top-level field', () => {
      expect(
        diffValues({ etag: 'a', acl: 'x' }, { etag: 'b', acl: 'x' }, { ignore: ['etag'] }),
      ).toEqual([]);
    });

    it('ignores a field at any depth with **', () => {
      const before = { last_modified: 't1', objects: [{ key: 'a', last_modified: 't1' }] };
      const after = { last_modified: 't2', objects: [{ key: 'a', last_modified: 't2' }] };
      expect(diffValues(before, after, { ignore: ['**.last_modified'] })).toEqual([]);
      expect(summarize(diffValues(before, after))).toEqual([
        'changed last_modified',
        'changed objects[key=a].last_modified',
      ]);
    });

    it('ignores whole subtrees', () => {
      expect(
        diffValues({ meta: { a: 1, b: { c: 2 } } }, { meta: { a: 9 } }, { ignore: ['meta'] }),
      ).toEqual([]);
    });

    it('ignores fields inside array elements with *', () => {
      const before = { ingress: [{ name: 'https', description: 'old', to_port: 443 }] };
      const after = { ingress: [{ name: 'https', description: 'new', to_port: 8443 }] };
      expect(summarize(diffValues(before, after, { ignore: ['ingress.*.description'] }))).toEqual([
        'changed ingress[name=https].to_port',
      ]);
    });

    it('applies ignore patterns to scalar set elements', () => {
      expect(diffValues({ zones: ['a'] }, { zones: ['b'] }, { ignore: ['zones.*'] })).toEqual([]);
    });

    it('rejects invalid patterns', () => {
      expect(() => diffValues({}, {}, { ignore: [''] })).toThrow(/must not be empty/);
    });
  });
});

describe('diffResources', () => {
  const desired = [
    resource('aws_s3_bucket', 'example-reports', { acl: 'private', last_modified: 't1' }),
    resource('aws_s3_bucket', 'example-logs', { acl: 'private' }),
    resource('aws_kms_key', 'example-key', { enable_key_rotation: true }),
  ];
  const actual = [
    resource('aws_kms_key', 'example-key', { enable_key_rotation: true }),
    resource('aws_s3_bucket', 'example-reports', { acl: 'public-read', last_modified: 't2' }),
    resource('aws_instance', 'debug-box', { instance_type: 't3.micro' }),
  ];

  it('classifies every resource as added, removed, changed or unchanged', () => {
    const items = diffResources(desired, actual);
    expect(items.map((item) => [item.address, item.kind])).toEqual([
      ['aws_instance.debug-box', 'added'],
      ['aws_kms_key.example-key', 'unchanged'],
      ['aws_s3_bucket.example-logs', 'removed'],
      ['aws_s3_bucket.example-reports', 'changed'],
    ]);
  });

  it('attaches the resources and field changes to each item', () => {
    const byAddress = new Map(diffResources(desired, actual).map((item) => [item.address, item]));
    const added = byAddress.get('aws_instance.debug-box');
    expect(added?.actual?.attributes).toEqual({ instance_type: 't3.micro' });
    expect(added?.desired).toBeUndefined();
    expect(added?.changes).toEqual([]);
    expect(byAddress.get('aws_s3_bucket.example-logs')?.actual).toBeUndefined();
    expect(summarize(byAddress.get('aws_s3_bucket.example-reports')?.changes ?? [])).toEqual([
      'changed acl',
      'changed last_modified',
    ]);
  });

  it('is deterministic: shuffled inputs give identical output', () => {
    const reference = diffResources(desired, actual);
    expect(diffResources([...desired].reverse(), [...actual].reverse())).toEqual(reference);
  });

  it('keys resources by type and id together', () => {
    const items = diffResources(
      [resource('aws_s3_bucket', 'shared-name')],
      [resource('aws_iam_role', 'shared-name')],
    );
    expect(items.map((item) => `${item.kind} ${item.address}`)).toEqual([
      'added aws_iam_role.shared-name',
      'removed aws_s3_bucket.shared-name',
    ]);
  });

  it('rejects duplicate addresses within one side', () => {
    const duplicate = resource('aws_s3_bucket', 'example-logs');
    expect(() => diffResources([duplicate, duplicate], [])).toThrow(
      'Duplicate resource address "aws_s3_bucket.example-logs" in desired state',
    );
    expect(() => diffResources([], [duplicate, duplicate])).toThrow(/in actual state/);
  });

  it('applies ignore options, turning volatile-only drift into unchanged', () => {
    const items = diffResources(
      [resource('aws_lambda_function', 'fn', { timeout: 30, last_modified: 't1' })],
      [resource('aws_lambda_function', 'fn', { timeout: 30, last_modified: 't2' })],
      { ignore: ['**.last_modified'] },
    );
    expect(items[0]?.kind).toBe('unchanged');
  });

  it('returns an empty list for empty inputs', () => {
    expect(diffResources([], [])).toEqual([]);
  });

  it('builds addresses from type and id', () => {
    expect(resourceAddress({ type: 'aws_route53_record', id: 'api.example.com' })).toBe(
      'aws_route53_record.api.example.com',
    );
  });
});
