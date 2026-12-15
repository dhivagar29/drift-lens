import { VOLATILE_FIELDS } from '../volatile';
import type { Condition } from './conditions';
import type { Rule } from './types';

/* Building blocks. They only assemble plain data, so every rule below stays declarative. */

const INTERNET_SOURCE: Condition = {
  any: [
    { path: 'cidr_blocks.*', equals: '0.0.0.0/0' },
    { path: 'ipv6_cidr_blocks.*', equals: '::/0' },
  ],
};

/** A security-group rule that admits all traffic or a port range covering any of `ports`. */
const coversAnyPort = (ports: readonly number[]): Condition => ({
  any: [
    { path: 'protocol', equals: '-1' },
    ...ports.map((port): Condition => ({
      all: [
        { path: 'from_port', atMost: port },
        { path: 'to_port', atLeast: port },
      ],
    })),
  ],
});

const internetIngressOn = (ports: readonly number[]): Condition => ({
  path: 'ingress.*',
  some: { all: [INTERNET_SOURCE, coversAnyPort(ports)] },
});

/** An `Allow` statement, at any depth, that satisfies `extra`. */
const allowStatement = (extra: Condition): Condition => ({
  path: '**.statements.*',
  some: { all: [{ path: 'effect', equals: 'Allow' }, extra] },
});

export const ADMIN_PORTS: readonly number[] = [22, 3389];
export const DATABASE_PORTS: readonly number[] = [1433, 3306, 5432, 6379, 27017];
export const STATEFUL_TYPES: readonly string[] = [
  'aws_s3_bucket',
  'aws_db_instance',
  'aws_dynamodb_table',
  'aws_ebs_volume',
  'aws_kms_key',
];
const IAM_TYPES: readonly string[] = ['aws_iam_policy', 'aws_iam_role'];
const DECOMMISSIONING: Condition = { path: 'tags.lifecycle', equals: 'decommissioning' };

/**
 * The rule catalog, in priority order: when two matching rules share a severity, the one
 * listed first becomes the item's primary finding. Every rule is covered by unit tests.
 */
