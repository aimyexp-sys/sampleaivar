> **Status: approved, not yet implemented.** This is a design for making Argus target-agnostic
> (see the open question it answers: "is the current implementation generic, will it work for
> another website?"). Today's code still only targets the Trailhead storefront under
> `agent/src/flows/`, `design-reference/`, and the hardcoded probes in
> `agent/src/orchestrator/explore.ts` — none of the migration below has been applied yet.

# Plan: Make Argus a Pluggable Multi-Site Framework

## Context

The user asked whether Argus's current implementation is generic enough to work against a
different website. A codebase audit found: the core IP — the healing engine
(`agent/src/healing/*`), perception layer (`agent/src/perception/*`), fingerprint store
(`agent/src/fingerprint/*`), and report renderers (`agent/src/report/*`) — is **already fully
generic and site-agnostic**. But the exploration probes (`agent/src/orchestrator/explore.ts`),
one design check (`checkLayoutOverlap` in `agent/src/design/deterministic.ts`), and the
flow/design-reference wiring (`agent/src/flows/checkout.flow.json`, `agent/src/cli.ts`) are
hardcoded to the Trailhead storefront built for this hackathon — selectors, fingerprint IDs, page
paths, and even business data (coupon codes) are inline in TypeScript rather than externalized.

The user chose the **full pluggable framework** option: Argus should be retargetable to a new
website purely by adding new data/config files — including a genuinely declarative
exploration-probe system, not just parameterizing today's four hardcoded probe functions. The
intended outcome is proof, not just design: a second target added with **zero changes under
`agent/src/`**.

## Directory layout

```
targets/
  trailhead/            (migrated from today's hardcoded locations)
    site.json  flow.json  style-spec.yaml  probes.json
  newsletter/           (new — proves genericity)
    site.json  flow.json  style-spec.yaml  probes.json
app/public/
  newsletter.html        (new — trivial email-signup page, app content not agent code)
.argus-state/
  trailhead/fingerprints.json     (moved — scoped per target, no cross-site collisions)
  newsletter/fingerprints.json    (created on first run)
```

`agent/src/flows/`, `design-reference/`, and the flat `.argus-state/fingerprints.json` retire once migrated.

## New schemas

**`targets/<name>/site.json` → `TargetProfile`** (`agent/src/target/profile.ts`, new):

```ts
export interface OverlapPair { a: string; b: string; reason?: string }

export interface TargetProfile {
  name: string;                 // must match the directory name
  baseUrl: string;               // e.g. "http://localhost:4000"
  flow: string;                   // relative path, e.g. "flow.json"
  designTokens: string;            // relative path, e.g. "style-spec.yaml"
  probes: string;                   // relative path, e.g. "probes.json"
  viewport?: { width: number; height: number };  // default 1280x800
  explorationBudget?: number;        // overrides config.explorationBudget if set
  overlapRatioThreshold?: number;     // default 0.3
  mustNotOverlap?: OverlapPair[];      // always-flag pairs (known-critical regions)
  allowedOverlaps?: OverlapPair[];      // suppress known-legitimate sibling overlaps
}
```

`loadTargetProfile(targetsRoot, name)` reads `site.json`, resolves `flow`/`designTokens`/`probes`
relative to the target dir — reusing the unchanged `loadDesignTokens()` for tokens and plain
`JSON.parse` for `flow`/`probes`, matching the existing bare-cast idiom already used for
`TestFlow` today (no new validation dependency — see Risks).

**`targets/<name>/probes.json` → `ProbeDefinition[]`** (`agent/src/target/probeTypes.ts`, new):

Four generic, parameterized probe *kinds* replace the four hardcoded functions in `explore.ts`:

```ts
export type ProbeKind = "form_input_variant" | "blocked_submission"
  | "viewport_resize_recheck" | "keyboard_reachability";

export interface FindingTemplate {
  category: Finding["category"]; severity: Finding["severity"];
  expectedTemplate: string; actualTemplate: string; confidence: number;
}

// form_input_variant: fill+submit an alternate value, assert readback text against a pattern
// blocked_submission: click, check whether navigation was blocked (url unchanged)
// viewport_resize_recheck: resize, navigate, rerun runDeterministicChecks — findings come
//   straight from that function's own Finding shape, no FindingTemplate needed
// keyboard_reachability: tab N times, check whether a target fingerprint receives focus
```

Each carries its own fields (fingerprint IDs, selector hints, paths, values, expected patterns) —
full shape in the design agent's output, ported near-verbatim from today's four functions.

**Anti-scripting-language decision:** the *condition* that decides whether a finding fires (regex
mismatch, still-on-same-URL, tab-count exhausted, overlap ratio) stays fixed TypeScript logic per
`kind`, never expressed in JSON. Only *parameters* to that fixed condition, and the finding's
text, are data — resolved by one small `renderTemplate()` helper, not a general templating engine.

## Probe executor (reuses existing pattern, doesn't replace it)

`agent/src/orchestrator/explore.ts` rewritten in place:
- Generalize the existing `clickViaFingerprint` into `stepViaFingerprint(page, store, flowId, runId, action, fingerprintId, selectorHint, params?)` — same body, parameterized action, still calling the unchanged `executeStep` from `tools.ts`.
- `EXPLORATION_POOL` constant deleted; `chooseExplorations(budget, pool)` takes the target's probe list as a parameter instead of a module constant — the Claude-ranking prompt shape is unchanged.
- `executeExploration` becomes `runProbe(page, probe, ctx)` — a `switch (probe.kind)` with four cases, each a near-literal port of today's four functions with hardcoded values replaced by `probe.*` fields.

## Generic layout-overlap detection

New file `agent/src/design/overlap.ts`; only `checkLayoutOverlap`'s body and
`runDeterministicChecks`'s signature change in `deterministic.ts` — `checkColorTokens`/`runAxeCheck` stay untouched.

**Algorithm** (one `page.evaluate` call):
1. Candidate set: visible elements that are interactive (`a,button,input,select,textarea,[role=button],[role=link],[tabindex]`) or content-bearing (direct text-node child) — excludes giant wrapper `<div>`s. Capped at 400 (protective; truncation emits one low-severity advisory finding).
2. Pairwise scan, skipping: ancestor/descendant pairs (icon-in-button, label-wrapping-input — zero config needed); `position: fixed`/`sticky` elements (intentional overlays — confirmed safe against the seeded regression, which uses `position: relative`, not fixed/sticky); pairs listed in `allowedOverlaps`.
3. Flag pairs whose bounding-box intersection ratio ≥ `overlapRatioThreshold` (default 0.3, filters border/subpixel noise) → `Finding{category:"layout", severity: ratio≥0.6?"high":"medium", confidence:0.85}`.
4. `mustNotOverlap` pairs are additionally always checked and flagged at `severity:"high", confidence:0.95` if overlapping — the opt-in emphasis mechanism for known-critical regions, in addition to (not instead of) the automatic scan.

## Files to modify

| File | Change |
|---|---|
| `agent/src/config.ts` | Add `configureTarget(baseUrl)` to set `config.appBaseUrl` per run (the config object is already a plain mutable object, not frozen — safe seam). |
| `agent/src/cli.ts` | Parse `--target <name>` (default `"trailhead"`); load its `TargetProfile`; call `configureTarget`; fingerprint store path becomes `.argus-state/<target>/fingerprints.json`; drop the hardcoded `design-reference/style-spec.yaml` path and the old flow-path positional arg. |
| `agent/src/orchestrator/loop.ts` | `runFlow` gains one `targetConfig: {probes, overlap, explorationBudget}` param, threaded into `chooseExplorations`, `runProbe`, `runDeterministicChecks`. |
| `agent/src/orchestrator/explore.ts` | Rewritten per above — no hardcoded pool/functions. |
| `agent/src/design/deterministic.ts` | `checkLayoutOverlap` → thin call into `overlap.ts`; `runDeterministicChecks` gains optional `OverlapConfig` param. |
| `README.md`, `docs/traceability.md` | Update run command to `npm run agent -- run --target trailhead` and path references to `targets/trailhead/`. |

## Files to create

- `agent/src/target/profile.ts`, `agent/src/target/probeTypes.ts`, `agent/src/design/overlap.ts`
- `targets/trailhead/{site.json, flow.json, style-spec.yaml, probes.json}` — migration of today's files, `probes.json` a field-for-field port of the current four functions
- `targets/newsletter/{site.json, flow.json, style-spec.yaml, probes.json}` — second target: email input + subscribe button (`data-action="subscribe"`, same delegation pattern as `cart.html`), its own primary color (`#B23A48` vs. Trailhead's `#0F6F76`), a 3-step flow, and probes of different kinds (`blocked_submission` on empty email, `keyboard_reachability` to the subscribe button)
- `app/public/newsletter.html` — the second target's page (app content, not agent code)

## Verification

**A. Trailhead regression (behavior unchanged):**
1. `npm test` (vitest, healing/* untouched) still passes.
2. `npm run agent -- run --target trailhead` completes; same 17 scripted steps, same fingerprint bootstrap, same 4 probe outcomes in the no-API-key fallback path.
3. Rerun with the seeded narrow-viewport CSS bug intact — generic `detectOverlaps` still flags `.price-summary`/`.btn-checkout` at mobile width with zero site-specific selector hardcoded in `deterministic.ts`, and near-zero findings at desktop width.
4. Repeat the README's live-selector-rename healing demo — healing still fires and logs identically, now against `.argus-state/trailhead/fingerprints.json`.

**B. Genericity proof (the actual point):**
1. Add only files under `targets/newsletter/` + `app/public/newsletter.html`.
2. `git diff --stat -- agent/src` between the two commits must show **no changes** — literal proof of zero-code-change retargeting.
3. `npm run agent -- run --target newsletter` runs end-to-end against its own flow/tokens/probes, writes to its own scoped fingerprint file, and flags a color-token mismatch if the page's actual color doesn't match its distinct spec (proves the design track is genuinely per-target data-driven).

**C. Overlap heuristic unit checks:** unmodified Trailhead (~0 findings) · seeded regression (1 finding) · synthetic icon-in-button fixture (0 — ancestor exclusion) · synthetic sticky-header-over-content fixture (0 — position exclusion) · an `allowedOverlaps`-listed pair (0 — explicit suppression).

## Risks / judgment calls

- **No runtime schema validation** on `site.json`/`probes.json` — consistent with this codebase's existing bare-cast idiom for `TestFlow`/`DesignTokens`; a malformed file fails at first use, not at load. Flagged, not blocking; zod is the natural follow-up if desired.
- **`keyboard_reachability` requires its target fingerprint ID to already be bootstrapped** by that target's own `flow.json` earlier in the same run — documented coupling, matching how the original probe already behaved, not solved with new bootstrap machinery.
- **`config.appBaseUrl` mutation is a process-global singleton** — fine for one-target-per-CLI-invocation; would need a request-scoped context only for concurrent multi-target runs (not a current requirement).
- **Migrating `.argus-state/fingerprints.json`**: `git mv` to `.argus-state/trailhead/` to preserve demonstrated heal history; if skipped, it simply re-bootstraps (healing already tolerates cold starts).
- **`reports/<runId>/` stays un-scoped by target** — out of requested scope; each run's `events.json` self-identifies its `flowId` already, so not ambiguous, just not folder-organized. Easy follow-up, not required now.
- **Overlap ratio threshold (0.3) and candidate cap (400) are heuristic constants** — exposed as an optional `overlapRatioThreshold` in `site.json`, defaulting sanely so no target must set it.

## Critical files for implementation

`agent/src/orchestrator/explore.ts` · `agent/src/design/deterministic.ts` · `agent/src/cli.ts` ·
`agent/src/target/profile.ts` (new) · `agent/src/design/overlap.ts` (new)
