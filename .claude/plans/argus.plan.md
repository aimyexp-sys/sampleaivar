# Plan: Argus — Autonomous QA Agent

**Source:** `docs/HLD.md`, `Aivar_BRD.pdf`
**Complexity:** Medium-High (~24h team-of-4 hackathon pace)

## Summary
Build a working demo: an agent that drives a browser through a scripted flow, survives a
live-edited selector via multi-signal healing (logged, confidence-scored), catches ≥2 categories
of design/UX deviation, spends part of its run on agent-chosen exploration, and produces a
trustworthy QA report. Greenfield project — no existing code to mirror.

## Stack
TypeScript/Node 20, npm workspaces, `playwright` (core), `@anthropic-ai/sdk` (vision), `@axe-core/playwright`,
`pixelmatch`+`pngjs`, hand-rolled dHash via `sharp`, JSON-file repository store, Markdown/HTML report renderer.
Target app: a small self-built storefront harness (not a fork of an external repo) — full control
of markup for the live break/heal demo.

## Files to Create
```
argus/
├── package.json, .env.example, README.md
├── app/                    # storefront harness (Express + vanilla HTML/JS)
├── design-reference/style-spec.yaml
└── agent/src/
    ├── cli.ts, config.ts, types.ts
    ├── perception/{capture,axSnapshot}.ts
    ├── fingerprint/{store,hash}.ts
    ├── healing/{signals,resolve,thresholds}.ts
    ├── design/{reference,deterministic,semantic,compare}.ts
    ├── orchestrator/{loop,tools,plannerPrompt,explore}.ts
    ├── report/{events,renderMarkdown,renderHtml}.ts
    └── flows/checkout.flow.json
```

## Tasks (phase order — dependency-driven, not team-parallel since this is a solo build)

### Phase 0 — Repo + contracts
- npm workspaces root; `agent/` and `app/` packages; `types.ts` locked first (4 interfaces from HLD §5).
- **Validate:** `npm install` clean; `npx playwright install` succeeds.

### Phase 1 — Target app + perception + baseline execution
- Storefront harness: products → cart → coupon → shipping → payment confirmation.
- `perception/capture.ts` (DOM/styles/screenshots), `axSnapshot.ts` (AX tree).
- `flows/checkout.flow.json`; `cli.ts` runs it with single-selector locate, dumps to `reports/`.
- **Validate:** headless run completes, produces screenshots + AX snapshots.

### Phase 2 — Fingerprint store + healing engine
- `fingerprint/store.ts` (JSON repository), `hash.ts` (dHash).
- `healing/signals.ts` (5 scorers), `resolve.ts` (cache-first, ensemble fallback), `thresholds.ts` (0.85/0.60 bands).
- **Validate:** unit tests on signals with synthetic before/after DOM fixtures; manually rename a
  class in `app/`, rerun, confirm heal log format matches HLD §2 example.

### Phase 3 — Design intelligence
- `design/reference.ts` (parse `style-spec.yaml`), `deterministic.ts` (axe-core + pixelmatch),
  `semantic.ts` (Claude vision prompt → typed findings), `compare.ts` (merge tracks).
- **Validate:** run against unmodified app (near-zero findings) and a deliberately mis-styled
  build (≥2 categories surfaced).

### Phase 4 — Orchestrator + autonomy
- `orchestrator/tools.ts` (wraps Phase 1-3 as tool-call functions), `plannerPrompt.ts`,
  `loop.ts` (ReAct loop), `explore.ts` (action budget).
- Wire escalation: `thresholds.ts` "escalate" or unclassifiable design finding → pause + review queue.
- **Validate:** one run produces ≥1 finding from the exploratory budget with its reason logged.

### Phase 5 — Reporting + rehearsal
- `report/events.ts` (single append-only writer), `renderMarkdown.ts`, `renderHtml.ts`.
- Full dry run: scripted flow → live break → heal → design deviations → exploratory finding → report.
- **Validate:** `npm run agent -- run flows/checkout.flow.json --report html` produces a
  standalone-readable report.

### Stretch (only after 0-5 are solid)
Cross-run learning, CI gate, root-cause hinting, multilingual pass — in that order.

## Risks
| Risk | Mitigation |
|---|---|
| Live selector-break demo flaky | Rehearse repeatedly; keep the exact class-rename scripted |
| LLM cost/latency mid-demo | Cache the semantic-track result for the rehearsed run |
| No `ANTHROPIC_API_KEY` set yet | Deterministic track (axe-core, pixel diff) and healing engine work standalone; semantic track and orchestrator LLM calls need the key to activate |

## Acceptance
- [ ] End-to-end scripted flow runs headless against the harness
- [ ] Live-broken selector heals with a logged, confidence-scored decision
- [ ] ≥2 design/UX deviation categories surfaced in one run
- [ ] ≥1 finding originates from agent-chosen exploration, not the script
- [ ] Generated report is readable standalone (expected/found/evidence/severity/confidence)
