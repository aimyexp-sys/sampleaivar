import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "./config.js";
import type { TestFlow } from "./types.js";
import { createFingerprintStore } from "./fingerprint/store.js";
import { createEventLog, summarizeRun } from "./report/events.js";
import { renderMarkdownReport } from "./report/renderMarkdown.js";
import { renderHtmlReport } from "./report/renderHtml.js";
import { loadDesignTokens } from "./design/reference.js";
import { runFlow } from "./orchestrator/loop.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../");

async function main(): Promise<void> {
  const [, , command, flowPath] = process.argv;
  if (command !== "run" || !flowPath) {
    console.error("Usage: npm run agent -- run <flow.json>");
    process.exit(1);
  }

  const flow = JSON.parse(fs.readFileSync(path.resolve(flowPath), "utf-8")) as TestFlow;
  const tokens = loadDesignTokens(path.join(repoRoot, "design-reference/style-spec.yaml"));

  const runId = `run_${Date.now()}`;
  const runDir = path.join(repoRoot, "reports", runId);
  fs.mkdirSync(runDir, { recursive: true });

  const store = createFingerprintStore(path.join(repoRoot, ".argus-state/fingerprints.json"));
  const eventLog = createEventLog(path.join(runDir, "events.json"));

  const browser = await chromium.launch({ headless: config.headless });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();

  try {
    await runFlow(page, flow, store, eventLog, tokens, runId);
  } finally {
    await browser.close();
  }

  const summary = summarizeRun(eventLog.all());
  fs.writeFileSync(path.join(runDir, "report.md"), renderMarkdownReport(summary));
  fs.writeFileSync(path.join(runDir, "report.html"), renderHtmlReport(summary));

  console.log(`Run complete: ${runId}`);
  console.log(`  steps: ${summary.steps.length}, healing events: ${summary.healingEvents.length}, findings: ${summary.findings.length}`);
  console.log(`  report: ${runDir}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
