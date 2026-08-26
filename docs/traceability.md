# Traceability — BRD to Design to Implementation

Maps every requirement in `Aivar_BRD.pdf` to where it's addressed in [`docs/HLD.md`](HLD.md) and,
where applicable, to the actual code. Status reflects what has been run and verified, not just
designed.

## Core Requirements (BRD §5 table)

| BRD Requirement | Design (HLD §) | Implementation | Status |
|---|---|---|---|
| **Test execution** — drive a real browser through ≥1 multi-step flow | §1 Perception Layer + Planner/Orchestrator; §6 Target App | `orchestrator/loop.ts`, `orchestrator/tools.ts`, `flows/checkout.flow.json` (17 scripted steps), `app/` harness | Verified — 21-step run (17 scripted + 4 exploratory) |
| **Element resilience** — >1 fallback signal; live break/heal demo | §2 Self-Healing: signals, scoring, escalation | `healing/signals.ts` (5 signals), `healing/resolve.ts` | Verified live — healed twice with logged confidence |
| **Visual/design intelligence** — compare vs reference, ≥2 deviation categories | §3 Design Intelligence: two tracks | `design/{reference,deterministic,semantic,compare}.ts`, `design-reference/style-spec.yaml` | Verified — 5 categories in one run (functional, color_typography, ux, layout, accessibility) |
| **Reasoning & reporting** — expected/found/evidence/confidence or severity, never bare pass/fail | §3 (finding shape) + §5 Data Model (`Finding`) | `types.ts`, `report/renderMarkdown.ts`, `report/renderHtml.ts` | Verified |
| **Autonomy** — some testing agent-initiated, not 100% pre-scripted | §4 Autonomy: scripted vs. exploratory budget | `orchestrator/explore.ts` (`chooseExplorations`) | Implemented — Claude-ranked with a labeled heuristic fallback when no API key |
| **Explainability** — heal logs which signals used and why trusted | §2 (example healing log) | `healing/resolve.ts` → `HealingEvent{signals, winningSignal, score}` | Verified — matches BRD's own Apply Coupon example |

## Design Intelligence detail (BRD §3A)

| BRD Requirement | Design | Implementation | Status |
|---|---|---|---|
| Compare against Figma export / style guide / reference screenshots / written spec | §3, §6 | `design/reference.ts` loads `style-spec.yaml` (written-spec path); `deterministic.ts` has `pixelDiffAgainstReference` for the screenshot path | Written-spec path live; screenshot path wired but no reference PNGs supplied yet |
| Layout: misalignment, overlap, broken breakpoints | §3 deterministic track | `design/deterministic.ts` → `checkLayoutOverlap` | Verified — catches the seeded narrow-viewport overlap |
| Color/typography consistency | §3 deterministic track | `design/deterministic.ts` → `checkColorTokens` | Verified — catches the seeded off-brand blue |
| Accessibility (contrast, alt text, keyboard nav, ARIA) | §3 deterministic track | `design/deterministic.ts` → `runAxeCheck` (axe-core); `orchestrator/explore.ts` → `runKeyboardOnlyCoupon` | Partial — contrast caught live; the seeded missing-label issue didn't fire in testing, worth re-checking |
| **Bonus:** UX quality with no explicit spec (below-fold CTA, no visible error state) | §3 semantic track; §4 exploration pool | `design/semantic.ts` (Claude vision, `ux` category); `explore.ts` → `runEmptyFieldSubmit` | Empty-field probe verified without a key; semantic-track bonus needs `ANTHROPIC_API_KEY` |

## Self-Healing detail (BRD §3B)

| BRD Requirement | Design | Implementation | Status |
|---|---|---|---|
| Multi-signal: visual, ARIA role, semantic text, relative position, historical context | §2 signal table | `healing/signals.ts` — all 5 present, weighted 0.30/0.25/0.20/0.15/0.10 | Verified |
| Autonomously attempt alternate strategies on primary-locator failure | §2 (cache-miss path) | `healing/resolve.ts` → ensemble scoring on cache miss | Verified |
| Log why it healed and with what confidence | §2 | `HealingEvent` + report renderers | Verified |
| Flag genuinely ambiguous cases for human review, never silently guess | §2 threshold bands | `healing/thresholds.ts` (`escalate` below 0.60) | Verified — the live demo scored 0.78 and correctly landed in FLAG, not silent AUTO |
| Maintain/improve coverage across app versions without re-recording | §5 Data Model (`selectorHistory`, `confidenceHistory`) | `fingerprint/store.ts` — persisted JSON, updated in place | Verified across 3 consecutive runs |

## Example scenario (BRD §4) — line-by-line

| Scenario beat | Implementation |
|---|---|
| Add to cart → apply coupon → shipping → payment | `flows/checkout.flow.json` s1–s17 |
| Functional bug: "Apply Coupon doesn't trigger with certain inputs" | Seeded case-sensitive coupon match in `app/public/app.js`; caught by `explore.ts` → `runInvalidCouponLowercase` |
| Design deviation: wrong shade of blue / overlap on smaller viewport | Seeded in `app/public/styles.css` (`.btn-checkout`, `.price-summary` media query) |
| Dev renames class + swaps DOM position → agent still finds and reports confidence | Rehearsed twice live — see Healing Log in generated reports |
| QA report: reproducible steps, evidence, severity, healing log | `report/renderMarkdown.ts` / `renderHtml.ts` |

## Deliverables (BRD §7) and Bonus goals (BRD §9)

| Item | Status |
|---|---|
| Working demo | Runnable now (`npm run app` + `npm run start -- run ...`); live-break moment scripted in README |
| Source code + README | Pushed to `aimyexp-sys/sampleaivar` |
| Sample QA reports | Generated per-run under `reports/` (gitignored — none checked in yet) |
| 1-page architecture write-up | `docs/HLD.md` / `docs/architecture.html` exist but are full HLDs, not condensed to 1 page yet |
| 5-minute pitch | Not started |
| Cross-run learning (bonus) | Partial — `history` signal (0.10 weight) uses past confidence, but no strategy-preference learning loop |
| Mobile support (bonus) | Not implemented |
| Multilingual (bonus) | Not implemented |
| Root-cause hinting (bonus) | Not implemented |
| CI/CD gate (bonus) | Not implemented (architecture describes it, not built) |
| Confidence-calibrated escalation (bonus) | Implemented — this is the FLAG-band behavior above |

## Open gaps before submission

1. A checked-in **sample report** (`reports/` is currently gitignored — commit one example run).
2. A condensed **1-page architecture summary** extracted from the full HLD.
3. The **5-minute pitch** deck/script.
