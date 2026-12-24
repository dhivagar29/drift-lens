# Product principles

Drift Lens is an interactive lab for reviewing **infrastructure drift**: the gap between what
infrastructure-as-code declares (the _desired_ state) and what a live scan found (the
_actual_ state). It turns a raw diff into a severity-ranked review queue with a reasoned
recommendation for every difference.

It is a static, backend-free web app and a portfolio piece. Every byte of data in it is
synthetic.

## Who it is for

- **Platform, cloud and SRE engineers** who own infrastructure code and have to decide, item
  by item, whether to revert a live change or adopt it in code.
- **Security and change reviewers** who need to see quickly which drift _introduced_ risk
  (public access, open admin ports, disabled encryption, deleted stateful resources) and
  which is noise.
- **People learning drift review**: each scenario is a small guided case study with a
  "What to look for" tour.

## What the app does

1. **Diffs two snapshots** (`src/lib/diff.ts`): resources are matched by address
   (`type.id`) and classified as added, removed, changed or unchanged, with field-level
   paths and before/after values. Volatile metadata (`last_modified`, `etag`, `updated_at`)
   is ignored unless the reviewer asks to see it.
2. **Assesses each drifted resource** against 32 declarative rules (`src/lib/rules/`). A
   finding has a severity (critical, high, medium, low, info), why it matters, the likely
   cause and a suggested action: _revert the live change_, _reconcile in code_,
   _investigate first_ or _acknowledge_.
3. **Summarises the scenario** with a severity-weighted drift score (0 to 100) and bands,
   counts by kind and severity, and review progress.

## The review workflow

The interface is built around one loop, repeated until the queue is done:

1. **Pick a scenario** from the header (or `[` / `]`). Read the brief: the desired and
   actual sources, their capture times, the account and region, and the tour hints.
2. **Read the summary**: the drift score and the breakdown tell you how much is at stake.
3. **Triage the queue**: the list is sorted by severity by default. Narrow it with the drift
   kind, severity and resource type filters, free-text search across names, fields and
   findings, or a different sort.
4. **Open an item**: the detail view leads with the primary finding and the suggested action
   with its rationale, then other findings, then the field-level desired-versus-actual diff
   (or the full attribute list for added and removed resources). Field changes are linked to
   the findings that inspect them.
5. **Decide and mark it reviewed** (`r`). Marks are kept per scenario in the browser and can
   hide reviewed items so the queue shrinks.
6. **Share the view**: scenario, filters, sort and selection live in the URL hash; "Copy
   link" copies it so a colleague opens exactly the same view.

Principles behind that loop:

- **Risk the drift introduced, not risk that already existed.** For changed resources a rule
  must hold in the actual state and not in the desired state, so reviewed, intentional
  configuration (a public website bucket, say) is never re-flagged.
- **Every recommendation is explained.** No opaque scores: each finding states why it
  matters, the likely cause and why the suggested action fits. Rules are plain data with a
  unit test each.
- **Not all drift should be reverted.** An incident scale-up is better reconciled in code; a
  deleted database needs investigation before anything else. The suggested action reflects
  that.
- **Keyboard first and accessible.** The whole loop works from the keyboard and with
  assistive technology (see [DESIGN.md](DESIGN.md)).
- **Deterministic output.** The same inputs always give the same diff, findings and order,
  so a shared link means the same thing to everyone.

## Non-goals

- **No live cloud access.** Drift Lens does not connect to any cloud provider, scan
  infrastructure, read state files or call any API. It only compares the snapshots bundled
  with it.
- **No remediation.** It never applies, reverts or writes anything to infrastructure or
  code; it recommends.
- **No backend, accounts or collaboration server.** There is no login, no shared review
  state and no audit trail. Review marks and preferences live only in the browser's
  `localStorage`.
- **No data import (today).** Scenarios are JSON files compiled into the build. There is no
  upload or paste box; `parseScenario` validates them anyway so a future import would start
  from validated input.
- **Not a provider schema.** Attributes follow a normalised, AWS-style shape rather than any
  provider's exact schema, and the rule set is illustrative, not a complete or authoritative
  security benchmark or compliance control set.
- **No analytics or tracking**, and no external requests at runtime (fonts are self-hosted).

## Synthetic data only

All scenario content is invented, and must stay that way:

- one synthetic account id, `123456789012`;
- private RFC 1918 and documentation RFC 5737 IP ranges only;
- `example.com`, `example.net` and `example.org` domains only;
- invented resource, team and service names: no real companies, clients, employers, people
  or infrastructure;
- no credentials of any kind, real or fake-looking.

`src/data/scenarios.test.ts` enforces this: it fails on secret-shaped strings (access keys,
tokens, private key blocks, JWTs), credential-like attribute names, any other account id,
public IP addresses outside the documentation ranges, non-example domains and email
addresses. New scenarios must pass it, and the UI says "All data is synthetic" in the brief
and the footer.
