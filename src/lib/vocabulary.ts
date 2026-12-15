import type { ChangeOp, DriftKind } from './diff';
import type { ActionId, Severity } from './rules/types';

/** Human-facing names shared by the UI, search and the docs. */

export const KIND_LABELS: Record<DriftKind, string> = {
  added: 'Added',
  removed: 'Removed',
  changed: 'Changed',
  unchanged: 'In sync',
};

export const KIND_DESCRIPTIONS: Record<DriftKind, string> = {
  added: 'Live only · unmanaged',
  removed: 'Code only · missing live',
  changed: 'Fields differ',
  unchanged: 'Matches code',
};

export const SEVERITY_LABELS: Record<Severity, string> = {
  critical: 'Critical',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
  info: 'Info',
};

export const ACTION_LABELS: Record<ActionId, string> = {
  'revert-live': 'Revert the live change',
  'reconcile-code': 'Reconcile in code',
  investigate: 'Investigate first',
  acknowledge: 'Acknowledge, no change',
};

export const CHANGE_OP_LABELS: Record<ChangeOp, string> = {
  added: 'Added field',
  removed: 'Removed field',
  changed: 'Changed field',
};

const RESOURCE_TYPE_LABELS: Record<string, string> = {
  aws_autoscaling_group: 'Auto Scaling group',
  aws_cloudwatch_log_group: 'Log group',
  aws_db_instance: 'RDS database',
  aws_db_snapshot: 'RDS snapshot',
  aws_dynamodb_table: 'DynamoDB table',
  aws_ebs_volume: 'EBS volume',
  aws_eip: 'Elastic IP',
  aws_iam_policy: 'IAM policy',
  aws_iam_role: 'IAM role',
  aws_instance: 'EC2 instance',
  aws_kms_key: 'KMS key',
  aws_lambda_function: 'Lambda function',
  aws_lb: 'Load balancer',
  aws_route53_record: 'DNS record',
  aws_s3_bucket: 'S3 bucket',
  aws_security_group: 'Security group',
  aws_subnet: 'Subnet',
  aws_vpc: 'VPC',
};

/** A friendly name for a resource type, falling back to the raw type. */
export function resourceTypeLabel(type: string): string {
  return RESOURCE_TYPE_LABELS[type] ?? type;
}
