import type { ElementFingerprint, SignalScore } from "../types.js";
import type { ElementSnapshot } from "../perception/capture.js";
import { hashSimilarity } from "../fingerprint/hash.js";

export const SIGNAL_WEIGHTS = {
  roleName: 0.3,
  visual: 0.25,
  text: 0.2,
  position: 0.15,
  history: 0.1,
} as const;

const POSITION_TOLERANCE_PCT = 0.15;
const NEUTRAL_HISTORY_SCORE = 0.5;
const HISTORY_WINDOW = 3;

function textSimilarity(a: string, b: string): number {
  const normA = a.trim().toLowerCase();
  const normB = b.trim().toLowerCase();
  if (!normA || !normB) return 0;
  if (normA === normB) return 1;
  if (normA.includes(normB) || normB.includes(normA)) return 0.75;
  const setA = new Set(normA.split(/\s+/));
  const setB = new Set(normB.split(/\s+/));
  const overlap = [...setA].filter((token) => setB.has(token)).length;
  return (2 * overlap) / (setA.size + setB.size || 1);
}

function scoreRoleName(fingerprint: ElementFingerprint, candidate: ElementSnapshot): SignalScore {
  const roleMatch = fingerprint.role && fingerprint.role === candidate.role ? 0.5 : 0;
  const nameScore = textSimilarity(fingerprint.accessibleName, candidate.accessibleName) * 0.5;
  return {
    name: "role+name",
    score: roleMatch + nameScore,
    evidence: `${candidate.role || "(no role)"}, "${candidate.accessibleName || "(no name)"}"`,
  };
}

function scoreVisual(fingerprint: ElementFingerprint, candidateCropHash: string): SignalScore {
  const score = hashSimilarity(fingerprint.cropHash, candidateCropHash);
  return { name: "visual sim", score, evidence: `crop hash similarity ${score.toFixed(2)}` };
}

function scoreText(fingerprint: ElementFingerprint, candidate: ElementSnapshot): SignalScore {
  const score = textSimilarity(fingerprint.text, candidate.text);
  return { name: "text match", score, evidence: `"${candidate.text.slice(0, 40)}"` };
}

function scorePosition(fingerprint: ElementFingerprint, candidate: ElementSnapshot): SignalScore {
  const dx = fingerprint.bboxRelative.xPct - candidate.boundingBoxRelative.xPct;
  const dy = fingerprint.bboxRelative.yPct - candidate.boundingBoxRelative.yPct;
  const distance = Math.sqrt(dx * dx + dy * dy);
  const score = Math.max(0, 1 - distance / POSITION_TOLERANCE_PCT);
  return { name: "position", score, evidence: `shifted ${(distance * 100).toFixed(1)}% of viewport` };
}

function scoreHistory(fingerprint: ElementFingerprint): SignalScore {
  const history = fingerprint.confidenceHistory;
  const window = history.slice(-HISTORY_WINDOW);
  const score = window.length === 0 ? NEUTRAL_HISTORY_SCORE : window.reduce((sum, v) => sum + v, 0) / window.length;
  return { name: "history", score, evidence: `${history.length} prior heal(s)` };
}

/** HLD §2: confidence = 0.30·role_name + 0.25·visual_sim + 0.20·text_match + 0.15·position + 0.10·history */
export function scoreSignals(
  fingerprint: ElementFingerprint,
  candidate: ElementSnapshot,
  candidateCropHash: string
): { total: number; signals: SignalScore[] } {
  const roleName = scoreRoleName(fingerprint, candidate);
  const visual = scoreVisual(fingerprint, candidateCropHash);
  const text = scoreText(fingerprint, candidate);
  const position = scorePosition(fingerprint, candidate);
  const history = scoreHistory(fingerprint);

  const total =
    roleName.score * SIGNAL_WEIGHTS.roleName +
    visual.score * SIGNAL_WEIGHTS.visual +
    text.score * SIGNAL_WEIGHTS.text +
    position.score * SIGNAL_WEIGHTS.position +
    history.score * SIGNAL_WEIGHTS.history;

  return { total, signals: [roleName, visual, text, position, history] };
}
