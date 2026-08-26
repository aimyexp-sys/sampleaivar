# Argus — High-Level Design

**Track:** Aivar Hackathon — Autonomous QA Agent with Design Intelligence & Self-Healing Test Automation
**Status:** Architecture v0.1

## 0. Thesis

Two failure modes drive this brief. Locator-based automation breaks the moment a class name or
DOM node changes — not because the feature broke, but because the pointer to it did. And
functional suites that only check "does the click register" let visual and UX regressions ship
untouched.

Argus treats both as the same underlying problem. An agent that only knows an element's CSS path
has exactly one signal, and no way to tell a broken locator from a broken feature. An agent that
also knows the element's **role, label, position, and appearance** has enough redundancy to
survive change, and enough judgment to notice when something looks wrong even when nothing threw
an error. One fingerprint per element, two uses: **locate it**, and **evaluate it**.

## 1. System Architecture

The orchestrator is the only component that acts on the page or writes to the report. Every
other component answers a question the orchestrator asks it, and hands the answer back.

```
Planner/Orchestrator (ReAct loop, tool calls)
  ├─ drives ───────────────► Target App Harness ─ renders ─► Perception Layer
  │                                                                  │
  │◄──────────────── DOM · AX tree · screenshots · styles ──────────┘
  │
  ├─ resolve(fingerprint) ◄─► Locator / Healing Engine ◄─ selector cache ─► Fingerprint Store
  │
  ├─ compare(frame, ref) ◄─► Design Intelligence Module ◄─ design tokens ─► Design Reference
  │
  └─ events · findings · healing log ────► Reporting Layer ────► QA Report (MD/HTML/JSON)
```

### Components

1. **Target Application Harness** — a self-hosted storefront harness (built by the team, not a
   public production site) — so the flow, and the markup underneath it, are ours to break on demand.
2. **Perception Layer** — Playwright + CDP pulls the DOM, accessibility tree, computed styles, and
   full-page/element screenshots after every action. The only place raw page state enters the system.
3. **Element Fingerprint Store** — one record per element the agent cares about: role, name, text,
   relative position, a screenshot-crop hash, and its selector history — what a heal is compared against.
4. **Locator / Healing Engine** — resolves a fingerprint to a live element. Tries the cached
   selector first; on failure, scores five independent signals and heals to the best match, or
   refuses to guess (§2).
5. **Design Intelligence Module** — diffs the live render against a reference (written spec or
   screenshots) on a deterministic track and a Claude-based semantic track (§3).
6. **Planner / Orchestrator** — a ReAct-style loop over a tool set — navigate, click, fill,
   screenshot, resolve, compare_design, run_axe, report_finding. Runs the script, then explores on
   a budget (§4).
7. **Reporting Layer** — every action, healing decision, and deviation is an append-only
   structured event. The report is a rendering of that log, not a separate write path.
8. **CI Gate (stretch)** — same orchestrator, headless, non-zero exit on any Critical finding.

## 2. Self-Healing: Signals, Scoring, Escalation

A locator is a bet on one signal — a CSS path, most often. Argus keeps five, and only trusts a
heal when enough of them agree.

| Weight | Signal | What it catches |
|---|---|---|
| 0.30 | Role + accessible name | Survives markup changes entirely; breaks only if a11y semantics change |
| 0.25 | Visual similarity | Perceptual hash of the element's screenshot crop vs. its stored fingerprint; catches restyles that keep the same role |
| 0.20 | Semantic text match | Exact/fuzzy match on visible/label text |
| 0.15 | Relative position | Bounding-box proximity to last known location and to stable nearby anchors |
| 0.10 | Historical trend | How many times this fingerprint has healed before, and how stable the winning signal has been |

```
confidence = 0.30·role_name + 0.25·visual_sim + 0.20·text_match + 0.15·position + 0.10·history
```

**Threshold bands:**

- `≥ 0.85` — **Auto-heal, silently.** Cache the new selector, continue. Logged, not flagged.
- `0.60–0.85` — **Auto-heal, flagged.** Continue, but mark the step "verify" in the report.
- `< 0.60` — **Escalate.** Do not guess — pause the step, queue for human review.

Healing only runs on a cache miss; a cache hit uses the selector directly (fast path).

