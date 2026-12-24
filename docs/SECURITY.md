# Security and threat model

Signed off by Elliot (CISO) on 24 Dec 2026 at commit e7b628c, with follow-ups listed under "Summary of gaps".

This is a threat model for Drift Lens as it exists in this repository: a static,
client-side React app with no backend, built by Vite and checked by GitHub Actions. Each
"in place" claim below was checked against the code at the time of writing; anything that
could not be checked from the repository is marked **not verified**.

## System overview

- **Runtime**: static HTML, CSS and JavaScript (`dist/`) served by any static host. The app
  makes no network requests at runtime: no API calls, analytics or third-party scripts;
  fonts are bundled from Fontsource packages. A code search of `src/` finds no `fetch`,
  dynamic `import()`, `eval`, `new Function`, `innerHTML` or `dangerouslySetInnerHTML`.
- **Data**: four synthetic scenario JSON files in `src/data/scenarios/`, imported at build
  time and validated by `parseScenario` when the bundle loads. There is no upload, paste or
  remote-load feature.
- **Browser state**: the URL hash (view state) and three `localStorage` keys
  (`drift-lens:theme`, `drift-lens:reviewed`, `drift-lens:shortcuts`). The only other
  browser API with side effects is `navigator.clipboard.writeText` for "Copy link".
- **Build and CI**: `npm ci` from `package-lock.json`, then typecheck, lint, format check,
  tests and build in `.github/workflows/ci.yml`.
- **Hosting**: The Vercel project `drift-lens` is connected to this GitHub repo with
  production branch `main`. Production is served at https://drift-lens-eta.vercel.app.
  Preview deployments require Vercel Authentication. The repository contains no
  `vercel.json` or other deploy configuration.

## Assets

| Asset                                   | Why it matters                                                                            |
| --------------------------------------- | ----------------------------------------------------------------------------------------- |
| Integrity of the served bundle          | Anyone who can change it can run script in every visitor's browser on the app's origin.   |
| Source repository and `main` branch     | The source of every build and deploy.                                                     |
| Dependency tree (`package-lock.json`)   | Third-party code runs at build time (install scripts, Vite plugins) and in the bundle.    |
| CI runner and its token                 | Runs untrusted pull-request code; the token's scope bounds the damage.                    |
| Vercel project and deploy credentials   | Control what is served on the production domain.                                          |
| Local secrets (`.env.local`, `.vercel`) | Developer-machine files that must never be committed.                                     |
| Users' browser state on the origin      | Review marks and preferences in `localStorage`; low value, but should not be corruptible. |
| Reputation / data hygiene               | The app must never ship real infrastructure data, names or credentials.                   |

There are no user accounts, personal data, credentials or server-side data to protect.

## Trust boundaries

1. **URL → app**: the hash is attacker-controlled (anyone can send a crafted link).
2. **`localStorage` → app**: readable and writable by any script on the same origin and by
   the user; treat as untrusted on read.
3. **Scenario JSON → app**: authored in the repo; trusted only as far as code review and
   the validation and data-guard tests go.
4. **npm registry → build**: dependencies and their install scripts.
5. **Pull request → CI runner**: code from forks runs in CI.
6. **Repository → Vercel → users**: the deploy pipeline and the host's response headers.

## Threats and mitigations

### XSS through URL hash state

Threat: a crafted link such as `#q=<img src=x onerror=…>` or `#item=…` injects markup or
script.

In place (verified in code):

- `parseViewHash` (`src/lib/viewState.ts`) parses the hash with `URLSearchParams` and falls
  back to defaults on anything malformed. `scenario` must be one of the bundled scenario
  ids; `kinds`, `severity` and `sort` are filtered against fixed allow-lists; `reviewed`,
  `volatile` and `order` are compared to fixed strings.
- The free-form values are `q`, `item` and `type`. `q` is only used as a controlled
  `<input>` value and for substring matching (`matchesQuery` uses `String.includes`, not a
  regular expression, so there is no ReDoS from search input). `item` is only compared
  against resource addresses to select one. `type` is only compared against resource types
  and used as a `<select>` value. None is rendered as HTML.
- All rendering goes through React's escaped text and attribute handling; there is no
  `dangerouslySetInnerHTML` or `innerHTML` in `src/`.
- Hash writes use `history.replaceState`, so the app does not navigate anywhere based on
  hash input.

### XSS or crashes through scenario data

Threat: malicious or malformed strings in scenario JSON (titles, tour hints, attribute
values) rendered into the page, or a pathological rule pattern.

In place (verified in code):

- Scenarios are compiled into the bundle; there is no runtime import, so changing them
  requires a commit that passes review and CI.
- `parseScenario` (`src/lib/snapshot.ts`) validates structure and formats (identifiers, ISO
  8601 UTC timestamps, 12-digit account ids, region names, duplicate addresses) and reports
  every problem.
- Attribute values are rendered as text inside `<code>` / `<pre>` via React, never as HTML.
- Regular expressions are compiled only from the static rule catalog
  (`src/lib/rules/catalog.ts`), not from scenario or user input.

Gap: if a data import feature is ever added, it needs size limits and a review of
rendering paths before shipping; current validation was written for trusted, bundled files.

### `localStorage` tampering

Threat: values written by the user, an extension or another script on the origin corrupt
state or inject content.

In place (verified in code):

- `src/app/storage.ts` wraps every access in `try`/`catch`, so disabled, full or sandboxed
  storage never breaks the app.
