import fs from "node:fs";
import path from "node:path";
import type { Finding, HealingEvent, StepMode } from "../types.js";

export type ArgusEvent =
  | { type: "run_started"; runId: string; flowId: string; timestamp: string }
  | { type: "step_executed"; runId: string; stepId: string; action: string; mode: StepMode; usedCache: boolean; reason?: string; timestamp: string }
  | { type: "healing"; runId: string; event: HealingEvent }
  | { type: "finding"; runId: string; finding: Finding }
  | { type: "run_completed"; runId: string; timestamp: string };

export interface EventLog {
  append(event: ArgusEvent): void;
  all(): ArgusEvent[];
}

class FileEventLog implements EventLog {
  private events: ArgusEvent[] = [];

  constructor(private readonly filePath: string) {}

  append(event: ArgusEvent): void {
    this.events = [...this.events, event];
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    fs.writeFileSync(this.filePath, JSON.stringify(this.events, null, 2));
  }

  all(): ArgusEvent[] {
    return this.events;
  }
}

export function createEventLog(filePath: string): EventLog {
  return new FileEventLog(filePath);
}

export interface RunSummary {
  runId: string;
  flowId: string;
  startedAt: string;
  completedAt?: string;
  steps: Array<{ stepId: string; action: string; mode: StepMode; usedCache: boolean; reason?: string }>;
  healingEvents: HealingEvent[];
  findings: Finding[];
}

/** The report is a rendering of this log, not a separate write path (HLD §1/§7). */
export function summarizeRun(events: ArgusEvent[]): RunSummary {
  const started = events.find((e): e is Extract<ArgusEvent, { type: "run_started" }> => e.type === "run_started");
  const completed = events.find((e): e is Extract<ArgusEvent, { type: "run_completed" }> => e.type === "run_completed");

  return {
    runId: started?.runId ?? "unknown",
    flowId: started?.flowId ?? "unknown",
    startedAt: started?.timestamp ?? new Date().toISOString(),
    completedAt: completed?.timestamp,
    steps: events
      .filter((e): e is Extract<ArgusEvent, { type: "step_executed" }> => e.type === "step_executed")
      .map(({ stepId, action, mode, usedCache, reason }) => ({ stepId, action, mode, usedCache, reason })),
    healingEvents: events
      .filter((e): e is Extract<ArgusEvent, { type: "healing" }> => e.type === "healing")
      .map((e) => e.event),
    findings: events
      .filter((e): e is Extract<ArgusEvent, { type: "finding" }> => e.type === "finding")
      .map((e) => e.finding),
  };
}