**Example healing log entry** (matches the BRD's own "Apply Coupon" scenario):

```
[heal] step=apply_coupon fingerprint=btn_apply_coupon_04
  primary selector FAILED: button.cta-primary-lg
  signals:
    role+name    0.91  (button, "Apply Coupon")
    visual sim   0.88  (crop hash Δ 0.06)
    text match   1.00  ("Apply Coupon" exact)
    position     0.74  (shifted 18px right, same row)
    history      0.60  (2 prior heals, stable)
  → score 0.87 · AUTO-HEALED · new selector cached
  → button[data-testid="coupon-apply"]  (was button.cta-primary-lg)
```

## 3. Design Intelligence: Two Tracks of Evidence

Two independent tracks feed the same finding shape, so a report never has to say "the model
thinks this is wrong" without also saying what rule or pixel backs it up.

| Track | Method | Catches | Example |
|---|---|---|---|
| Deterministic | axe-core injected into the live page + pixel/SSIM diff vs. reference screenshots, aligned by bounding box | Contrast ratio, missing alt text, keyboard nav, ARIA roles, layout drift, broken breakpoints | "Price summary overlaps the CTA at 375px width" |
| Semantic (Claude, multimodal) | Annotated screenshot + design tokens + AX tree, structured prompt requesting typed deviations | Off-brand color, inconsistent type scale, unintentional spacing, and — with no spec at all — UX smells (bonus) | "Checkout button is #1E88E5; spec calls for #0F6F76" / "Submit sits below the fold at 720px" |

Every finding — either track — carries: **expected, found, evidence, category, severity**.

## 4. Autonomy: Scripted vs. Exploratory Budget

- **Mode A — Scripted.** The given test plan (add to cart → apply coupon → ship → pay) runs
  first. Establishes the baseline flow and fingerprints.
- **Mode B — Exploratory.** A fixed action budget (e.g. 10 moves) spent after the script
  completes. The agent chooses what to probe: invalid coupon codes, empty required fields, a
  resized viewport, tabbing through the form via keyboard.

Every exploratory action, and the reason it was chosen, is logged. The §2 escalation rule applies
uniformly: confidence below 0.60, or an unclassifiable design deviation, pauses the step for
human review instead of pass/fail.

## 5. Data Model

```
ElementFingerprint {
  id, flow_id, step_id, role, accessible_name, text,
  selector_history[], bbox_relative, style_signature, crop_hash,
  confidence_history[], last_confirmed_at
}
TestFlow  { id, name, steps[] }
Step      { action, target_fingerprint_id, params, mode: scripted | exploratory }
Finding   {
  id, category: functional | layout | color_typography | accessibility | ux,
  severity: critical | high | medium | low,
  expected, actual, evidence[], confidence, step_id
}
HealingEvent {
  id, fingerprint_id, run_id, failed_selector, signals[],
  winning_signal, score, decision: auto | flag | escalate
}
```

## 6. Target Application

The live-heal moment (§2, 25% of the judged score) means editing a selector mid-demo and
watching the agent recover in front of the room. That's only possible if the team controls the
source — so: a small, self-built storefront harness (cart, coupon, shipping, payment — enough
surface for the BRD's own example scenario), run locally.

## 7. Judging Criteria → Architecture Map

| Criterion | Weight | Owning component(s) | Demonstrated by |
|---|---|---|---|
| Self-healing robustness | 25% | Healing Engine + Fingerprint Store | Live: rename a class, reorder the DOM mid-demo, show the heal log |
| Design intelligence quality | 20% | Design Intelligence Module | ≥2 deviation categories on one run; deterministic track keeps semantic false positives down |
| Autonomy & reasoning | 20% | Planner/Orchestrator | Exploratory-budget actions logged with the reason each was chosen |
| Report usefulness | 15% | Reporting Layer | Every finding: expected/found/evidence/severity/confidence — never bare pass/fail |
| Technical execution & code quality | 10% | All | Working end-to-end demo; structured event log is the single source of truth |
| Novelty / "wow" factor | 10% | Healing Engine + Design Intelligence | Cross-signal healing shown live; UX-smell detection with no spec supplied |

## 8. Known Limitations

- Visual similarity uses a lightweight perceptual hash, not a UI-tuned embedding model — two
  visually close but semantically different icon buttons can still be confused.
- The exploration budget is a fixed action count, not a coverage-driven policy.
- Confidence thresholds (0.85 / 0.60) are hand-tuned for the demo flow, not calibrated against a
  labeled dataset.
- The fingerprint store is local (JSON files) — no shared state across parallel runs.
- Semantic design comparison costs one multimodal call per screenshot; the hackathon build checks
  key breakpoints only, not the full responsive matrix.
