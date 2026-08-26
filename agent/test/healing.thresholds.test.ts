import { describe, test, expect } from "vitest";
import { decideFromScore, HEAL_AUTO_THRESHOLD, HEAL_ESCALATE_THRESHOLD } from "../src/healing/thresholds.js";

describe("decideFromScore", () => {
  test("returns auto at or above the auto threshold", () => {
    // Arrange / Act
    const decision = decideFromScore(HEAL_AUTO_THRESHOLD);
    // Assert
    expect(decision).toBe("auto");
  });

  test("returns flag between the escalate and auto thresholds", () => {
    // Arrange
    const midpoint = (HEAL_AUTO_THRESHOLD + HEAL_ESCALATE_THRESHOLD) / 2;
    // Act
    const decision = decideFromScore(midpoint);
    // Assert
    expect(decision).toBe("flag");
  });

  test("returns escalate below the escalate threshold, refusing to guess", () => {
    // Arrange / Act
    const decision = decideFromScore(HEAL_ESCALATE_THRESHOLD - 0.01);
    // Assert
    expect(decision).toBe("escalate");
  });
});
