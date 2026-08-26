import type { Page } from "playwright";
import type { TestFlow } from "../types.js";
import type { FingerprintStore } from "../fingerprint/store.js";
import type { EventLog } from "../report/events.js";
import type { DesignTokens } from "../design/reference.js";
import { executeStep } from "./tools.js";
import { chooseExplorations, executeExploration } from "./explore.js";
import { runDeterministicChecks } from "../design/deterministic.js";
import { runSemanticDesignCheck } from "../design/semantic.js";
import { mergeFindings } from "../design/compare.js";
import { capturePageScreenshot } from "../perception/capture.js";
import { config } from "../config.js";

/**
 * Mode A (scripted) runs first and establishes fingerprints; a design-intelligence pass runs
 * on the state it ends on; Mode B (exploratory) then spends a fixed, agent-chosen budget
 * probing beyond the script. Every step, heal, and finding lands in the same event log (HLD §1).
 */
export async function runFlow(
  page: Page,
  flow: TestFlow,
  store: FingerprintStore,
  eventLog: EventLog,
  tokens: DesignTokens,
  runId: string
): Promise<void> {
  eventLog.append({ type: "run_started", runId, flowId: flow.id, timestamp: new Date().toISOString() });

  for (const step of flow.steps) {
    const result = await executeStep(page, step, store, flow.id, runId);
    eventLog.append({
      type: "step_executed",
      runId,
      stepId: step.id,
      action: step.action,
      mode: step.mode,
      usedCache: result.usedCache,
      timestamp: new Date().toISOString(),
    });
    if (result.healing) eventLog.append({ type: "healing", runId, event: result.healing });
  }

  const deterministicFindings = await runDeterministicChecks(page, tokens);
  const screenshot = await capturePageScreenshot(page);
  const semanticFindings = await runSemanticDesignCheck(screenshot, tokens, page.url());
  for (const finding of mergeFindings(deterministicFindings, semanticFindings)) {
    eventLog.append({ type: "finding", runId, finding });
  }

  const chosen = await chooseExplorations(config.explorationBudget);
  for (const choice of chosen) {
    const findings = await executeExploration(page, choice.id, tokens, store, flow.id, runId);
    eventLog.append({
      type: "step_executed",
      runId,
      stepId: `explore_${choice.id}`,
      action: choice.id,
      mode: "exploratory",
      usedCache: false,
      reason: choice.reason,
      timestamp: new Date().toISOString(),
    });
    for (const finding of findings) {
      eventLog.append({ type: "finding", runId, finding });
    }
  }

  eventLog.append({ type: "run_completed", runId, timestamp: new Date().toISOString() });
}
