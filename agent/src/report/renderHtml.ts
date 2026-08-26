import type { RunSummary } from "./events.js";
import type { Severity } from "../types.js";

const SEVERITY_COLOR: Record<Severity, string> = { critical: "#A63B26", high: "#A8641A", medium: "#8A7A1A", low: "#4B565C" };
const HTML_ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);
}

export function renderHtmlReport(summary: RunSummary): string {
  const stepsRows = summary.steps
    .map((s) => `<tr><td>${s.stepId}</td><td>${s.action}</td><td>${s.mode}</td><td>${s.usedCache ? "cache" : "resolved"}${s.reason ? ` — ${escapeHtml(s.reason)}` : ""}</td></tr>`)
    .join("");

  const healingBlocks =
    summary.healingEvents
      .map(
        (heal) => `
    <div class="card">
      <h3>${heal.fingerprintId}</h3>
      <p class="mono">primary selector FAILED: ${escapeHtml(heal.failedSelector)}</p>
      <table>
        <thead><tr><th>Signal</th><th>Score</th><th>Evidence</th></tr></thead>
        <tbody>${heal.signals.map((s) => `<tr><td>${s.name}</td><td>${s.score.toFixed(2)}</td><td>${escapeHtml(s.evidence)}</td></tr>`).join("")}</tbody>
      </table>
      <p><strong>Decision:</strong> ${heal.decision.toUpperCase()} · score ${heal.score.toFixed(2)} · winning signal: ${heal.winningSignal}</p>
      ${heal.newSelector ? `<p class="mono">&rarr; ${escapeHtml(heal.newSelector)} (was ${escapeHtml(heal.failedSelector)})</p>` : ""}
    </div>`
      )
      .join("") || "<p>No healing events — every cached selector held.</p>";

  const findingRows = summary.findings
    .map(
      (f) => `
    <tr>
      <td><span class="badge" style="background:${SEVERITY_COLOR[f.severity]}">${f.severity}</span></td>
      <td>${f.category}</td>
      <td>${escapeHtml(f.expected)}</td>
      <td>${escapeHtml(f.actual)}</td>
      <td>${f.confidence.toFixed(2)}</td>
    </tr>`
    )
    .join("");

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Argus QA Report — ${escapeHtml(summary.flowId)}</title>
<style>
  body { font-family: -apple-system, "Segoe UI", sans-serif; background:#F5F6F4; color:#12181B; margin:0; padding:32px; }
  h1 { font-size:1.8rem; } h2 { margin-top:40px; border-bottom:1px solid #DCE1DE; padding-bottom:8px; }
  table { border-collapse:collapse; width:100%; margin:12px 0; }
  th, td { text-align:left; padding:8px 12px; border-bottom:1px solid #DCE1DE; font-size:.9rem; }
  th { background:#ECEFEC; font-size:.75rem; text-transform:uppercase; letter-spacing:.05em; }
  .card { background:#fff; border:1px solid #DCE1DE; border-radius:8px; padding:16px; margin:16px 0; }
  .badge { color:#fff; padding:2px 8px; border-radius:100px; font-size:.75rem; }
  .mono { font-family: ui-monospace, monospace; font-size:.85rem; color:#4B565C; }
  .meta { color:#4B565C; font-size:.9rem; }
</style></head>
<body>
  <h1>QA Report — ${escapeHtml(summary.flowId)}</h1>
  <p class="meta">Run ${summary.runId} · started ${summary.startedAt}${summary.completedAt ? ` · completed ${summary.completedAt}` : ""}</p>

  <h2>Steps</h2>
  <table><thead><tr><th>Step</th><th>Action</th><th>Mode</th><th>Source</th></tr></thead><tbody>${stepsRows}</tbody></table>

  <h2>Healing Log</h2>
  ${healingBlocks}

  <h2>Findings</h2>
  <table><thead><tr><th>Severity</th><th>Category</th><th>Expected</th><th>Found</th><th>Confidence</th></tr></thead><tbody>${findingRows || '<tr><td colspan="5">No deviations found.</td></tr>'}</tbody></table>
</body></html>`;
}
