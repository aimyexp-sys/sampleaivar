import type { HealDecision } from "../types.js";

export const HEAL_AUTO_THRESHOLD = 0.85;
export const HEAL_ESCALATE_THRESHOLD = 0.6;

/** HLD §2 confidence bands: auto-heal silently, auto-heal flagged, or escalate — never guess below 0.60. */
export function decideFromScore(score: number): HealDecision {
  if (score >= HEAL_AUTO_THRESHOLD) return "auto";
  if (score >= HEAL_ESCALATE_THRESHOLD) return "flag";
  return "escalate";
}
