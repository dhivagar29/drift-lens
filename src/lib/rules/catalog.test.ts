import { describe, expect, it } from 'vitest';
import { addedItem, changedItem, removedItem } from '../../test/builders';
import type { DriftItem } from '../diff';
import { compilePattern } from '../path';
import { ruleFields, ruleMatches } from './assess';
import { RULES } from './catalog';
import { ACTION_IDS, compareSeverity, SEVERITIES } from './types';

const ingressRule = (name: string, port: number, cidr: string) => ({
  name,
  protocol: 'tcp',
  from_port: port,
  to_port: port,
  cidr_blocks: [cidr],
});

const statements = (actions: string[], resources: string[], effect = 'Allow') => [
  { sid: 'Statement', effect, actions, resources },
];

/**
 * One item each rule must match and one near-miss it must not: the near-miss usually
 * differs by the single property the rule is about.
 */
const CASES: Record<string, { match: DriftItem; miss: DriftItem }> = {
  'public-bucket-acl': {
    match: changedItem('aws_s3_bucket', { acl: 'private' }, { acl: 'public-read' }),
    miss: changedItem(
      'aws_s3_bucket',
      { acl: 'public-read', tags: { owner: 'web' } },
      { acl: 'public-read', tags: { owner: 'ops' } },
    ),
  },
  'public-bucket-policy': {
    match: addedItem('aws_s3_bucket', {
      policy: {
        statements: [
          { sid: 'Open', effect: 'Allow', principals: ['*'], actions: ['s3:GetObject'] },
        ],
      },
    }),
    miss: addedItem('aws_s3_bucket', {
      policy: {
        statements: [{ sid: 'Block', effect: 'Deny', principals: ['*'], actions: ['s3:*'] }],
      },
    }),
  },
  'admin-port-open': {
    match: changedItem(
      'aws_security_group',
      { ingress: [ingressRule('https', 443, '10.20.0.0/16')] },
      { ingress: [ingressRule('https', 443, '10.20.0.0/16'), ingressRule('ssh', 22, '0.0.0.0/0')] },
    ),
    miss: changedItem(
      'aws_security_group',
      { ingress: [ingressRule('https', 443, '10.20.0.0/16')] },
      {
        ingress: [ingressRule('https', 443, '10.20.0.0/16'), ingressRule('ssh', 22, '10.0.0.0/8')],
      },
    ),
  },
  'database-port-open': {
    match: addedItem('aws_security_group', { ingress: [ingressRule('pg', 5432, '0.0.0.0/0')] }),
    miss: addedItem('aws_security_group', { ingress: [ingressRule('https', 443, '0.0.0.0/0')] }),
  },
  'iam-admin-wildcard': {
    match: addedItem('aws_iam_policy', { statements: statements(['*'], ['*']) }),
    miss: addedItem('aws_iam_policy', {
      statements: statements(['*'], ['arn:aws:s3:::example-bucket/*']),
    }),
  },
  'stateful-resource-deleted': {
    match: removedItem('aws_dynamodb_table', { billing_mode: 'PAY_PER_REQUEST' }),
    miss: removedItem('aws_iam_role', { max_session_duration: 3600 }),
  },
  'kms-key-disabled': {
    match: changedItem('aws_kms_key', { key_state: 'Enabled' }, { key_state: 'PendingDeletion' }),
    miss: changedItem(
      'aws_kms_key',
      { key_state: 'Enabled', description: 'a' },
      { key_state: 'Enabled', description: 'b' },
    ),
  },
  'bucket-public-access-block-off': {
    match: changedItem(
      'aws_s3_bucket',
      { public_access_block: { block_public_acls: true } },
      { public_access_block: { block_public_acls: false } },
    ),
    miss: changedItem(
      'aws_s3_bucket',
      { public_access_block: { block_public_acls: false } },
      { public_access_block: { block_public_acls: true } },
    ),
  },
  'bucket-encryption-disabled': {
    match: addedItem('aws_s3_bucket', { acl: 'private' }),
    miss: addedItem('aws_s3_bucket', { server_side_encryption: { enabled: true } }),
  },
  'storage-encryption-disabled': {
    match: addedItem('aws_ebs_volume', { encrypted: false }),
    miss: addedItem('aws_ebs_volume', { encrypted: true }),
  },
  'deletion-protection-off': {
    match: changedItem(
      'aws_db_instance',
      { deletion_protection: true },
      { deletion_protection: false },
    ),
    miss: changedItem(
      'aws_db_instance',
      { deletion_protection: false, port: 5432 },
      { deletion_protection: false, port: 5433 },
    ),
  },
  'audit-logging-disabled': {
    match: changedItem('aws_s3_bucket', { logging: { enabled: true } }, { logging: null }),
    miss: changedItem(
      'aws_s3_bucket',
      { logging: { enabled: true, target_bucket: 'example-logs-a' } },
      { logging: { enabled: true, target_bucket: 'example-logs-b' } },
    ),
  },
  'iam-service-wildcard': {
    match: changedItem(
      'aws_iam_role',
      { inline_policies: [{ name: 'read', statements: statements(['s3:GetObject'], ['*']) }] },
      { inline_policies: [{ name: 'read', statements: statements(['s3:*'], ['*']) }] },
    ),
    miss: changedItem(
      'aws_iam_role',
      { inline_policies: [{ name: 'read', statements: statements(['s3:GetObject'], ['*']) }] },
      { inline_policies: [{ name: 'read', statements: statements(['s3:Get*'], ['*']) }] },
    ),
  },
  'unmanaged-public-instance': {
    match: addedItem('aws_instance', { public_ip: '203.0.113.10' }),
    miss: addedItem('aws_instance', { public_ip: null }),
  },
  'dns-record-removed': {
    match: removedItem('aws_route53_record', { records: ['192.0.2.10'] }),
    miss: removedItem('aws_route53_record', { tags: { lifecycle: 'decommissioning' } }),
  },
  'object-expiration-shortened': {
    match: changedItem(
      'aws_s3_bucket',
      { lifecycle_rules: [{ id: 'expire', enabled: true, expiration_days: 2555 }] },
      { lifecycle_rules: [{ id: 'expire', enabled: true, expiration_days: 1 }] },
    ),
    miss: changedItem(
      'aws_s3_bucket',
      { lifecycle_rules: [{ id: 'expire', enabled: false, expiration_days: 2555 }] },
      { lifecycle_rules: [{ id: 'expire', enabled: false, expiration_days: 1 }] },
    ),
  },
  'internet-ingress': {
    match: changedItem(
      'aws_security_group',
      { ingress: [ingressRule('https', 443, '10.20.0.0/16')] },
      { ingress: [ingressRule('https', 443, '0.0.0.0/0')] },
    ),
    miss: changedItem(
      'aws_security_group',
      { egress: [] },
      { egress: [ingressRule('all', 0, '0.0.0.0/0')] },
    ),
  },
  'imdsv1-enabled': {
    match: addedItem('aws_instance', { metadata_options: { http_tokens: 'optional' } }),
    miss: addedItem('aws_instance', { metadata_options: { http_tokens: 'required' } }),
  },
  'backup-retention-low': {
    match: changedItem(
      'aws_db_instance',
      { backup_retention_period: 7 },
      { backup_retention_period: 1 },
    ),
    miss: changedItem(
      'aws_db_instance',
      { backup_retention_period: 7 },
      { backup_retention_period: 14 },
    ),
  },
  'log-retention-short': {
    match: changedItem(
      'aws_cloudwatch_log_group',
      { retention_in_days: 90 },
      { retention_in_days: 7 },
    ),
    miss: changedItem(
      'aws_cloudwatch_log_group',
      { retention_in_days: 90 },
      { retention_in_days: 365 },
    ),
  },
  'key-rotation-disabled': {
    match: changedItem(
      'aws_kms_key',
      { enable_key_rotation: true },
      { enable_key_rotation: false },
    ),
    miss: changedItem('aws_kms_key', { enable_key_rotation: false }, { enable_key_rotation: true }),
  },
  'versioning-suspended': {
    match: changedItem(
      'aws_s3_bucket',
      { versioning: { enabled: true } },
      { versioning: { enabled: false } },
    ),
    miss: changedItem(
      'aws_s3_bucket',
      { versioning: { enabled: false } },
      { versioning: { enabled: true } },
    ),
  },
  'dns-target-changed': {
    match: changedItem(
      'aws_route53_record',
      { records: ['demo-api-alb.lb.example.net'], ttl: 300 },
      { records: ['198.51.100.20'], ttl: 300 },
    ),
    miss: changedItem('aws_route53_record', { ttl: 300 }, { ttl: 60 }),
  },
  'unmanaged-resource': {
    match: addedItem('aws_sqs_queue'),
    miss: removedItem('aws_sqs_queue'),
  },
  'managed-resource-missing': {
    match: removedItem('aws_iam_role'),
    miss: addedItem('aws_iam_role'),
  },
  'capacity-changed': {
    match: changedItem(
      'aws_instance',
      { instance_type: 't3.medium' },
      { instance_type: 'm5.xlarge' },
    ),
    miss: changedItem('aws_instance', { monitoring: true }, { monitoring: false }),
  },
  'decommissioned-out-of-band': {
    match: removedItem('aws_lb', { tags: { lifecycle: 'decommissioning' } }),
    miss: removedItem('aws_lb', { tags: { lifecycle: 'active' } }),
  },
  'unmanaged-snapshot': {
    match: addedItem('aws_db_snapshot', { encrypted: true }),
    miss: addedItem('aws_ebs_volume', { encrypted: true }),
  },
  'unattached-public-ip': {
    match: addedItem('aws_eip', { public_ip: '203.0.113.40', association_id: null }),
    miss: addedItem('aws_eip', { public_ip: '203.0.113.40', association_id: 'eipassoc-demo' }),
  },
  'configuration-drift': {
    match: changedItem('aws_lb', { idle_timeout: 60 }, { idle_timeout: 300 }),
    miss: addedItem('aws_lb', { idle_timeout: 60 }),
  },
  'tags-only': {
    match: changedItem('aws_vpc', { tags: { owner: 'net' } }, { tags: { owner: 'platform' } }),
    miss: changedItem(
      'aws_vpc',
      { tags: { owner: 'net' }, enable_dns_hostnames: true },
      { tags: { owner: 'platform' }, enable_dns_hostnames: false },
    ),
  },
  'volatile-metadata-only': {
    match: changedItem(
      'aws_lambda_function',
      { last_modified: 't1', etag: 'a' },
      { last_modified: 't2', etag: 'b' },
    ),
    miss: changedItem(
      'aws_lambda_function',
      { last_modified: 't1', timeout: 30 },
      { last_modified: 't2', timeout: 60 },
    ),
  },
};

