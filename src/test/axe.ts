import axe from 'axe-core';

/**
 * Runs axe-core and returns readable violation summaries (empty when clean).
 * Colour contrast is checked separately against the design tokens (contrast.test.ts),
 * because jsdom has no layout or cascade for axe to measure.
 */
export async function axeViolations(context: Element = document.body): Promise<string[]> {
  const results = await axe.run(context, {
    rules: { 'color-contrast': { enabled: false } },
  });
  return results.violations.map(
    (violation) =>
      `${violation.id}: ${violation.help} -> ${violation.nodes
        .map((node) => node.target.join(' '))
        .join(', ')}`,
  );
}
