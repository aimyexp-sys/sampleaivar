import type { Page } from "playwright";
import type { Step, ElementFingerprint, HealingEvent } from "../types.js";
import type { FingerprintStore } from "../fingerprint/store.js";
import { captureElementSnapshot } from "../perception/capture.js";
import { computeCropHash } from "../fingerprint/hash.js";
import { resolve } from "../healing/resolve.js";
import { config } from "../config.js";

export interface StepResult {
  usedCache: boolean;
  healing?: HealingEvent;
}

/** First time a fingerprint id is seen, bootstrap it from the step's selector hint. */
async function bootstrapFingerprint(page: Page, step: Step, flowId: string): Promise<ElementFingerprint> {
  const selector = (step.params?.selector as string) ?? "";
  const handle = await page.$(selector);
  if (!handle) throw new Error(`bootstrap failed: selector "${selector}" not found for step ${step.id}`);

  const snapshot = await captureElementSnapshot(page, handle);
  const cropHash = await computeCropHash(snapshot.screenshot);

  return {
    id: step.targetFingerprintId ?? step.id,
    flowId,
    stepId: step.id,
    role: snapshot.role,
    accessibleName: snapshot.accessibleName,
    text: snapshot.text,
    selectorHistory: [selector],
    bboxRelative: snapshot.boundingBoxRelative,
    styleSignature: snapshot.styleSignature,
    cropHash,
    confidenceHistory: [],
    lastConfirmedAt: new Date().toISOString(),
  };
}

export async function executeStep(page: Page, step: Step, store: FingerprintStore, flowId: string, runId: string): Promise<StepResult> {
  if (step.action === "navigate") {
    await page.goto(`${config.appBaseUrl}${(step.params?.path as string) ?? "/"}`);
    return { usedCache: true };
  }

  if (step.action === "resize") {
    await page.setViewportSize({
      width: (step.params?.width as number) ?? 1280,
      height: (step.params?.height as number) ?? 800,
    });
    return { usedCache: true };
  }

  if (step.action === "assertText") {
    const selector = (step.params?.selector as string) ?? "";
    const expected = (step.params?.contains as string) ?? "";
    const text = (await page.textContent(selector).catch(() => "")) ?? "";
    if (!text.includes(expected)) {
      throw new Error(`step ${step.id}: expected "${selector}" to contain "${expected}", found "${text}"`);
    }
    return { usedCache: true };
  }

  if (!step.targetFingerprintId) throw new Error(`step ${step.id} (${step.action}) has no targetFingerprintId`);

  let fingerprint = store.get(step.targetFingerprintId);
  if (!fingerprint) {
    fingerprint = await bootstrapFingerprint(page, step, flowId);
    store.upsert(fingerprint);
  }

  const result = await resolve(page, fingerprint, store, runId);
  if (!result.handle) {
    throw new Error(`step ${step.id}: could not resolve "${step.targetFingerprintId}" — escalated to human review`);
  }

  if (step.action === "click") {
    await result.handle.click();
  } else if (step.action === "fill") {
    await result.handle.fill((step.params?.value as string) ?? "");
  } else if (step.action === "pressKey") {
    await page.keyboard.press((step.params?.key as string) ?? "Tab");
  }

  return { usedCache: result.usedCache, healing: result.healing };
}
