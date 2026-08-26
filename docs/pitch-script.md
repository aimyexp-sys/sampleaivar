# Argus — 5-Minute Pitch Script

**[0:00–0:50] The Problem**

Every team at Aivar ships fast — new UI flows, new microservices, weekly releases. And every one
of their QA teams is stuck doing the same thing: rewriting locators.

Here's the actual number from the brief: 30 to 50 percent of QA effort goes to test
*maintenance*, not test *writing*. A designer renames a CSS class, a developer swaps a `<div>`
for a styled component — and dozens of tests fail. Not because the feature broke. Because the
*pointer* to it broke.

And functional test suites only ask one question — "does the click work?" They never ask "does
it look right?" So visual regressions — misaligned buttons, broken layouts, low-contrast text —
ship straight through, every sprint, on faith.

We built Argus to be the QA engineer that notices both kinds of problems — and unlike a script,
doesn't need a human to fix it every time the UI moves.

**[0:50–1:50] Our Approach**

Argus is built on one idea: an element isn't just a CSS selector. It's a *fingerprint* — its
role, its accessible name, its visible text, where it sits on the page, and what it looks like.
One fingerprint, two uses: locate it, and evaluate it.

When a locator breaks, Argus doesn't retry the same selector and give up. It scores five
independent signals — role and name, visual similarity, text match, position, and history —
against every candidate element on the page. If the combined score is high, it heals silently.
If it's borderline, it heals but flags the step for a human to verify. And below 60 percent
confidence, it does *not* guess — it escalates. That threshold discipline is the whole point: a
QA agent that silently heals wrong is worse than one that fails loudly.

On the design side, every check produces the same shape of finding — what we expected, what we
found, the evidence, and a severity — whether it came from a deterministic pixel/accessibility
check or from Claude looking at a screenshot and reasoning about UX. And after the scripted flow
finishes, Argus spends a fixed budget probing on its own — invalid inputs, narrow viewports,
keyboard-only navigation — and logs *why* it chose each one.

**[1:50–3:50] Live Demo**

*[Navigate to app]* This is our checkout flow — add to cart, apply a coupon, ship, pay. I'll run
Argus against it now.

*[Run agent]* It just drove the full flow — 17 scripted steps — and it's already spending its
exploration budget. Let's look at the report. *[Open report]*

Two things jump out. First: findings. In this one run, Argus caught a real functional bug — a
coupon code that silently fails if you type it in lowercase, no error, nothing — and it found
that *on its own*, during exploration, not because we scripted it. It also caught two design
deviations: this checkout button is the wrong shade of blue against our spec, and at a narrow
viewport, the price summary overlaps the button entirely.

Now the headline feature. *[Edit cart.html live]* I'm going to do exactly what a developer does
on a Tuesday — rename this button's class, and move it to a different spot in the DOM. No warning
to Argus. *[Save, rerun agent]*

Watch the healing log. *[Point to report]* Primary selector failed. Role and name matched
perfectly — 1.0. Visual similarity — 0.94. Position dropped because we moved it — that's
expected. Weighted total: 0.78. That lands in our "flag" band — auto-healed, but honestly marked
for a human to double-check, because the position shift was large. Not silently confident.
Calibrated.

Run it one more time — *[rerun]* — zero healing events. It cached the fix and moved on.

**[3:50–4:35] What We'd Build Next**

Three things, in priority order. First, cross-run learning — right now each fingerprint
remembers its own healing history, but we want Argus to generalize: if class-name churn is
common on this app, weight visual and positional signals higher automatically. Second, a CI gate
— same agent, headless, blocking a build on a Critical finding instead of a human reading a
report after the fact. Third, root-cause hinting — instead of just "this broke," pointing at the
commit or file most likely responsible.

And longer term — multilingual UI testing, since that's directly in Aivar's own wheelhouse with
Convogent.

**[4:35–5:00] Close**

The thesis here is the same one Aivar holds its own agents to: reason, validate, and act — don't
hallucinate confidence. Argus doesn't just tell you a test passed. It tells you what it saw, how
sure it is, and when it's not sure enough to decide on its own. That's the QA agent we'd actually
trust in production. Thank you.
