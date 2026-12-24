---
name: verify
description: Verify drift-lens end to end - clean install, typecheck, lint, format check, unit tests, production build, then a headless Chrome check of the served build (page load, scenario switcher, detail panel and mobile drawer, 390x844 viewport, console errors, axe-core). Use before committing or opening a PR, after changing UI, styles, dependencies or build config, or whenever asked to "verify", "check everything" or "make sure it works".
---

# Verify drift-lens

Run every step from the repository root, in order. Stop at the first failure, fix it, and
re-run from that step. Do not weaken checks (lint rules, axe rules, test assertions) to get
a pass; report what failed honestly.

## 1. Static checks, tests and build

| Step | Command                | Pass looks like                                           |
| ---- | ---------------------- | --------------------------------------------------------- |
| 1    | `npm ci`               | Exit 0; installs from `package-lock.json` without changes |
| 2    | `npm run typecheck`    | Exit 0, no output from `tsc -b`                           |
| 3    | `npm run lint`         | Exit 0, no ESLint problems                                |
| 4    | `npm run format:check` | `All matched files use Prettier code style!`              |
| 5    | `npm test`             | Vitest reports every test file and test passed            |
| 6    | `npm run build`        | Exit 0, `✓ built in …`, output in `dist/`                 |

These are the same steps as `.github/workflows/ci.yml`. If `format:check` fails on files you
changed, run `npx prettier --write <files>` and re-check.

## 2. Serve the production build

Start `vite preview` on a fixed port, in the background:

- In Claude Code, run `npm run preview -- --port 4173 --strictPort` with the Bash tool's
  `run_in_background: true`.
- In a plain shell:

  ```sh
  npx vite preview --port 4173 --strictPort > /tmp/drift-lens-preview.log 2>&1 &
  echo $! > /tmp/drift-lens-preview.pid
  ```

Pass: the log shows `Local: http://localhost:4173/`. `--strictPort` makes it fail instead
of silently moving to another port if 4173 is busy (stop the old server first).

## 3. Headless browser check

```sh
npm run verify:ui
# same as: node scripts/verify-ui.js --url http://localhost:4173/ --out verify-output
```

`scripts/verify-ui.js` launches the system Chrome (`/usr/bin/google-chrome --headless=new`,
override with `--chrome` or `CHROME_PATH`) with a throwaway profile and drives it over the
Chrome DevTools Protocol using Node 22's built-in `WebSocket` and `fetch`. It needs no
Playwright or Puppeteer. It checks:

1. **Desktop (1440x1000)**: the page loads, `document.title` contains "Drift Lens" and
   `h1#scenario-title` is rendered with resource options in the `role="listbox"`.
2. **Scenario switcher**: changing `#scenario-select` to _Public bucket incident_ updates the
   h1, the "Scenario 2 of 4" eyebrow and the URL hash (`#scenario=public-bucket-incident`).
3. **Detail panel**: a real mouse click on the second `[role=option]` marks it
   `aria-selected="true"`, shows it in `.detail-panel #detail-heading`, moves focus to that
   heading and adds `item=` to the hash.
4. **axe-core** (injected from `node_modules/axe-core/axe.min.js`, all default rules, none
   disabled) in the light theme and in the dark theme (`prefers-color-scheme: dark`).
5. **Mobile (390x844, touch)**: no horizontal overflow and no side panel; tapping the first
   option opens the `dialog.modal--drawer` with `#drawer-heading`; axe is clean with the
   drawer open; "Close details" closes it and returns focus to the option.
6. **No console errors, uncaught page errors or failed resource loads** during the session.

Screenshots and axe scans wait for CSS animations to finish first, so the drawer is captured
fully open.

Pass: ten `PASS` lines and a final `PASS  10/10 checks passed`, exit code 0. Any `FAIL` line
(with the reason and, for axe, the rule id, impact and selectors) makes it exit 1. If the
preview is not running it fails fast with `FAIL  app reachable at …`.

A `needs manual review: color-contrast` note is axe's "incomplete" result (it cannot decide
contrast for some text, for example over the decorative background); it is not a violation,
but mention it in your report. Token-level contrast is covered by `src/styles/contrast.test.ts`.

**Screenshots** go to `verify-output/` in the repository (git-ignored, Prettier-ignored):
`desktop.png` (full page), `desktop-dark.png`, `mobile.png` and `mobile-drawer.png`. Use
`--out <dir>` (or `VERIFY_UI_OUT`) to write elsewhere, for example
`--out /workspace/drift-lens-shots`. Look at them: a check can pass while the layout is
visibly broken. Never commit them.

## 4. Clean up

- Stop the preview server: stop the background Bash task (Claude Code), or
  `kill "$(cat /tmp/drift-lens-preview.pid)"`. If unsure, `pkill -f "vite preview"` stops
  every preview server; confirm the port is free with `ss -ltn | grep 4173` (no output).
- The script removes its temporary Chrome profile itself.
- `git status` must be clean apart from intended changes: `dist/` and `verify-output/` are
  ignored.

## Report

Summarise each step as pass or fail with the key line of output (test count, build size,
the ten browser checks, any axe "needs manual review" rules), plus the screenshot paths.
