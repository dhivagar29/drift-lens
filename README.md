<p align="center">
  <img src="docs/logo.svg" width="72" height="72" alt="" />
</p>

<h1 align="center">Drift Lens</h1>

<p align="center">
  An interactive lab for reviewing <strong>infrastructure drift</strong>: compare the state your code declares with what is actually running, see what changed down to the field, and get a reasoned, severity-ranked recommendation for every difference.
</p>

<p align="center">
  <a href="https://github.com/dhivagar29/drift-lens/actions/workflows/ci.yml"><img src="https://github.com/dhivagar29/drift-lens/actions/workflows/ci.yml/badge.svg" alt="CI status" /></a>
</p>

> [!IMPORTANT]
> **All data in this project is synthetic.** Every resource, the AWS-style account id `123456789012`, the IP addresses (private RFC 1918 and documentation RFC 5737 ranges), the `example.com` / `example.net` / `example.org` domains and every name in the scenarios is invented. Nothing here describes real infrastructure, people or organisations, and there are no credentials of any kind. A test enforces this (see [Testing](#testing)).

![Drift Lens on a wide screen: scenario brief, drift summary, filters, the severity-sorted resource list and the detail panel](docs/screenshots/desktop.png)

<p align="center">
  <img src="docs/screenshots/mobile.png" width="360" alt="Drift Lens on a phone-sized screen with the layout stacked in a single column" />
</p>

## Why

Drift happens whenever live infrastructure stops matching its definition in code: a console hotfix during an incident, a "temporary" firewall rule, a decommission done by hand. Raw diffs are noisy and say nothing about _risk_ or _what to do next_. Drift Lens turns a desired/actual comparison into a review queue:

- **What changed**, precisely: added, removed and changed resources with nested field paths and before/after values.
- **Why it matters**, from explicit, documented rules: public access, open admin ports, disabled encryption, deleted stateful resources and more.
- **What to do**: revert the live change, reconcile it in code, investigate first, or acknowledge it, each with a short rationale.

It is a static, backend-free web app built as a portfolio piece, with the diff and rule engines written as framework-free, fully tested TypeScript.

## Features

- **Diff engine** (`src/lib/diff.ts`): classifies resources as added, removed, changed or unchanged; nested objects, identity-matched and set-like arrays, explicit `null` handling, ignore patterns for volatile fields, deterministic output.
- **Review context** (`src/lib/rules/`): 32 declarative rules assign severity (critical, high, medium, low, info), explain why the drift matters and its likely cause, and suggest an action with a rationale. Field changes are linked to the findings that inspect them.
- **Summary dashboard**: a severity-weighted drift score (0 to 100) with bands, counts by drift kind and by severity, and review progress.
- **Triage tools**: filter by drift kind, severity and resource type; free-text search across names, fields and findings; sort by severity, kind, name or type in either direction; hide reviewed items.
- **Detail view**: the primary finding, the suggested action, other findings, and a field-level desired-versus-actual diff (or the full attribute list for added and removed resources).
- **Four scenarios**: _Console hotfix sprawl_, _Public bucket incident_, _Decommission gone wrong_ and _Clean baseline_, each with a short guided tour.
- **Shareable state**: scenario, filters, sort and selection live in the URL hash; a "Copy link" button copies the current view.
- **Review marks**: mark items as reviewed (kept in `localStorage`), track progress, hide reviewed items.
- **Keyboard first**: full keyboard operation, a listbox with arrow-key navigation, documented single-key shortcuts that can be switched off.
- **Responsive**: from a 360px phone (details open in a full-screen drawer) to wide desktops (list and sticky detail panel side by side).
- **Light and dark themes** that follow the operating system, with a toggle that remembers the choice.
- **Accessible** by design and by test: see [Accessibility](#accessibility).

## Quick start

Requires Node.js 22 (see `.nvmrc`) and npm.

```sh
npm ci            # install exact dependency versions from package-lock.json
npm run dev       # start the dev server (http://localhost:5173)
npm run build     # typecheck and build to dist/
npm run preview   # serve the production build locally
```

Quality checks:

```sh
npm test               # run all unit, component and accessibility tests once
npm run test:watch     # re-run tests on change
npm run test:coverage  # tests with a V8 coverage report in coverage/
npm run typecheck      # TypeScript project references, no emit
npm run lint           # ESLint (type-aware, React hooks, jsx-a11y strict)
npm run format:check   # Prettier
```

The build uses a relative base (`base: './'`), so `dist/` can be served from any static host or sub-path.

## Demo walkthrough

1. **Console hotfix sprawl** (the default). The drift score reads _86, Severe_. The list is sorted by severity, so the two critical items lead: `hotfix-admin-access`, an unmanaged IAM policy granting `*` on `*`, and `demo-app-sg`, where a debug rule opened SSH to `0.0.0.0/0`. Select `demo-app-sg`: the field diff shows the added `ingress[name=ssh-debug]` element, marked _Related to Remote admin port open to the internet_, and the suggested action is to revert the live change.
2. Still in this scenario, select `demo-api-1` or `demo-api-asg`. These are scale-ups made during the incident; the rules rate them _low_ and suggest **reconciling in code** instead, because a re-apply would undo a deliberate fix. Type `retention` in the search box to find the two retention cuts (logs and database backups).
3. Switch to **Public bucket incident** (press `]` or use the scenario picker). `example-reports-bucket` was made public: one critical and two high findings, each linked to the exact fields. Compare `example-static-site`: it is public too, but by design (the desired state already says so), so the only finding is its tag change. Rules only fire when the drift _introduced_ the risk. Filter **Drift kind** to _Added_ to find the unmanaged `example-share-tmp` bucket with an anonymous-read policy.
4. Switch to **Decommission gone wrong** and sort by **Drift kind**. Six resources are missing, but they need different responses: the load balancer, security group and `reports.example.com` were tagged for decommissioning, so the advice is to finish the job in code; the database and DynamoDB table held data, so the advice is to investigate first. `status.example.com` was never part of the decommission, so it should be restored. Then open `legacy-reports-key`: the KMS key is pending deletion while the final database snapshot (an added, unmanaged resource) is still encrypted with it.
5. Switch to **Clean baseline**: no drift, score 0. Turn on **Show volatile fields** in the filters and four resources appear with _info_-level "Volatile metadata only" drift (`last_modified`, `etag`, `updated_at`), which is the noise the default ignore list suppresses.
6. Try the review workflow: press `r` to mark the selected item as reviewed, `j`/`k` to move through the list, enable **Hide reviewed**, then copy a link to the view and open it in a new tab. Press `?` for the full shortcut list.

## How it works

### Architecture

```mermaid
flowchart LR
  subgraph data["Synthetic data (src/data)"]
    json["Scenario JSON<br/>desired + actual snapshots"]
  end
  subgraph lib["Framework-free TypeScript (src/lib)"]
    parse["parseScenario<br/>validation"]
    diff["diffResources<br/>added / removed / changed / unchanged"]
    rules["assessItem<br/>declarative rule catalog"]
    summary["summarize<br/>counts and drift score"]
    query["queryItems<br/>filter, search, sort"]
    hash["viewState<br/>URL hash codec"]
  end
  subgraph ui["React UI (src/app, src/components)"]
    app["App and hooks"]
  end
  storage[("localStorage<br/>theme, review marks,<br/>shortcut preference")]

  json --> parse --> diff --> rules --> summary --> app
  rules --> query --> app
  hash <--> app
  app <--> storage
```

Everything under `src/lib` is pure TypeScript with no React or DOM dependencies, so it can be unit-tested directly and reused elsewhere (for example in a CLI). The React layer only wires state, rendering and browser APIs.

### The diff algorithm

`diffResources(desired, actual, options)` indexes both snapshots by **address** (`type.id`, for example `aws_s3_bucket.example-reports-bucket`), rejecting duplicate addresses, and classifies every address in the union:

| Kind        | Meaning                                                        |
| ----------- | -------------------------------------------------------------- |
| `added`     | Only in the actual state: created out-of-band, unmanaged.      |
| `removed`   | Only in the desired state: deleted or missing in the live env. |
| `changed`   | In both, with at least one field-level difference.             |
| `unchanged` | In both and equal, once ignored fields are excluded.           |

For resources in both states, `diffValues` walks the two attribute trees together and emits `FieldChange`s (`added`, `removed` or `changed` with a path and `before`/`after` values):

- **Objects** are compared key by key over the sorted union of keys, so key order never matters and output order is stable.
- **Arrays** use the first strategy that applies:
  1. paths listed in `orderedArrays` are compared **by position**;
  2. if every element on both sides is an object with a unique **identity key** (`id`, `name`, `key` or `sid`, tried in order), elements are **matched by identity**, so reordering security-group rules or policy statements is not drift and paths read like `ingress[name=ssh].cidr_blocks`;
  3. arrays of scalars are compared as **multisets**, because most infrastructure lists (CIDR blocks, subnet ids, IAM actions) are sets: reordering is ignored, duplicates are counted, and additions or removals are reported at their own index;
  4. anything else (mixed or unidentifiable elements) is compared **by position**.
- **`null` and missing fields** are the same "no value" by default (as in most IaC tools): `null` to missing is not drift, `null` to a value is `added` (keeping `before: null`). Pass `nullEqualsAbsent: false` to treat `null` as a value of its own.
- A whole subtree that appears or disappears is reported as **one change** with the full value, not one change per leaf.
- **Ignore patterns** skip fields and whole subtrees. Patterns are dot-separated: a literal matches an object key, `*` matches any one segment (including array elements) and `**` matches any depth. The app ignores the volatile fields `**.last_modified`, `**.etag` and `**.updated_at` by default; the **Show volatile fields** switch turns that off.
- Output is **deterministic**: items are sorted by address and changes follow the sorted traversal, so shuffling the inputs gives identical results (this is tested).

### Severity rules and review context

Rules are plain data (`src/lib/rules/catalog.ts`) evaluated by a small interpreter (`src/lib/rules/conditions.ts`). A condition selects values by path pattern and tests them (`equals`, `oneOf`, `exists`, `matches`, `below`, `atMost`, `atLeast`), combines with `all`, `any` and `not`, and can correlate fields inside one array element with `some`. For example, "SSH or RDP open to the internet" is _some_ ingress rule whose CIDR is `0.0.0.0/0` (or `::/0`) _and_ whose port range covers 22 or 3389.

How a rule's state condition is evaluated depends on the drift kind:

- **added**: against the actual (live) attributes;
- **removed**: against the desired attributes (what was lost);
- **changed**: it must hold in the actual state **and not** in the desired state. Rules flag drift that _introduced_ a risk; reviewed, intentional configuration (a public website bucket, say) is never re-flagged.

Rules can also test the changed fields themselves (`changes.anyIn`, `changes.allIn`), which is how "tag-only drift" and "volatile metadata only" are recognised. All matching rules become findings, ordered by severity and then catalog order; the first is the primary finding. **Fallback** rules (one per drift kind) apply only when nothing else matched. Every rule has a unit test with a matching case and a near miss.

| Severity | Rule                                                 | Applies to                                     | Suggested action  |
| -------- | ---------------------------------------------------- | ---------------------------------------------- | ----------------- |
| Critical | Bucket ACL grants public access                      | S3 bucket · added, changed                     | Revert live       |
| Critical | Bucket policy allows anonymous access                | S3 bucket · added, changed                     | Revert live       |
| Critical | Remote admin port (22, 3389) open to the internet    | Security group · added, changed                | Revert live       |
| Critical | Database port open to the internet                   | Security group · added, changed                | Revert live       |
| Critical | Policy grants full admin (`*` on `*`)                | IAM policy or role · added, changed            | Revert live       |
| Critical | Stateful resource deleted out-of-band                | S3, RDS, DynamoDB, EBS, KMS · removed          | Investigate first |
| Critical | Encryption key disabled or pending deletion          | KMS key · changed                              | Revert live       |
| High     | Public access block disabled                         | S3 bucket · added, changed                     | Revert live       |
| High     | Default bucket encryption disabled                   | S3 bucket · added, changed                     | Revert live       |
| High     | Storage encryption disabled                          | RDS database or snapshot, EBS · added, changed | Revert live       |
| High     | Deletion protection disabled                         | Any · changed                                  | Revert live       |
| High     | Access logging disabled                              | S3 bucket, load balancer · changed             | Revert live       |
| High     | Policy grants service-wide wildcard actions (`s3:*`) | IAM policy or role · added, changed            | Revert live       |
| High     | Unmanaged instance with a public IP                  | EC2 instance · added                           | Revert live       |
| High     | DNS record deleted (not marked for retirement)       | DNS record · removed                           | Revert live       |
| High     | Lifecycle rule expires objects within 30 days        | S3 bucket · changed                            | Revert live       |
| Medium   | Ingress opened to the internet                       | Security group · added, changed                | Revert live       |
| Medium   | Instance allows IMDSv1                               | EC2 instance · added, changed                  | Revert live       |
| Medium   | Backup retention below 7 days                        | RDS database · changed                         | Revert live       |
| Medium   | Log retention below 90 days                          | Log group · changed                            | Revert live       |
| Medium   | Automatic key rotation disabled                      | KMS key · changed                              | Revert live       |
| Medium   | Bucket versioning suspended                          | S3 bucket · changed                            | Revert live       |
| Medium   | DNS record repointed                                 | DNS record · changed                           | Investigate first |
| Medium   | Unmanaged resource _(fallback)_                      | Any · added                                    | Reconcile in code |
| Medium   | Managed resource missing _(fallback)_                | Any · removed                                  | Revert live       |
| Low      | Capacity or sizing changed                           | EC2, Auto Scaling, Lambda, RDS · changed       | Reconcile in code |
| Low      | Decommissioned outside code (`lifecycle` tag)        | Any · removed                                  | Reconcile in code |
| Low      | Unmanaged database snapshot                          | RDS snapshot · added                           | Reconcile in code |
| Low      | Unattached public IP                                 | Elastic IP · added                             | Revert live       |
| Low      | Unclassified configuration drift _(fallback)_        | Any · changed                                  | Reconcile in code |
| Info     | Tag-only drift                                       | Any · changed                                  | Reconcile in code |
| Info     | Volatile metadata only                               | Any · changed                                  | Acknowledge       |

Each finding also carries **why it matters** and the **likely cause**; the detail view shows them for the primary finding and behind a disclosure for the others. Field changes are linked to the findings that inspect them ("Related to …"), including whole added elements that contain a flagged field.

**Drift score.** Each drifted resource adds the weight of its severity (critical 25, high 10, medium 4, low 1, info 0); the total is capped at 100. Bands: _In sync_ (no drift), _Low_ (below 25), _Elevated_ (25 to 49), _High_ (50 to 74) and _Severe_ (75 and above). A single critical item is enough to leave the low band. Review marks track progress but do not change the score.

## Data model

A scenario is a JSON document with two snapshots. `parseScenario` validates untrusted input (identifier formats, ISO 8601 UTC timestamps, 12-digit account ids, region names, resource shape, duplicate addresses) and reports every problem with its location.

```ts
interface Scenario {
  id: string; // kebab-case, e.g. "public-bucket-incident"
  title: string;
  summary: string;
  tour: string[]; // "what to look for" hints shown in the brief
  desired: Snapshot; // what code declares
  actual: Snapshot; // what a live scan found
}

interface Snapshot {
  label: string; // e.g. "IaC desired state · main @ 4f2c1a9"
  capturedAt: string; // ISO 8601 UTC
  account: string; // 12 digits; always the synthetic 123456789012 here
  region: string; // e.g. "us-east-1"
  resources: Resource[];
}

interface Resource {
  type: string; // snake_case, e.g. "aws_security_group"
  id: string; // unique per type; address = `${type}.${id}`
  attributes: JsonObject; // any JSON; compared by the diff engine
}
```

An abbreviated resource from the _Console hotfix sprawl_ scenario:

```json
{
  "type": "aws_security_group",
  "id": "demo-app-sg",
  "attributes": {
    "vpc_id": "demo-vpc",
    "ingress": [
      {
        "name": "http-from-alb",
        "protocol": "tcp",
        "from_port": 8080,
        "to_port": 8080,
        "cidr_blocks": ["10.20.101.0/24"]
      }
    ],
    "tags": { "environment": "production", "managed_by": "iac" }
  }
}
```

Attribute names follow a normalised, AWS-style shape (snake_case, nested objects, arrays of objects with an identity key) rather than any provider's exact schema.

## Accessibility

The target is WCAG 2.2 AA.

What is in place:

- **Structure**: banner, main, search and contentinfo landmarks, labelled regions for the resource list and details, one `h1` (the scenario) and a logical heading outline, and two skip links (main content, resource list).
- **Keyboard**: everything is reachable with Tab. The resource list is an ARIA `listbox` with roving `tabindex`; arrow keys, Home and End move the selection and Enter or Space opens the details. Single-key shortcuts are documented in a dialog and can be switched off (WCAG 2.1.4); they never fire while typing, with modifier keys or while a dialog is open.
- **Focus**: a 3px, high-contrast focus ring everywhere; opening details moves focus to the resource heading; the drawer and the shortcuts dialog are native modal `<dialog>` elements (inert background, Escape to close) that return focus to where it came from.
- **Status messages**: the result count is a polite live region, and actions such as marking an item reviewed, copying a link or switching scenario are announced (WCAG 4.1.3).
- **Never colour alone**: severity uses a distinct icon shape (octagon, triangle, diamond, circle, outlined circle) plus a text label; drift kinds use glyphs (+, −, ~, =) plus labels; filter chips are real checkboxes with a visible tick; switches move their thumb; the selected row gets an outline as well as a tint.
- **Contrast**: colours are design tokens defined as `light-dark()` pairs; `src/styles/contrast.test.ts` computes WCAG ratios for every text, control and focus pairing in both themes (4.5:1 for text, 3:1 for UI). The severity palette was also checked for colour-vision-deficiency separation.
- **Motion**: entrance and state transitions are short and disabled entirely under `prefers-reduced-motion`.
- **Reflow and targets**: the layout is a single column on phones (360px and up) and grows to two columns at 1024px; primary controls are 40 to 44px tall and no target is smaller than 24px (WCAG 2.5.8). Basic `forced-colors` styles keep borders and the selected row visible.
- **Automated checks**: axe-core runs in the component tests (default view, shortcuts dialog open, mobile drawer open) with zero violations, and ESLint runs `jsx-a11y` in strict mode.

Known limits:

- axe cannot measure colour contrast in jsdom; the token-level contrast test covers the defined pairings, but not every possible composition (for example text over the decorative dot grid, which sits behind solid cards).
- The light-theme _medium_ severity amber reaches only about 2.1:1 against the card surface as a graphic. It is never the only cue (shape and text label always accompany it), and the dark theme meets 3:1.
- Screen reader behaviour was verified through the accessibility tree in tests, not with a manual pass on each screen reader and browser combination.
- There are no visual regression (screenshot) tests; layout and theming are covered by review rather than automation.
- Long JSON values in the field diff wrap rather than scroll; very large documents would need a dedicated viewer.

## Testing

```sh
npm test
```

Vitest runs all tests in jsdom:

- **Diff engine** (`src/lib/diff.test.ts`, `src/lib/path.test.ts`): added, removed, changed and unchanged resources; nested objects; identity-matched, multiset and positional arrays; ordered-array overrides; `null` versus missing in both modes; type changes; ignore patterns with `*` and `**`; duplicate addresses; deterministic output for shuffled input.
- **Rules** (`src/lib/rules/*.test.ts`): every condition operator, the "introduced drift" semantics, fallbacks, finding order and related-field links, plus a table-driven test giving every catalog rule a matching case and a near miss, and catalog consistency checks.
- **Scenario data** (`src/data/scenarios.test.ts`): every file parses and matches its id; every resource type has a label; each scenario keeps its expected drift profile; and a **synthetic data guard** fails on secret-shaped strings (access keys, tokens, private keys, JWTs), credential-like attribute names, any account id other than `123456789012`, public IPv4 addresses outside the RFC 5737 documentation ranges, non-documentation IPv6, non-example domains and email addresses.
- **Pipeline and helpers**: validation, summary and score bands, filtering, search, sorting, URL hash round-trips and formatting.
- **UI** (`src/App.test.tsx`, `src/app/*.test.ts*`): filtering, search, selection and the detail diff, listbox keyboard navigation, review marks, scenario switching, hash restore, theme, copy link, shortcuts (including turning them off), the mobile drawer and filter disclosure, and axe-core accessibility checks.
- **Design tokens** (`src/styles/contrast.test.ts`): WCAG contrast for every token pairing in both themes.

## Project structure

```
.
├── .github/workflows/ci.yml   # typecheck, lint, format check, test, build
├── .claude/skills/verify/     # Claude Code skill: full verification run
├── docs/                      # principles docs, logo and README screenshots
├── public/favicon.svg
├── scripts/verify-ui.js       # headless Chrome check of the served build
├── src/
│   ├── lib/                   # framework-free core
│   │   ├── diff.ts            # snapshot and value diffing
│   │   ├── path.ts            # field paths and path patterns (*, **)
│   │   ├── json.ts            # JSON model and structural equality
│   │   ├── rules/             # condition DSL, rule catalog, assessment
│   │   ├── snapshot.ts        # scenario and snapshot types, validation
│   │   ├── analysis.ts        # pipeline: diff, assess, summarise, score
│   │   ├── query.ts           # filtering, search and sorting
│   │   ├── viewState.ts       # URL hash encoding of the view
│   │   ├── vocabulary.ts      # labels for kinds, severities, actions, types
│   │   ├── volatile.ts        # default ignore list
│   │   └── format.ts          # display formatting
│   ├── data/                  # synthetic scenarios (JSON) and loader
│   ├── app/                   # React state: reducer, URL sync, preferences, shortcuts
│   ├── components/            # UI components
│   ├── styles/                # design tokens, base and component styles
│   ├── test/                  # test setup, jsdom shims, axe helper, builders
│   ├── App.tsx
│   └── main.tsx
├── index.html
├── vite.config.ts             # Vite and Vitest configuration (base: './')
└── eslint.config.js
```

## Tech stack and decisions

- **Vite 8, React 19, TypeScript 6** (strict, `noUncheckedIndexedAccess`). TypeScript 6 rather than 7 because `typescript-eslint` does not support TypeScript 7 yet.
- **Plain CSS** with custom-property design tokens and `light-dark()`; no CSS framework.
- **Fonts**: Atkinson Hyperlegible Next and Mono (designed by the Braille Institute for legibility) and Instrument Serif for display headings, self-hosted via Fontsource.
- **Testing**: Vitest, Testing Library, user-event and axe-core.
- **Linting**: ESLint 10 with type-checked `typescript-eslint` rules, React Hooks and `jsx-a11y` (strict); `package.json` overrides `eslint-plugin-jsx-a11y`'s ESLint peer range because the plugin works with ESLint 10 but has not widened its declared range yet.
- No backend, no analytics, no external requests at runtime.

## Verification and principles

- **End-to-end check**: the [`verify` skill](.claude/skills/verify/SKILL.md) runs the CI steps, serves the build with `vite preview` and runs `npm run verify:ui`, a headless Chrome check (page load, scenario switcher, detail panel and mobile drawer, console errors, axe-core in both themes) that needs no extra dependencies. Screenshots go to the git-ignored `verify-output/`.
- [Product principles](docs/PRODUCT.md): who it is for, the review workflow, non-goals and the synthetic-data rule.
- [Design principles](docs/DESIGN.md): accessibility, responsiveness, theming and the severity colour system.
- [Security and threat model](docs/SECURITY.md) (draft): assets, trust boundaries, mitigations in place and known gaps.

## License

[MIT](LICENSE) © 2026 Dhivagar Kamaraj
