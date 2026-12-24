# Design principles

Drift Lens is a review tool: people read it closely, often under time pressure, and decide
what to do about each item. The design favours legibility, predictable structure and
signals that survive any colour vision, theme or screen size.

## Accessibility

The target is **WCAG 2.2 AA**, treated as a requirement rather than a polish step.

- **Semantic structure**: banner, main, search and contentinfo landmarks; labelled regions
  for the resource list and details; one `h1` (the scenario title) and a logical heading
  outline; skip links to the main content and the resource list.
- **Keyboard first**: everything is reachable with Tab. The resource list is an ARIA
  `listbox` with roving `tabindex` (arrows, Home, End; Enter or Space opens details).
  Single-key shortcuts are documented in a dialog, never fire while typing, with modifiers
  or with a dialog open, and can be switched off (WCAG 2.1.4).
- **Focus is always visible and always goes somewhere sensible**: a 3px high-contrast ring;
  opening details moves focus to the resource heading; dialogs are native modal `<dialog>`
  elements (inert background, Escape closes) that return focus to where it came from.
- **Status messages** are announced through polite live regions: the result count, marking
  reviewed, copying a link, switching scenario (WCAG 4.1.3).
- **Motion** is short and is disabled entirely under `prefers-reduced-motion`.
- **Forced colours**: basic `forced-colors` styles keep borders and the selected row visible.
- **Targets**: primary controls are 40 to 44px tall; nothing is smaller than 24px (WCAG 2.5.8).
- **Typography**: Atkinson Hyperlegible Next and Mono (designed for low-vision legibility)
  for text and code, Instrument Serif for display headings only. All fonts are self-hosted.

How it is checked: axe-core in the component tests (default view, shortcuts dialog, mobile
drawer), ESLint `jsx-a11y` in strict mode, token-level contrast tests
(`src/styles/contrast.test.ts`), and the headless browser check (`npm run verify:ui`), which
runs axe-core with all default rules, including colour contrast, against the real build in
both themes and with the mobile drawer open.

## Responsiveness

- **Mobile first, from 360px.** Below 64rem the layout is a single column and resource
  details open in a full-screen drawer (a modal `<dialog>`); the filters collapse behind a
  disclosure.
- **Two columns from 64rem**: the list and a sticky detail panel side by side; on wide
  layouts the first visible item is shown when nothing is selected.
- **No horizontal scrolling** at any supported width (WCAG 1.4.10). Long JSON values wrap.
- The same components serve both layouts; the breakpoint is a single media query
  (`(min-width: 64rem)`) shared by CSS and `App.tsx`.

## Theming (light and dark)

- Colours are **design tokens** in `src/styles/tokens.css`, each a `light-dark()` pair, so
  every component gets both themes from one definition.
- The theme **follows the operating system** (`prefers-color-scheme`) until the user picks
  one with the header toggle (or `t`); the choice is stored in `localStorage` and applied as
  `data-theme` on the root element. A small inline script in `index.html` applies a saved
  choice before first paint so the page never flashes the wrong theme.
- `<meta name="color-scheme" content="light dark">` and per-scheme `theme-color` keep
  browser chrome and native controls consistent.
- Both themes are held to the same contrast targets: 4.5:1 for text, 3:1 for UI components,
  focus indicators and meaningful graphics.

## The severity colour system

Severity is the most important signal in the app, so it is **never carried by colour
alone**. Every severity mark combines three cues:

| Severity | Shape           | Colour token     | Text label |
| -------- | --------------- | ---------------- | ---------- |
| Critical | Octagon         | `--sev-critical` | "Critical" |
| High     | Triangle        | `--sev-high`     | "High"     |
| Medium   | Diamond         | `--sev-medium`   | "Medium"   |
| Low      | Circle          | `--sev-low`      | "Low"      |
| Info     | Outlined circle | `--sev-info`     | "Info"     |

- Each severity also has a `-soft` background token for tinted surfaces (finding cards) and
  a `-glyph` token for the symbol drawn on the solid mark.
- The palette runs from crimson through orange and amber to green and grey, and was checked
  for colour-vision-deficiency separation; the shapes make it unambiguous regardless.
- The same rule applies elsewhere: drift kinds use glyphs (+, −, ~, =) plus labels; filter
  chips are real checkboxes with a visible tick; switches move their thumb; the selected row
  gets an outline as well as a tint.

### Known exception: light-mode medium amber

The light-theme **medium** severity amber (`#d4aa00`) reaches only **about 2.1:1** against
the card surface as a graphic, below the 3:1 target for meaningful graphics. This is a
documented, deliberate exception (`SEVERITY_MARK_EXCEPTIONS` in
`src/styles/contrast.test.ts`), accepted because the mark is **always paired with its
diamond shape and the "Medium" text label**, so no information depends on perceiving the
amber. The dark theme meets 3:1. Any change that shows the amber without its shape and
label, or uses it for text, must fix the contrast instead.

## Known limits

- axe cannot measure contrast in jsdom; the token test covers defined pairings, not every
  composition. In a real browser axe reports some contrast checks as "needs review" (it
  cannot decide them, for example over the decorative background), not as violations.
- Screen reader behaviour is verified through the accessibility tree in tests, not with a
  manual pass on every screen reader and browser combination.
- There are no pixel-level visual regression tests; the headless check saves screenshots for
  a human to look at.
