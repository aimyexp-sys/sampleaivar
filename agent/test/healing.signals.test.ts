import { describe, test, expect } from "vitest";
import { scoreSignals } from "../src/healing/signals.js";
import type { ElementFingerprint } from "../src/types.js";
import type { ElementSnapshot } from "../src/perception/capture.js";

function makeFingerprint(overrides: Partial<ElementFingerprint> = {}): ElementFingerprint {
  return {
    id: "fp1",
    flowId: "flow1",
    stepId: "step1",
    role: "button",
    accessibleName: "Apply Coupon",
    text: "Apply Coupon",
    selectorHistory: [".cta-primary-lg"],
    bboxRelative: { xPct: 0.65, yPct: 0.27, wPct: 0.11, hPct: 0.055 },
    styleSignature: {},
    cropHash: "abc123",
    confidenceHistory: [],
    lastConfirmedAt: new Date().toISOString(),
    ...overrides,
  };
}

function makeCandidate(overrides: Partial<ElementSnapshot> = {}): ElementSnapshot {
  return {
    outerHTML: "<button>Apply Coupon</button>",
    text: "Apply Coupon",
    role: "button",
    accessibleName: "Apply Coupon",
    boundingBoxRelative: { xPct: 0.65, yPct: 0.27, wPct: 0.11, hPct: 0.055 },
    styleSignature: {},
    screenshot: Buffer.alloc(0),
    ...overrides,
  };
}

describe("scoreSignals", () => {
  test("scores role+name and text match near 1.0 when role, name, and text all match exactly", () => {
    // Arrange
    const fingerprint = makeFingerprint();
    const candidate = makeCandidate();

    // Act
    const { signals } = scoreSignals(fingerprint, candidate, "abc123");

    // Assert
    expect(signals.find((s) => s.name === "role+name")?.score).toBeCloseTo(1, 5);
    expect(signals.find((s) => s.name === "text match")?.score).toBeCloseTo(1, 5);
  });

  test("gives a zero position score when the candidate has moved far from the fingerprint's location", () => {
    // Arrange
    const fingerprint = makeFingerprint({ bboxRelative: { xPct: 0.1, yPct: 0.1, wPct: 0.1, hPct: 0.05 } });
    const candidate = makeCandidate({ boundingBoxRelative: { xPct: 0.9, yPct: 0.9, wPct: 0.1, hPct: 0.05 } });

    // Act
    const { signals } = scoreSignals(fingerprint, candidate, "abc123");

    // Assert
    expect(signals.find((s) => s.name === "position")?.score).toBe(0);
  });

  test("gives a neutral 0.5 history score for a fingerprint that has never healed before", () => {
    // Arrange
    const fingerprint = makeFingerprint({ confidenceHistory: [] });
    const candidate = makeCandidate();

    // Act
    const { signals } = scoreSignals(fingerprint, candidate, "abc123");

    // Assert
    expect(signals.find((s) => s.name === "history")?.score).toBe(0.5);
  });

  test("returns a lower total score when role, name, and text all differ from the fingerprint", () => {
    // Arrange
    const fingerprint = makeFingerprint();
    const matched = makeCandidate();
    const mismatched = makeCandidate({ role: "link", accessibleName: "Continue", text: "Continue" });

    // Act
    const matchedResult = scoreSignals(fingerprint, matched, "abc123");
    const mismatchedResult = scoreSignals(fingerprint, mismatched, "abc123");

    // Assert
    expect(mismatchedResult.total).toBeLessThan(matchedResult.total);
  });
});
