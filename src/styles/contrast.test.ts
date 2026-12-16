import { describe, expect, it } from 'vitest';
import tokens from './tokens.css?raw';

/**
 * jsdom cannot compute colour contrast, so axe skips it. This test reads the design tokens
 * and checks WCAG 2.x contrast ratios for every pairing the UI uses, in both themes.
 */
type Mode = 'light' | 'dark';

const palette: Record<Mode, Map<string, string>> = { light: new Map(), dark: new Map() };
for (const [, name, light, dark] of tokens.matchAll(
  /--([\w-]+):\s*light-dark\(\s*(#[0-9a-f]{6})\s*,\s*(#[0-9a-f]{6})\s*\)/gi,
)) {
  if (name && light && dark) {
    palette.light.set(name, light);
    palette.dark.set(name, dark);
  }
}

function channel(hex: string, offset: number): number {
  const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  return 0.2126 * channel(hex, 1) + 0.7152 * channel(hex, 3) + 0.0722 * channel(hex, 5);
}

function contrast(mode: Mode, foreground: string, background: string): number {
  const fg = palette[mode].get(foreground);
  const bg = palette[mode].get(background);
  if (!fg || !bg) throw new Error(`Unknown token: ${fg ? background : foreground}`);
  const [lighter, darker] = [luminance(fg), luminance(bg)].sort((a, b) => b - a) as [
    number,
    number,
  ];
  return (lighter + 0.05) / (darker + 0.05);
}

const SURFACES = ['color-page', 'color-surface', 'color-surface-raised', 'color-surface-sunken'];
const SEVERITIES = ['critical', 'high', 'medium', 'low', 'info'];

/** Text must reach 4.5:1 (WCAG 1.4.3). */
const TEXT_PAIRS: [string, string][] = [
  ...['color-ink', 'color-ink-2', 'color-ink-3'].flatMap((ink) =>
    [...SURFACES, 'color-accent-soft'].map((surface): [string, string] => [ink, surface]),
  ),
  ...['color-ink', 'color-ink-2'].flatMap((ink) =>
    ['color-desired-bg', 'color-actual-bg'].map((tint): [string, string] => [ink, tint]),
  ),
  ['color-desired-ink', 'color-desired-bg'],
  ['color-actual-ink', 'color-actual-bg'],
  ...['color-ink', 'color-ink-2'].flatMap((ink) =>
    SEVERITIES.map((severity): [string, string] => [ink, `sev-${severity}-soft`]),
  ),
  ['color-accent', 'color-page'],
  ['color-accent', 'color-surface'],
  ['color-accent', 'color-surface-raised'],
  ['color-on-accent', 'color-accent'],
  ['color-on-accent', 'color-accent-hover'],
];

/** Focus indicators, control borders and meaningful graphics need 3:1 (WCAG 1.4.11). */
const UI_PAIRS: [string, string][] = [
  ...[...SURFACES, 'color-accent-soft'].map((surface): [string, string] => [
    'color-focus',
    surface,
  ]),
  ...['color-page', 'color-surface', 'color-surface-raised'].map((surface): [string, string] => [
    'color-line-strong',
    surface,
  ]),
  ['color-accent', 'color-accent-soft'],
  ...SEVERITIES.map((severity): [string, string] => [`sev-${severity}-glyph`, `sev-${severity}`]),
];

/**
 * Severity marks against the card surface. Light-mode medium (amber) is the one documented
 * exception: it measures just over 2:1 and is never shown without its text label.
 */
const SEVERITY_MARK_EXCEPTIONS = new Set(['light:medium']);

describe('design token contrast', () => {
  it('parses both themes from tokens.css', () => {
    expect(palette.light.size).toBeGreaterThan(30);
    expect([...palette.dark.keys()]).toEqual([...palette.light.keys()]);
  });

  for (const mode of ['light', 'dark'] as const) {
    it.each(TEXT_PAIRS)(`${mode}: text %s on %s reaches 4.5:1`, (fg, bg) => {
      expect(contrast(mode, fg, bg)).toBeGreaterThanOrEqual(4.5);
    });

    it.each(UI_PAIRS)(`${mode}: %s against %s reaches 3:1`, (fg, bg) => {
      expect(contrast(mode, fg, bg)).toBeGreaterThanOrEqual(3);
    });

    it.each(SEVERITIES)(`${mode}: %s severity mark is legible on the card surface`, (severity) => {
      const ratio = contrast(mode, `sev-${severity}`, 'color-surface');
      const minimum = SEVERITY_MARK_EXCEPTIONS.has(`${mode}:${severity}`) ? 2 : 3;
      expect(ratio).toBeGreaterThanOrEqual(minimum);
    });
  }
});
