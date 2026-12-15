import { describe, expect, it } from 'vitest';
import { addedItem, changedItem, removedItem } from '../../test/builders';
import { formatPath } from '../path';
import { assessItem, ruleFields, ruleMatches } from './assess';
import type { Rule } from './types';

const ids = (rules: readonly Rule[] | undefined) => rules?.map((rule) => rule.id);

const baseRule = {
  why: 'Why.',
  likelyCause: 'Cause.',
  action: 'investigate',
  rationale: 'Rationale.',
} as const;

describe('assessItem', () => {
  it('returns null for in-sync resources', () => {
    expect(
      assessItem(changedItem('aws_s3_bucket', { acl: 'private' }, { acl: 'private' })),
    ).toBeNull();
  });

  it('flags drift that introduces a risky state', () => {
    const review = assessItem(
      changedItem('aws_s3_bucket', { acl: 'private' }, { acl: 'public-read' }),
    );
    expect(review?.severity).toBe('critical');
    expect(ids(review?.findings)).toContain('public-bucket-acl');
  });

  it('does not re-flag risky configuration that already existed in the desired state', () => {
    const website = { acl: 'public-read', server_side_encryption: { enabled: true } };
    const review = assessItem(
      changedItem(
        'aws_s3_bucket',
        { ...website, tags: { owner: 'web' } },
        { ...website, tags: { owner: 'marketing' } },
      ),
    );
    expect(review?.severity).toBe('info');
    expect(ids(review?.findings)).toEqual(['tags-only']);
  });

  it('evaluates added items against their actual attributes', () => {
    const review = assessItem(addedItem('aws_s3_bucket', { acl: 'public-read' }));
    expect(ids(review?.findings)).toEqual(['public-bucket-acl', 'bucket-encryption-disabled']);
  });

  it('evaluates removed items against their desired attributes', () => {
    const review = assessItem(
      removedItem('aws_db_instance', { tags: { lifecycle: 'decommissioning' } }),
    );
    expect(ids(review?.findings)).toEqual([
      'stateful-resource-deleted',
      'decommissioned-out-of-band',
    ]);
    expect(review?.findings[0]?.action).toBe('investigate');
  });

  it('uses fallback rules only when no regular rule matches', () => {
    expect(ids(assessItem(addedItem('aws_sqs_queue'))?.findings)).toEqual(['unmanaged-resource']);
    expect(ids(assessItem(removedItem('aws_iam_role'))?.findings)).toEqual([
      'managed-resource-missing',
    ]);
    expect(
      ids(assessItem(changedItem('aws_lb', { idle_timeout: 60 }, { idle_timeout: 300 }))?.findings),
    ).toEqual(['configuration-drift']);
    expect(ids(assessItem(addedItem('aws_db_snapshot'))?.findings)).toEqual(['unmanaged-snapshot']);
  });

  it('orders findings by severity, then by catalog order', () => {
    const before = {
      ingress: [
        {
          name: 'https',
          protocol: 'tcp',
          from_port: 443,
          to_port: 443,
          cidr_blocks: ['10.0.0.0/8'],
        },
      ],
    };
    const after = {
      ingress: [
        {
          name: 'https',
          protocol: 'tcp',
          from_port: 443,
          to_port: 443,
          cidr_blocks: ['10.0.0.0/8'],
        },
        { name: 'debug', protocol: '-1', from_port: 0, to_port: 0, cidr_blocks: ['0.0.0.0/0'] },
      ],
    };
    const review = assessItem(changedItem('aws_security_group', before, after));
    expect(ids(review?.findings)).toEqual([
      'admin-port-open',
      'database-port-open',
      'internet-ingress',
    ]);
    expect(review?.severity).toBe('critical');
  });

  it('breaks severity ties by the order of the rules passed in', () => {
    const rule = (id: string): Rule => ({
      ...baseRule,
      id,
      title: id,
      severity: 'high',
      kinds: ['added'],
    });
    const item = addedItem('aws_s3_bucket');
    expect(ids(assessItem(item, [rule('b'), rule('a')])?.findings)).toEqual(['b', 'a']);
  });

  it('relates each field change to the findings that inspect it', () => {
    const item = changedItem(
      'aws_s3_bucket',
      { acl: 'private', tags: { owner: 'data' }, public_access_block: { block_public_acls: true } },
      {
        acl: 'public-read',
        tags: { owner: 'ops' },
        public_access_block: { block_public_acls: false },
      },
    );
    const review = assessItem(item);
    const relatedByPath = Object.fromEntries(
      item.changes.map((change, index) => [formatPath(change.path), ids(review?.related[index])]),
    );
    expect(relatedByPath).toEqual({
      acl: ['public-bucket-acl'],
      'public_access_block.block_public_acls': ['bucket-public-access-block-off'],
      'tags.owner': [],
    });
  });

  it('relates a whole added element to findings about fields inside it', () => {
    const item = changedItem(
      'aws_security_group',
      { ingress: [] },
      {
        ingress: [
          { name: 'ssh', protocol: 'tcp', from_port: 22, to_port: 22, cidr_blocks: ['0.0.0.0/0'] },
        ],
      },
    );
    expect(ids(assessItem(item)?.related[0])).toEqual(['admin-port-open', 'internet-ingress']);
  });

  it('throws when the rules leave a drift kind uncovered', () => {
    expect(() => assessItem(addedItem('aws_vpc'), [])).toThrow(
      'No rule or fallback rule covers added item "aws_vpc.subject"',
    );
  });
});

describe('ruleMatches', () => {
  const rule: Rule = {
    ...baseRule,
    id: 'test',
    title: 'Test',
    severity: 'low',
    kinds: ['changed'],
    types: ['aws_s3_bucket'],
    when: { path: 'acl', equals: 'public-read' },
  };

  it('requires the kind and type to match', () => {
    expect(ruleMatches(rule, addedItem('aws_s3_bucket', { acl: 'public-read' }))).toBe(false);
    expect(
      ruleMatches(rule, changedItem('aws_iam_role', { acl: 'private' }, { acl: 'public-read' })),
    ).toBe(false);
    expect(
      ruleMatches(rule, changedItem('aws_s3_bucket', { acl: 'private' }, { acl: 'public-read' })),
    ).toBe(true);
  });

  it('never matches in-sync items', () => {
    expect(
      ruleMatches(
        rule,
        changedItem('aws_s3_bucket', { acl: 'public-read' }, { acl: 'public-read' }),
      ),
    ).toBe(false);
  });

  it('requires at least one change for allIn conditions', () => {
    const allIn: Rule = {
      ...rule,
      types: undefined,
      when: undefined,
      kinds: ['added'],
      changes: { allIn: ['tags'] },
    };
    expect(ruleMatches(allIn, addedItem('aws_s3_bucket'))).toBe(false);
  });
});

describe('ruleFields', () => {
  it('collects state and change patterns', () => {
    const rule: Rule = {
      ...baseRule,
      id: 'fields',
      title: 'Fields',
      severity: 'low',
      kinds: ['changed'],
      when: { path: 'ingress.*', some: { path: 'from_port', atMost: 22 } },
      changes: { anyIn: ['records'], allIn: ['tags'] },
    };
    expect(ruleFields(rule).map((pattern) => pattern.source)).toEqual([
      'ingress.*.from_port',
      'records',
      'tags',
    ]);
  });
});
