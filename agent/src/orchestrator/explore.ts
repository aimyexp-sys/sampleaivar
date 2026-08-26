import type { Page } from "playwright";
import Anthropic from "@anthropic-ai/sdk";
import type { Finding, Step } from "../types.js";
import type { DesignTokens } from "../design/reference.js";
import type { FingerprintStore } from "../fingerprint/store.js";
import { runDeterministicChecks } from "../design/deterministic.js";
import { executeStep } from "./tools.js";
import { config } from "../config.js";

interface ExplorationCandidate {
  id: string;
  description: string;
}

const EXPLORATION_POOL: ExplorationCandidate[] = [
  { id: "invalid_coupon_lowercase", description: "Try the coupon code in lowercase to check for case-sensitivity bugs with no visible error." },
  { id: "empty_required_field_submit", description: "Submit the shipping form with required fields empty to check for a visible in-app error state." },
  { id: "narrow_viewport_resize", description: "Resize to a narrow mobile viewport and re-run design checks on the cart page." },
  { id: "keyboard_only_coupon", description: "Tab through the cart page via keyboard only and check whether the coupon button is reachable." },
];

export interface ChosenExploration {
  id: string;
  reason: string;
}

async function chooseWithClaude(budget: number): Promise<ChosenExploration[]> {
  const client = new Anthropic({ apiKey: config.anthropicApiKey });
  const prompt = `You are a QA agent choosing which exploratory checks to run this pass, beyond
the scripted flow that already ran. Candidates:
${EXPLORATION_POOL.map((c) => `- ${c.id}: ${c.description}`).join("\n")}

Pick up to ${budget}, ranked by how likely each is to surface a real defect on a checkout flow.
Respond with ONLY a JSON array of {"id": string, "reason": string}. No prose outside the array.`;

  const response = await client.messages.create({
    model: config.claudeModel,
    max_tokens: 512,
    messages: [{ role: "user", content: prompt }],
  });

  const textBlock = response.content.find((block) => block.type === "text");
  if (!textBlock || textBlock.type !== "text") throw new Error("no text block in exploration-selection response");

  const parsed = JSON.parse(textBlock.text) as ChosenExploration[];
  return parsed.filter((item) => EXPLORATION_POOL.some((c) => c.id === item.id)).slice(0, budget);
}

function chooseHeuristically(budget: number): ChosenExploration[] {
  return EXPLORATION_POOL.slice(0, budget).map((c) => ({
    id: c.id,
    reason: "heuristic fallback — no ANTHROPIC_API_KEY configured, ran in pool order",
  }));
}

/** Agent-chosen exploration budget (HLD §4): Claude-ranked when a key is configured, else an
 *  honestly-labeled deterministic fallback so the run never blocks on a missing key. */
export async function chooseExplorations(budget: number): Promise<ChosenExploration[]> {
  if (!config.anthropicApiKey) return chooseHeuristically(budget);
  try {
    return await chooseWithClaude(budget);
  } catch {
    return chooseHeuristically(budget);
  }
}

/**
 * Exploratory probes resolve elements through the same fingerprint store + healing engine as the
 * scripted flow (via executeStep) rather than hardcoded selectors — otherwise a broken locator
 * would fail exploration even when the healing engine has already recovered it for the scripted
 * steps in this same run.
 */
async function clickViaFingerprint(page: Page, store: FingerprintStore, flowId: string, runId: string, fingerprintId: string, selectorHint: string): Promise<void> {
  const step: Step = {
    id: `explore_click_${fingerprintId}`,
    action: "click",
    targetFingerprintId: fingerprintId,
    params: { selector: selectorHint },
    mode: "exploratory",
  };
  await executeStep(page, step, store, flowId, runId);
}

async function runInvalidCouponLowercase(page: Page, store: FingerprintStore, flowId: string, runId: string): Promise<Finding[]> {
  await page.goto(`${config.appBaseUrl}/cart.html`);
  await page.fill("#coupon-input", "save10");
  await clickViaFingerprint(page, store, flowId, runId, "btn_apply_coupon_04", ".cta-primary-lg");
  const message = (await page.textContent("#coupon-message"))?.trim() ?? "";
  if (message === "") {
    return [
      {
        id: `finding_explore_coupon_${Date.now()}`,
        category: "functional",
        severity: "high",
        expected: "A coupon attempt either applies a discount or shows a visible error",
        actual: 'Lowercase code "save10" silently does nothing — no discount, no error message',
        evidence: [],
        confidence: 0.9,
        timestamp: new Date().toISOString(),
      },
    ];
  }
  return [];
}

async function runEmptyFieldSubmit(page: Page, store: FingerprintStore, flowId: string, runId: string): Promise<Finding[]> {
  await page.goto(`${config.appBaseUrl}/checkout.html`);
  await clickViaFingerprint(page, store, flowId, runId, "btn_continue_payment", "#continue-payment-btn");
  const stillOnCheckout = page.url().includes("checkout.html");
  if (stillOnCheckout) {
    return [
      {
        id: `finding_explore_form_${Date.now()}`,
        category: "ux",
        severity: "medium",
        expected: "A blocked form submission shows a visible, in-app error state",
        actual: "Submission is blocked only by native browser validation — no in-app error message is rendered",
        evidence: [],
        confidence: 0.75,
        timestamp: new Date().toISOString(),
      },
    ];
  }
  return [];
}

async function runNarrowViewportResize(page: Page, tokens: DesignTokens): Promise<Finding[]> {
  const NARROW_WIDTH = tokens.breakpoints.mobileMaxPx - 105;
  await page.setViewportSize({ width: NARROW_WIDTH, height: 800 });
  await page.goto(`${config.appBaseUrl}/cart.html`);
  const findings = await runDeterministicChecks(page, tokens);
  await page.setViewportSize({ width: 1280, height: 800 });
  return findings;
}

async function runKeyboardOnlyCoupon(page: Page, store: FingerprintStore): Promise<Finding[]> {
  const MAX_TAB_STOPS = 8;
  const currentSelector = store.get("btn_apply_coupon_04")?.selectorHistory.at(-1);
  await page.goto(`${config.appBaseUrl}/cart.html`);
  await page.keyboard.press("Tab");
  for (let i = 0; i < MAX_TAB_STOPS; i++) {
    const reachedTarget = currentSelector
      ? await page.evaluate((selector) => document.activeElement?.matches(selector) ?? false, currentSelector)
      : false;
    if (reachedTarget) return [];
    await page.keyboard.press("Tab");
  }
  return [
    {
      id: `finding_explore_kbd_${Date.now()}`,
      category: "accessibility",
      severity: "medium",
      expected: `Apply Coupon is reachable via keyboard within ${MAX_TAB_STOPS} tab-stops`,
      actual: `Apply Coupon was not reached via keyboard within ${MAX_TAB_STOPS} tab-stops`,
      evidence: [],
      confidence: 0.8,
      timestamp: new Date().toISOString(),
    },
  ];
}

export async function executeExploration(
  page: Page,
  id: string,
  tokens: DesignTokens,
  store: FingerprintStore,
  flowId: string,
  runId: string
): Promise<Finding[]> {
  switch (id) {
    case "invalid_coupon_lowercase":
      return runInvalidCouponLowercase(page, store, flowId, runId);
    case "empty_required_field_submit":
      return runEmptyFieldSubmit(page, store, flowId, runId);
    case "narrow_viewport_resize":
      return runNarrowViewportResize(page, tokens);
    case "keyboard_only_coupon":
      return runKeyboardOnlyCoupon(page, store);
    default:
      return [];
  }
}
