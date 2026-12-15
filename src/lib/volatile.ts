/**
 * Fields that change on every write or scan without any configuration change.
 * They are ignored by default so they cannot bury real drift; the UI can show them.
 */
export const VOLATILE_FIELDS: readonly string[] = ['**.last_modified', '**.etag', '**.updated_at'];
