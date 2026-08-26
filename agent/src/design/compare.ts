import type { Finding, Severity } from "../types.js";

const SEVERITY_ORDER: Record<Severity, number> = { critical: 0, high: 1, medium: 2, low: 3 };

/** Merges the deterministic and semantic tracks into one severity-ordered list (HLD §3). */
export function mergeFindings(...groups: Finding[][]): Finding[] {
  return groups.flat().sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
}
