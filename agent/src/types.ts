export type StepMode = "scripted" | "exploratory";

export type FindingCategory =
  | "functional"
  | "layout"
  | "color_typography"
  | "accessibility"
  | "ux";

export type Severity = "critical" | "high" | "medium" | "low";

export type HealDecision = "auto" | "flag" | "escalate";

export type StepAction = "navigate" | "click" | "fill" | "assertText" | "resize" | "pressKey";

export interface BoundingBoxRelative {
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
}

/** One element the agent cares about. What a heal is compared against (HLD §5). */
export interface ElementFingerprint {
  id: string;
  flowId: string;
  stepId: string;
  role: string;
  accessibleName: string;
  text: string;
  selectorHistory: string[];
  bboxRelative: BoundingBoxRelative;
  styleSignature: Record<string, string>;
  cropHash: string;
  confidenceHistory: number[];
  lastConfirmedAt: string;
}

export interface Step {
  id: string;
  action: StepAction;
  targetFingerprintId?: string;
  params?: Record<string, unknown>;
  mode: StepMode;
}

export interface TestFlow {
  id: string;
  name: string;
  steps: Step[];
}

export interface Finding {
  id: string;
  category: FindingCategory;
  severity: Severity;
  expected: string;
  actual: string;
  evidence: string[];
  confidence: number;
  stepId?: string;
  timestamp: string;
}

export interface SignalScore {
  name: string;
  score: number;
  evidence: string;
}

export interface HealingEvent {
  id: string;
  fingerprintId: string;
  runId: string;
  failedSelector: string;
  signals: SignalScore[];
  winningSignal: string;
  score: number;
  decision: HealDecision;
  newSelector?: string;
  timestamp: string;
}