describe('rule catalog', () => {
  it.each(RULES.map((rule) => [rule.id, rule] as const))(
    '%s matches its case and rejects the near-miss',
    (id, rule) => {
      const testCase = CASES[id];
      if (!testCase) throw new Error(`Missing test case for rule "${id}"`);
      expect(ruleMatches(rule, testCase.match)).toBe(true);
      expect(ruleMatches(rule, testCase.miss)).toBe(false);
    },
  );

  it('has a test case for every rule and no stale cases', () => {
    expect(Object.keys(CASES).sort()).toEqual(RULES.map((rule) => rule.id).sort());
  });

  it('uses unique kebab-case ids', () => {
    const idsSeen = RULES.map((rule) => rule.id);
    expect(new Set(idsSeen).size).toBe(idsSeen.length);
    for (const id of idsSeen) expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it('documents every rule with complete sentences', () => {
    for (const rule of RULES) {
      expect(rule.title.length, rule.id).toBeGreaterThan(5);
      for (const text of [rule.why, rule.likelyCause, rule.rationale]) {
        expect(text, rule.id).toMatch(/^[A-Z].*\.$/s);
      }
    }
  });

  it('uses known severities and actions', () => {
    for (const rule of RULES) {
      expect(SEVERITIES, rule.id).toContain(rule.severity);
      expect(ACTION_IDS, rule.id).toContain(rule.action);
    }
  });

  it('lists rules from most to least severe', () => {
    for (let index = 1; index < RULES.length; index += 1) {
      const previous = RULES[index - 1];
      const current = RULES[index];
      if (previous && current)
        expect(compareSeverity(previous.severity, current.severity)).toBeLessThanOrEqual(0);
    }
  });

  it('only uses change conditions on rules for changed items', () => {
    for (const rule of RULES.filter((candidate) => candidate.changes)) {
      expect(rule.kinds, rule.id).toEqual(['changed']);
    }
  });

  it('has exactly one unconditional fallback per drift kind', () => {
    const fallbacks = RULES.filter((rule) => rule.fallback);
    expect(fallbacks.flatMap((rule) => rule.kinds).sort()).toEqual(['added', 'changed', 'removed']);
    for (const rule of fallbacks) {
      expect(rule.when, rule.id).toBeUndefined();
      expect(rule.changes, rule.id).toBeUndefined();
      expect(rule.types, rule.id).toBeUndefined();
    }
  });

  it('only references valid path patterns and regular expressions', () => {
    for (const rule of RULES) {
      expect(() => ruleFields(rule), rule.id).not.toThrow();
      for (const pattern of ruleFields(rule))
        expect(compilePattern(pattern.source).tokens.length).toBeGreaterThan(0);
    }
  });
});
