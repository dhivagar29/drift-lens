import type { JsonValue } from './json';

const INLINE_LIMIT = 48;

export interface FormattedValue {
  text: string;
  /** True when the text spans several lines and should be shown as a block. */
  block: boolean;
}

/**
 * Renders a JSON value for the diff view: strings keep their quotes so `"true"` and `true`
 * stay distinguishable; short objects and arrays stay inline, long ones are pretty-printed.
 */
export function formatValue(value: JsonValue): FormattedValue {
  if (value === null || typeof value !== 'object')
    return { text: JSON.stringify(value), block: false };
  const inline = JSON.stringify(value);
  if (inline.length <= INLINE_LIMIT) return { text: inline, block: false };
  return { text: JSON.stringify(value, null, 2), block: true };
}

const TIMESTAMP = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** "13 Nov 2026, 09:00 UTC", independent of the viewer's locale and time zone. */
export function formatTimestamp(iso: string): string {
  return `${TIMESTAMP.format(new Date(iso))} UTC`;
}

/** "1 resource", "3 resources". */
export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}
