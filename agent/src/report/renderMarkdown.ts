import type { RunSummary } from "./events.js";

export function renderMarkdownReport(summary: RunSummary): string {
  const lines: string[] = [];
  lines.push(`# QA Report — ${summary.flowId}`, "");
  lines.push(`Run \`${summary.runId}\` · started ${summary.startedAt}${summary.completedAt ? ` · completed ${summary.completedAt}` : ""}`, "");

  lines.push("## Steps", "", "| Step | Action | Mode | Source |", "|---|---|---|---|");
  for (const step of summary.steps) {
    lines.push(`| ${step.stepId} | ${step.action} | ${step.mode} | ${step.usedCache ? "cache" : "resolved"}${step.reason ? ` — ${step.reason}` : ""} |`);
  }

  lines.push("", "## Healing Log", "");
  if (summary.healingEvents.length === 0) {
    lines.push("_No healing events — every cached selector held._");
  } else {
    for (const heal of summary.healingEvents) {
      lines.push(`### ${heal.fingerprintId}`, "", `Primary selector failed: \`${heal.failedSelector}\``, "");
      lines.push("| Signal | Score | Evidence |", "|---|---|---|");
      for (const signal of heal.signals) {
        lines.push(`| ${signal.name} | ${signal.score.toFixed(2)} | ${signal.evidence} |`);
      }
      lines.push("", `**Decision:** ${heal.decision.toUpperCase()} (score ${heal.score.toFixed(2)}, winning signal: ${heal.winningSignal})`);
      if (heal.newSelector) lines.push(`**New selector:** \`${heal.newSelector}\` (was \`${heal.failedSelector}\`)`);
      lines.push("");
    }
  }

  lines.push("## Findings", "");
  if (summary.findings.length === 0) {
    lines.push("_No deviations found._");
  } else {
    lines.push("| Severity | Category | Expected | Found | Confidence |", "|---|---|---|---|---|");
    for (const finding of summary.findings) {
      lines.push(`| ${finding.severity} | ${finding.category} | ${finding.expected} | ${finding.actual} | ${finding.confidence.toFixed(2)} |`);
    }
  }

  return lines.join("\n");
}