export const RULES: readonly Rule[] = [
  // Critical
  {
    id: 'public-bucket-acl',
    title: 'Bucket ACL grants public access',
    severity: 'critical',
    kinds: ['added', 'changed'],
    types: ['aws_s3_bucket'],
    when: { path: 'acl', oneOf: ['public-read', 'public-read-write', 'authenticated-read'] },
    why: 'Anyone on the internet can list or read objects in this bucket. Public ACLs are one of the most common causes of cloud data exposure.',
    likelyCause: 'The ACL was changed in the console to share files quickly, skipping code review.',
    action: 'revert-live',
    rationale:
      'The exposure is happening right now. Restore the private ACL first, then share data with pre-signed URLs or a reviewed policy change.',
  },
  {
    id: 'public-bucket-policy',
    title: 'Bucket policy allows anonymous access',
    severity: 'critical',
    kinds: ['added', 'changed'],
    types: ['aws_s3_bucket'],
    when: {
      path: 'policy.statements.*',
      some: {
        all: [
          { path: 'effect', equals: 'Allow' },
          { path: 'principals.*', equals: '*' },
        ],
      },
    },
    why: 'A statement with a wildcard principal grants access to every account and to anonymous callers, whatever the ACL says.',
    likelyCause: 'A policy was pasted from an example or widened while debugging access.',
    action: 'revert-live',
    rationale:
      'Remove the wildcard statement live. If access is genuinely needed, add a scoped principal in code where it gets reviewed.',
  },
  {
    id: 'admin-port-open',
    title: 'Remote admin port open to the internet',
    severity: 'critical',
    kinds: ['added', 'changed'],
    types: ['aws_security_group'],
    when: internetIngressOn(ADMIN_PORTS),
    why: 'SSH or RDP reachable from anywhere is scanned and brute-forced within minutes of exposure.',
    likelyCause: 'A temporary rule was added from the console to debug a host and never removed.',
    action: 'revert-live',
    rationale:
      'Close the rule now. If access is still needed, use a bastion or session manager, or a narrow CIDR declared in code.',
  },
  {
    id: 'database-port-open',
    title: 'Database port open to the internet',
    severity: 'critical',
    kinds: ['added', 'changed'],
    types: ['aws_security_group'],
    when: internetIngressOn(DATABASE_PORTS),
    why: 'Database engines exposed to the internet invite credential stuffing and exploitation of unpatched engine flaws.',
    likelyCause:
      'Opened so a laptop or third-party tool could connect directly during troubleshooting.',
    action: 'revert-live',
    rationale:
      'Revert immediately; databases should only accept traffic from application security groups declared in code.',
  },
  {
    id: 'iam-admin-wildcard',
    title: 'Policy grants full admin (*:*)',
    severity: 'critical',
    kinds: ['added', 'changed'],
    types: IAM_TYPES,
    when: allowStatement({
      all: [
        { path: 'actions.*', equals: '*' },
        { path: 'resources.*', equals: '*' },
      ],
    }),
    why: 'Any action on any resource turns a leaked credential or compromised workload into a full account takeover.',
    likelyCause: 'Permissions were broadened to unblock a failing deployment during an incident.',
    action: 'revert-live',
    rationale:
      'Least privilege is a hard control. Revert, then add the one missing permission in code, with review.',
  },
  {
    id: 'stateful-resource-deleted',
    title: 'Stateful resource deleted out-of-band',
    severity: 'critical',
    kinds: ['removed'],
    types: STATEFUL_TYPES,
    why: 'This resource held data. Re-applying the desired state would recreate it empty, hiding the data loss instead of fixing it.',
    likelyCause: 'Deleted by hand during a cleanup or decommission, outside the pipeline.',
    action: 'investigate',
    rationale:
      'Find out whether a final snapshot or backup exists and whether the deletion was intended before choosing between restoring and removing it from code.',
  },
  {
    id: 'kms-key-disabled',
    title: 'Encryption key disabled or pending deletion',
    severity: 'critical',
    kinds: ['changed'],
    types: ['aws_kms_key'],
    when: { path: 'key_state', oneOf: ['PendingDeletion', 'Disabled'] },
    why: 'Every snapshot, volume and object encrypted with this key becomes permanently unreadable once deletion completes.',
    likelyCause: 'Scheduled for deletion during a cleanup without checking what depends on it.',
    action: 'revert-live',
    rationale:
      'Deletion can still be cancelled during the waiting period. Cancel it now; retire the key through code only once nothing depends on it.',
  },

  // High
  {
    id: 'bucket-public-access-block-off',
    title: 'Public access block disabled',
    severity: 'high',
    kinds: ['added', 'changed'],
    types: ['aws_s3_bucket'],
    when: { path: 'public_access_block.*', equals: false },
    why: 'The guardrail that blocks public ACLs and policies is off, so a single misclick can expose the bucket.',
    likelyCause: 'Turned off to allow a public ACL or policy change.',
    action: 'revert-live',
    rationale:
      'Re-enable all four settings. Content that must be public belongs behind a CDN with origin access, declared in code.',
  },
  {
    id: 'bucket-encryption-disabled',
    title: 'Default bucket encryption disabled',
    severity: 'high',
    kinds: ['added', 'changed'],
    types: ['aws_s3_bucket'],
    when: { not: { path: 'server_side_encryption.enabled', equals: true } },
    why: 'New objects are stored unencrypted, which breaks the encryption-at-rest baseline and most compliance controls.',
    likelyCause: 'Bucket created or edited by hand without the standard encryption settings.',
    action: 'revert-live',
    rationale:
      'Encryption at rest is a baseline control: restore it live rather than codifying the regression.',
  },
  {
    id: 'storage-encryption-disabled',
    title: 'Storage encryption disabled',
    severity: 'high',
    kinds: ['added', 'changed'],
    types: ['aws_db_instance', 'aws_db_snapshot', 'aws_ebs_volume'],
    when: {
      any: [
        { path: 'storage_encrypted', equals: false },
        { path: 'encrypted', equals: false },
      ],
    },
    why: 'Unencrypted volumes and databases expose data through snapshots, copies and decommissioned hardware.',
    likelyCause: 'Created by hand or from an old unencrypted snapshot.',
    action: 'revert-live',
    rationale:
      'Replace it with an encrypted copy and delete the unencrypted one. Encryption cannot be switched on in place.',
  },
  {
    id: 'deletion-protection-off',
    title: 'Deletion protection disabled',
    severity: 'high',
    kinds: ['changed'],
    when: { path: 'deletion_protection', equals: false },
    why: 'The last safeguard against accidental deletion of a critical resource is gone.',
    likelyCause: 'Disabled ahead of a manual deletion or replacement.',
    action: 'revert-live',
    rationale:
      'Turn protection back on; deletions of protected resources should go through a reviewed code change.',
  },
  {
    id: 'audit-logging-disabled',
    title: 'Access logging disabled',
    severity: 'high',
    kinds: ['changed'],
    types: ['aws_s3_bucket', 'aws_lb'],
    when: {
      not: {
        any: [
          { path: 'logging.enabled', equals: true },
          { path: 'access_logs.enabled', equals: true },
        ],
      },
    },
    why: 'Without access logs there is no record of who read or changed data, which blinds incident response.',
    likelyCause:
      'Logging was turned off to cut cost or noise, or as a side effect of a console edit.',
    action: 'revert-live',
    rationale:
      'Restore logging now; any period without logs is a permanent gap in the audit trail.',
  },
  {
    id: 'iam-service-wildcard',
    title: 'Policy grants service-wide wildcard actions',
    severity: 'high',
    kinds: ['added', 'changed'],
    types: IAM_TYPES,
    when: allowStatement({ path: 'actions.*', matches: '^[a-z0-9-]+:\\*$' }),
    why: 'Actions such as s3:* include destructive and permission-changing operations nobody intended to grant.',
    likelyCause:
      'Broadened during troubleshooting because the exact missing permission was unclear.',
    action: 'revert-live',
    rationale: 'Revert to the reviewed action list, then add the specific missing action in code.',
  },
  {
    id: 'unmanaged-public-instance',
    title: 'Unmanaged instance with a public IP',
    severity: 'high',
    kinds: ['added'],
    types: ['aws_instance'],
    when: { path: 'public_ip', exists: true },
    why: 'A reachable host created outside the pipeline has no reviewed security group, patching or owner.',
    likelyCause: 'Launched by hand as a debugging or jump host during an incident.',
    action: 'revert-live',
    rationale:
      'Snapshot it if you need it for forensics, then terminate it. If the workload is real, launch a codified replacement.',
  },
  {
    id: 'dns-record-removed',
    title: 'DNS record deleted',
    severity: 'high',
    kinds: ['removed'],
    types: ['aws_route53_record'],
    when: { not: DECOMMISSIONING },
    why: 'Clients resolving this name now fail. Nothing marked the record for retirement, so the deletion looks accidental.',
    likelyCause:
      'Removed by a cleanup script or console edit that matched more records than intended.',
    action: 'revert-live',
    rationale:
      'Restore the record by re-applying the desired state. If the name really is being retired, remove it in code instead.',
  },
  {
    id: 'object-expiration-shortened',
    title: 'Lifecycle rule expires objects within 30 days',
    severity: 'high',
    kinds: ['changed'],
    types: ['aws_s3_bucket'],
    when: {
      path: 'lifecycle_rules.*',
      some: {
        all: [
          { path: 'enabled', equals: true },
          { path: 'expiration_days', below: 30 },
        ],
      },
    },
    why: 'Objects will be deleted permanently on the next lifecycle run. For an archive, that is silent and irreversible data loss.',
    likelyCause: 'Retention shortened by hand to empty a bucket ahead of its deletion.',
    action: 'revert-live',
    rationale:
      'Restore the reviewed retention before the next lifecycle run; nothing can bring expired objects back.',
  },

  // Medium
  {
    id: 'internet-ingress',
    title: 'Ingress opened to the internet',
    severity: 'medium',
    kinds: ['added', 'changed'],
    types: ['aws_security_group'],
    when: { path: 'ingress.*', some: INTERNET_SOURCE },
    why: 'Every port open to the world widens the attack surface. Even HTTPS exposure should be deliberate and sit behind a load balancer.',
    likelyCause: 'A rule was widened to 0.0.0.0/0 while debugging connectivity.',
    action: 'revert-live',
    rationale:
      'Revert unless the exposure was planned; if it was, declare it in code with an owner.',
  },
  {
    id: 'imdsv1-enabled',
    title: 'Instance allows IMDSv1',
    severity: 'medium',
    kinds: ['added', 'changed'],
    types: ['aws_instance'],
    when: { path: 'metadata_options.http_tokens', equals: 'optional' },
    why: 'The token-less metadata service lets server-side request forgery steal instance credentials.',
    likelyCause: 'Launched from an old template, or changed for a legacy agent.',
    action: 'revert-live',
    rationale: 'Require IMDSv2 tokens; current agents and SDKs support them.',
  },
  {
    id: 'backup-retention-low',
    title: 'Backup retention below 7 days',
    severity: 'medium',
    kinds: ['changed'],
    types: ['aws_db_instance'],
    when: { path: 'backup_retention_period', below: 7 },
    why: 'Point-in-time recovery now reaches back less than a week, which is often too short to notice corruption.',
    likelyCause: 'Retention lowered to cut storage cost or speed up a maintenance task.',
    action: 'revert-live',
    rationale: 'Restore the reviewed retention; backups that were never taken cannot be recovered.',
  },
  {
    id: 'log-retention-short',
    title: 'Log retention below 90 days',
    severity: 'medium',
    kinds: ['changed'],
    types: ['aws_cloudwatch_log_group'],
    when: { path: 'retention_in_days', below: 90 },
    why: 'Incident investigations and audits routinely need 90 days of history; expired logs are gone for good.',
    likelyCause: 'Retention cut by hand to reduce cost after a noisy incident.',
    action: 'revert-live',
    rationale:
      'Restore the retention period; reduce volume by filtering what is logged, not by deleting history.',
  },
  {
    id: 'key-rotation-disabled',
    title: 'Automatic key rotation disabled',
    severity: 'medium',
    kinds: ['changed'],
    types: ['aws_kms_key'],
    when: { path: 'enable_key_rotation', equals: false },
    why: 'Without rotation, a single key version protects data indefinitely and widens the impact of any key compromise.',
    likelyCause: 'Rotation turned off while debugging a decryption failure.',
    action: 'revert-live',
    rationale: 'Re-enable rotation; it is transparent to callers and costs nothing operationally.',
  },
  {
    id: 'versioning-suspended',
    title: 'Bucket versioning suspended',
    severity: 'medium',
    kinds: ['changed'],
    types: ['aws_s3_bucket'],
    when: { path: 'versioning.enabled', equals: false },
    why: 'Overwritten or deleted objects can no longer be recovered, removing the main defence against accidental or malicious deletes.',
    likelyCause: 'Suspended to save storage cost or before emptying the bucket.',
    action: 'revert-live',
    rationale: 'Resume versioning; manage cost with lifecycle rules for old versions instead.',
  },
  {
    id: 'dns-target-changed',
    title: 'DNS record repointed',
    severity: 'medium',
    kinds: ['changed'],
    types: ['aws_route53_record'],
    changes: { anyIn: ['records', 'alias', 'record_type'] },
    why: 'Traffic for this name goes somewhere the code does not describe. If the new target is not yours, it is a hijack or takeover risk.',
    likelyCause: 'Repointed by hand to bypass a failing component during an incident.',
    action: 'investigate',
    rationale:
      'Confirm the new target is owned and intended, then either codify it or roll back to the reviewed target.',
  },
  {
    id: 'unmanaged-resource',
    title: 'Unmanaged resource',
    severity: 'medium',
    kinds: ['added'],
    fallback: true,
    why: 'Resources created outside code have no review trail, owner or cost allocation, and future changes and audits will miss them.',
    likelyCause: 'Created by hand in the console, or by a script outside the pipeline.',
    action: 'reconcile-code',
    rationale:
      'Import it into code with an owner if it is needed; otherwise delete it so it stops accruing cost and risk.',
  },
  {
    id: 'managed-resource-missing',
    title: 'Managed resource missing',
    severity: 'medium',
    kinds: ['removed'],
    fallback: true,
    why: 'Dependants may be failing, and the next apply will silently recreate the resource.',
    likelyCause: 'Deleted by hand, or by automation outside the pipeline.',
    action: 'revert-live',
    rationale:
      'Re-apply the desired state to restore it. If the deletion was intended, remove it from code so the next apply does not bring it back.',
  },

  // Low
  {
    id: 'capacity-changed',
    title: 'Capacity or sizing changed',
    severity: 'low',
    kinds: ['changed'],
    types: ['aws_instance', 'aws_autoscaling_group', 'aws_lambda_function', 'aws_db_instance'],
    changes: {
      anyIn: [
        'instance_type',
        'instance_class',
        'desired_capacity',
        'min_size',
        'max_size',
        'memory_size',
        'timeout',
        'allocated_storage',
      ],
    },
    why: 'A sizing fix made live will be reverted by the next apply, possibly in the middle of the incident it fixed. It also shifts cost.',
    likelyCause: 'Scaled up from the console in response to load or an incident.',
    action: 'reconcile-code',
    rationale:
      'The change is probably intentional and safe to keep. Codify it so the next apply does not undo it.',
  },
  {
    id: 'decommissioned-out-of-band',
    title: 'Decommissioned outside code',
    severity: 'low',
    kinds: ['removed'],
    when: DECOMMISSIONING,
    why: 'The resource was already marked for retirement, so its absence is expected. But code still declares it, and the next apply would bring it back.',
    likelyCause: 'The decommission runbook was run by hand before the code change merged.',
    action: 'reconcile-code',
    rationale:
      'Finish the decommission in code: delete the declaration so desired state matches reality.',
  },
  {
    id: 'unmanaged-snapshot',
    title: 'Unmanaged database snapshot',
    severity: 'low',
    kinds: ['added'],
    types: ['aws_db_snapshot'],
    why: 'Manual snapshots are often the only copy of retired data, yet nothing tracks their retention, cost or the key that encrypts them.',
    likelyCause: 'Taken by hand as a final backup before a deletion.',
    action: 'reconcile-code',
    rationale:
      'Keep it, but import it into code with an owner and an explicit retention period so it is neither lost nor kept forever.',
  },
  {
    id: 'unattached-public-ip',
    title: 'Unattached public IP',
    severity: 'low',
    kinds: ['added'],
    types: ['aws_eip'],
    when: { path: 'association_id', exists: false },
    why: 'Idle public IPs cost money, and DNS records that still point at a released address can be taken over by whoever gets it next.',
    likelyCause: 'Left behind after the instance or load balancer it served was deleted.',
    action: 'revert-live',
    rationale:
      'Check that no DNS record points at it, then release it. If it is reserved on purpose, declare it in code.',
  },
  {
    id: 'configuration-drift',
    title: 'Unclassified configuration drift',
    severity: 'low',
    kinds: ['changed'],
    fallback: true,
    why: 'Live configuration differs from code. No risk rule matched, but the next apply will overwrite the change.',
    likelyCause: 'A routine tweak made in the console instead of in code.',
    action: 'reconcile-code',
    rationale:
      'Most unclassified drift is an intended tweak. Review it, then codify it so code stays the source of truth.',
  },

  // Info
  {
    id: 'tags-only',
    title: 'Tag-only drift',
    severity: 'info',
    kinds: ['changed'],
    changes: { allIn: ['tags'] },
    why: 'Tags drive cost allocation, ownership and automation. Drift here carries little risk but makes reports and policies unreliable.',
    likelyCause: 'Tags edited in the console, or by a tagging tool outside the pipeline.',
    action: 'reconcile-code',
    rationale:
      'If the new tags are right, codify them; otherwise re-apply to restore the reviewed values.',
  },
  {
    id: 'volatile-metadata-only',
    title: 'Volatile metadata only',
    severity: 'info',
    kinds: ['changed'],
    changes: { allIn: VOLATILE_FIELDS },
    why: 'Fields like last_modified and etag change on every write. They do not indicate configuration drift.',
    likelyCause: 'Normal activity: objects written, functions deployed, scans repeated.',
    action: 'acknowledge',
    rationale:
      'Nothing to change on either side. Keep these fields on the ignore list so they cannot bury real drift.',
  },
];
