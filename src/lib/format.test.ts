import { describe, expect, it } from 'vitest';
import { formatTimestamp, formatValue, pluralize } from './format';

describe('formatValue', () => {
  it('quotes strings so they are not mistaken for other types', () => {
    expect(formatValue('true')).toEqual({ text: '"true"', block: false });
    expect(formatValue(true)).toEqual({ text: 'true', block: false });
    expect(formatValue(null)).toEqual({ text: 'null', block: false });
    expect(formatValue(443)).toEqual({ text: '443', block: false });
  });

  it('keeps short structures inline', () => {
    expect(formatValue(['0.0.0.0/0'])).toEqual({ text: '["0.0.0.0/0"]', block: false });
    expect(formatValue({ enabled: true })).toEqual({ text: '{"enabled":true}', block: false });
  });

  it('pretty-prints long structures as blocks', () => {
    const value = { name: 'ssh-debug', protocol: 'tcp', from_port: 22, to_port: 22 };
    const formatted = formatValue(value);
    expect(formatted.block).toBe(true);
    expect(formatted.text).toBe(JSON.stringify(value, null, 2));
  });
});

describe('formatTimestamp', () => {
  it('renders UTC timestamps in a fixed, locale-independent format', () => {
    expect(formatTimestamp('2026-11-13T09:00:00Z')).toBe('13 Nov 2026, 09:00 UTC');
    expect(formatTimestamp('2026-12-01T23:59:00Z')).toBe('1 Dec 2026, 23:59 UTC');
  });
});

describe('pluralize', () => {
  it('chooses the singular only for one', () => {
    expect(pluralize(0, 'resource')).toBe('0 resources');
    expect(pluralize(1, 'resource')).toBe('1 resource');
    expect(pluralize(2, 'change')).toBe('2 changes');
    expect(pluralize(3, 'reviewed item', 'reviewed items')).toBe('3 reviewed items');
  });
});
