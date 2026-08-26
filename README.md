# Argus

Autonomous QA agent for the Aivar hackathon track — **Design Intelligence & Self-Healing Test
Automation**. Argus drives a real checkout flow end-to-end, heals its own broken selectors with
a logged, confidence-scored decision, checks the live UI against a written design spec, and
spends part of every run on agent-chosen exploration.

Full design: [`docs/HLD.md`](docs/HLD.md). Implementation plan: [`.claude/plans/argus.plan.md`](.claude/plans/argus.plan.md).

## What's here

```
app/               storefront harness (Express + vanilla HTML/JS) — the target under test
agent/             the Argus agent (TypeScript, Playwright, Claude)
design-reference/  the written design spec the agent checks the app against
docs/HLD.md        high-level design
reports/           generated QA reports (gitignored — created on first run)
```

**Target application:** a small storefront we built ourselves (products → cart → coupon →
shipping → payment), not a fork of an external project or a public site. We own the markup, which
is what makes the live "break a selector, watch it heal" demo possible — see `docs/HLD.md` §6 for
the reasoning.

## Setup

```bash
npm install
npx playwright install chromium
cp .env.example .env   # optional — semantic design checks and Claude-ranked exploration
                        # need ANTHROPIC_API_KEY; everything else runs without it
```

## Run it

In one terminal, start the target app:

```bash
npm run app
```

In another, run the agent against it:

```bash
cd agent
npm run start -- run src/flows/checkout.flow.json
```

This runs the scripted checkout flow, then a design-intelligence pass, then an exploratory pass,
and writes `reports/run_<id>/report.md` and `report.html`.

## The live self-healing demo

1. Run the flow once so the agent bootstraps its element fingerprints (see above).
2. Open `app/public/cart.html` and change the Apply Coupon button:

   ```diff
   -  <button class="cta-primary-lg" id="apply-coupon-btn">Apply Coupon</button>
   +  <button class="btn-apply-v2" id="apply-coupon-btn">Apply Coupon</button>
   ```

   (Optionally also move the `<button>` out of `.coupon-row` to simulate a DOM reorder — this is
   exactly the BRD's own example scenario.)
3. Run the agent again. The cached selector (`.cta-primary-lg`) will fail; the healing engine
   scores five independent signals, heals to the best match, and logs why — see the **Healing
   Log** section of the generated report, or `reports/run_<id>/events.json` for the raw signal
   scores.
4. Revert the change and run once more — the healed selector is now cached, so the next run
   takes the fast path with zero healing events.

## Tests

```bash
cd agent
npm test
```

## Design reference

`design-reference/style-spec.yaml` is the written spec (BRD §3A's fallback format — a Figma
export or reference screenshots would slot into `design/reference.ts` the same way). Two design
defects and one accessibility issue are seeded in the harness on purpose, for the demo to find:

- `.btn-checkout` uses an off-brand blue instead of the spec's primary color
- `.price-summary` overlaps the checkout CTA at narrow viewports
- The coupon input has no associated label (caught by the axe-core pass)

## Known limitations

See `docs/HLD.md` §8 — visual similarity uses a lightweight perceptual hash rather than a tuned
embedding model, confidence thresholds are hand-tuned rather than calibrated against a labeled
dataset, and the fingerprint store is local JSON with no shared state across parallel runs.
