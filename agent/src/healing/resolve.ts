import type { Page, ElementHandle } from "playwright";
import type { ElementFingerprint, HealingEvent, SignalScore } from "../types.js";
import type { FingerprintStore } from "../fingerprint/store.js";
import { computeCropHash } from "../fingerprint/hash.js";
import { captureElementSnapshot } from "../perception/capture.js";
import { scoreSignals } from "./signals.js";
import { decideFromScore } from "./thresholds.js";

export interface ResolveResult {
  handle: ElementHandle | null;
  usedCache: boolean;
  healing?: HealingEvent;
}

async function generateSelector(handle: ElementHandle): Promise<string> {
  return handle.evaluate((node) => {
    const el = node as Element;
    if (el.id) return `#${el.id}`;
    const testId = el.getAttribute("data-testid");
    if (testId) return `[data-testid="${testId}"]`;
    const className = el.getAttribute("class");
    if (className) return `${el.tagName.toLowerCase()}.${className.trim().split(/\s+/).join(".")}`;
    return el.tagName.toLowerCase();
  });
}

async function tryCachedSelector(page: Page, fingerprint: ElementFingerprint): Promise<ElementHandle | null> {
  const selector = fingerprint.selectorHistory.at(-1);
  if (!selector) return null;
  const handle = await page.$(selector).catch(() => null);
  if (!handle) return null;
  return (await handle.isVisible().catch(() => false)) ? handle : null;
}

async function findCandidates(page: Page): Promise<ElementHandle[]> {
  return page.$$("button, a, input, [role]");
}

/**
 * Cache-first: a hit uses the selector directly (HLD §2 fast path). On a miss, scores every
 * interactive element on the page against the stored fingerprint and heals to the best match,
 * or escalates rather than guessing below HEAL_ESCALATE_THRESHOLD.
 */
export async function resolve(
  page: Page,
  fingerprint: ElementFingerprint,
  store: FingerprintStore,
  runId: string
): Promise<ResolveResult> {
  const cached = await tryCachedSelector(page, fingerprint);
  if (cached) return { handle: cached, usedCache: true };

  const failedSelector = fingerprint.selectorHistory.at(-1) ?? "(none)";
  const candidates = await findCandidates(page);

  let best: { handle: ElementHandle; total: number; signals: SignalScore[]; selector: string } | null = null;

  for (const candidate of candidates) {
    const snapshot = await captureElementSnapshot(page, candidate);
    const cropHash = await computeCropHash(snapshot.screenshot);
    const { total, signals } = scoreSignals(fingerprint, snapshot, cropHash);
    if (!best || total > best.total) {
      best = { handle: candidate, total, signals, selector: await generateSelector(candidate) };
    }
  }

  const timestamp = new Date().toISOString();

  if (!best) {
    return {
      handle: null,
      usedCache: false,
      healing: {
        id: `heal_${fingerprint.id}_${Date.now()}`,
        fingerprintId: fingerprint.id,
        runId,
        failedSelector,
        signals: [],
        winningSignal: "none",
        score: 0,
        decision: "escalate",
        timestamp,
      },
    };
  }

  const decision = decideFromScore(best.total);
  const winningSignal = [...best.signals].sort((a, b) => b.score - a.score)[0]?.name ?? "none";

  const healing: HealingEvent = {
    id: `heal_${fingerprint.id}_${Date.now()}`,
    fingerprintId: fingerprint.id,
    runId,
    failedSelector,
    signals: best.signals,
    winningSignal,
    score: best.total,
    decision,
    newSelector: decision !== "escalate" ? best.selector : undefined,
    timestamp,
  };

  if (decision !== "escalate") {
    store.upsert({
      ...fingerprint,
      selectorHistory: [...fingerprint.selectorHistory, best.selector],
      confidenceHistory: [...fingerprint.confidenceHistory, best.total],
      lastConfirmedAt: timestamp,
    });
  }

  return { handle: decision !== "escalate" ? best.handle : null, usedCache: false, healing };
}