- The theme is accepted only if it is exactly `light` or `dark` (both in `usePreferences.ts`
  and the inline script in `index.html`); the shortcuts flag is compared to `'true'`; review
  marks are `JSON.parse`d inside `try`/`catch` and filtered to an array of strings, used only
  for set membership and never rendered.
- Nothing sensitive is stored.

### Supply chain and dependencies

Threat: a compromised or typosquatted npm package (or one of its install scripts) runs
during `npm ci` locally or in CI, or ships malicious code in the bundle.

In place (verified in repo):

- Five runtime dependencies: `react`, `react-dom` and three `@fontsource` font packages.
  Everything else is a dev dependency (Vite, TypeScript, ESLint, Vitest, Testing Library,
  axe-core, Prettier, jsdom and plugins).
- `package-lock.json` is committed and CI installs with `npm ci`, so builds use the exact
  locked versions and integrity hashes.
- The headless browser check (`scripts/verify-ui.js`) uses the system Chrome and Node
  built-ins rather than adding a browser-automation dependency. It is local verification
  tooling and is not shipped in the production bundle.
- One `overrides` entry (`eslint-plugin-jsx-a11y` peer range for ESLint) is documented in
  the README.

Gaps:

- No automated dependency update or vulnerability alerting configured in the repository
  (no Dependabot or Renovate config). Dependabot alerts and security updates are disabled
  (checked 24 Dec 2026).
- No `npm audit` (or equivalent) step in CI.
- Install scripts are not disabled (`npm ci --ignore-scripts` is not used); which
  dependencies run install scripts has **not been audited**.
- GitHub Actions are pinned to major-version tags (`actions/checkout@v5`,
  `actions/setup-node@v5`), not to commit SHAs.

### CI permissions

Threat: a malicious pull request abuses the CI token or cached state to push code, tamper
with releases or exfiltrate secrets.

In place (verified in `.github/workflows/ci.yml`):

- Workflow-level `permissions: contents: read`; no job raises it.
- Triggers are `push` to `main` and `pull_request` (not `pull_request_target`), so fork
  pull requests run without repository secrets and with a read-only token.
- `actions/checkout` uses `persist-credentials: false`, so the token is not left in the
  git config for later steps.
- The workflow references no secrets, has a 15-minute timeout and cancels superseded runs.
- The only cache is `actions/setup-node`'s npm download cache.

Branch protection: `main` has no branch protection or rulesets and auto-deploys to
production (checked 24 Dec 2026). Who can approve workflow runs from first-time
contributors is **not verified**.

### Vercel deploy

Threat: unauthorised deploys, exposed preview deployments, or missing security headers.

In place (verified in repo): `.gitignore` excludes `.vercel`, the Vercel CLI's local
project link, so it is not committed from a fresh clone. Nothing else about the deploy can
be verified from the repository.

Gaps:

- There is no `vercel.json`. Production sends HSTS only, with no Content-Security-Policy,
  `X-Content-Type-Options: nosniff`, `Referrer-Policy`, frame protection
  (`X-Frame-Options` / `frame-ancestors`) or `Permissions-Policy` (checked 24 Dec 2026).
- `index.html` contains no CSP `<meta>` tag. Its inline theme script would need a hash or
  nonce under a strict CSP.
- Preview deployments are behind Vercel sign-in (Vercel Authentication).
- Who can deploy, the Git integration scope and environment variables are **not
  verified**.

### Secrets

Threat: credentials committed to the repo, baked into the bundle, or leaked from CI.

In place (verified):

- The app reads no environment variables (`import.meta.env` is not used in `src/`), so
  nothing from `.env*` files is embedded in the bundle. Vite only exposes `VITE_`-prefixed
  variables, and only when referenced.
- `.gitignore` excludes `.env`, `.env.*` and `.vercel`.
- CI uses no secrets.
- `src/data/scenarios.test.ts` fails the build on secret-shaped strings (cloud access keys,
  tokens, private key blocks, JWTs, long base64 blobs) and credential-like attribute names
  in scenario data, and enforces the synthetic account id, IP ranges and domains.

Status: GitHub secret scanning and push protection are enabled (checked 24 Dec 2026), so
this is done. There is still no repository-wide secret scanning step in CI, but the data
guard on scenario files plus GitHub's scanning covers the repository.

## Summary of gaps (suggested follow-ups)

Follow-ups after merge. None of them block the merge.

1. Add a `vercel.json` with security headers (at least CSP, `X-Content-Type-Options: nosniff`,
   `Referrer-Policy`, frame protection and `Permissions-Policy`), using a hash for the
   inline theme script in `index.html`.
2. Add a ruleset on `main`: require a pull request and the CI check, and block force pushes
   and deletion. Today `main` has no branch protection or rulesets and auto-deploys to
   production.
3. Turn on Dependabot alerts and security updates.
4. Pin `actions/checkout` and `actions/setup-node` to commit SHAs.
5. Optionally add `npm audit` to CI.

Done: GitHub secret scanning and push protection are enabled.

Items 2 and 3 change repository settings and need the repository owner's approval.

## Out of scope

- Server-side threats (injection, authentication, authorisation, sessions, rate limiting):
  there is no server or API.
- Denial of service against the host or CDN.
- Compromise of a user's own browser, device or extensions, and physical access.
- Real cloud credentials and infrastructure: the app never touches any, and all data is
  synthetic.
- The correctness of the drift rules as security advice: they are illustrative review
  guidance, not a security control.
- Security of GitHub, npm and Vercel as platforms, beyond how this project configures them.
