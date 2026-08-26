import type { Page } from "playwright";
import AxeBuilder from "@axe-core/playwright";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";
import type { Finding, Severity } from "../types.js";
import type { DesignTokens } from "./reference.js";

const COLOR_TOLERANCE = 12;
const AXE_SEVERITY: Record<string, Severity> = { critical: "critical", serious: "high", moderate: "medium", minor: "low" };

function newFindingId(kind: string): string {
  return `finding_${kind}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function parseRgb(value: string): { r: number; g: number; b: number } | null {
  const match = value.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  return match ? { r: Number(match[1]), g: Number(match[2]), b: Number(match[3]) } : null;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const value = parseInt(hex.replace("#", ""), 16);
  return { r: (value >> 16) & 255, g: (value >> 8) & 255, b: value & 255 };
}

function colorsMatch(computed: string, hex: string): boolean {
  const rgb = parseRgb(computed);
  if (!rgb) return false;
  const target = hexToRgb(hex);
  return (
    Math.abs(rgb.r - target.r) <= COLOR_TOLERANCE &&
    Math.abs(rgb.g - target.g) <= COLOR_TOLERANCE &&
    Math.abs(rgb.b - target.b) <= COLOR_TOLERANCE
  );
}

/** Compares every button's computed background against the spec's primary color token. */
async function checkColorTokens(page: Page, tokens: DesignTokens): Promise<Finding[]> {
  const buttons = await page.$$("button");
  const findings: Finding[] = [];
  for (const button of buttons) {
    const [bg, label] = await Promise.all([
      button.evaluate((el) => window.getComputedStyle(el as Element).backgroundColor),
      button.innerText().catch(() => ""),
    ]);
    if (!colorsMatch(bg, tokens.colors.primary)) {
      findings.push({
        id: newFindingId("color"),
        category: "color_typography",
        severity: "medium",
        expected: `Button background matches spec primary ${tokens.colors.primary}`,
        actual: `Computed background ${bg} on button "${label.trim()}"`,
        evidence: [bg],
        confidence: 0.9,
        timestamp: new Date().toISOString(),
      });
    }
  }
  return findings;
}

/** Flags a price-summary/CTA overlap at the current viewport — the seeded narrow-viewport regression. */
async function checkLayoutOverlap(page: Page): Promise<Finding[]> {
  const summary = await page.$(".price-summary");
  const cta = await page.$(".btn-checkout");
  if (!summary || !cta) return [];
  const [summaryBox, ctaBox] = await Promise.all([summary.boundingBox(), cta.boundingBox()]);
  if (!summaryBox || !ctaBox) return [];
  const overlaps = summaryBox.y < ctaBox.y + ctaBox.height && summaryBox.y + summaryBox.height > ctaBox.y;
  if (!overlaps) return [];
  return [
    {
      id: newFindingId("layout"),
      category: "layout",
      severity: "high",
      expected: "Price summary and the primary CTA do not overlap at narrow viewports",
      actual: `Price summary (y ${summaryBox.y.toFixed(0)}-${(summaryBox.y + summaryBox.height).toFixed(0)}) overlaps CTA (y ${ctaBox.y.toFixed(0)}-${(ctaBox.y + ctaBox.height).toFixed(0)})`,
      evidence: [],
      confidence: 0.95,
      timestamp: new Date().toISOString(),
    },
  ];
}

async function runAxeCheck(page: Page): Promise<Finding[]> {
  const results = await new AxeBuilder({ page }).analyze();
  return results.violations.map((violation) => ({
    id: newFindingId(`axe_${violation.id}`),
    category: "accessibility",
    severity: AXE_SEVERITY[violation.impact ?? "minor"] ?? "low",
    expected: violation.help,
    actual: `${violation.nodes.length} element(s) affected: ${violation.nodes[0]?.target.join(" ") ?? ""}`,
    evidence: [violation.helpUrl],
    confidence: 0.95,
    timestamp: new Date().toISOString(),
  }));
}

export async function runDeterministicChecks(page: Page, tokens: DesignTokens): Promise<Finding[]> {
  const [colorFindings, layoutFindings, axeFindings] = await Promise.all([
    checkColorTokens(page, tokens),
    checkLayoutOverlap(page),
    runAxeCheck(page),
  ]);
  return [...colorFindings, ...layoutFindings, ...axeFindings];
}

/** Optional: activates once PNGs exist under design-reference/screenshots/ at matching dimensions. */
export function pixelDiffAgainstReference(liveScreenshot: Buffer, referenceScreenshot: Buffer): { diffRatio: number } | null {
  const live = PNG.sync.read(liveScreenshot);
  const reference = PNG.sync.read(referenceScreenshot);
  if (live.width !== reference.width || live.height !== reference.height) return null;
  const diff = new PNG({ width: live.width, height: live.height });
  const diffPixels = pixelmatch(live.data, reference.data, diff.data, live.width, live.height, { threshold: 0.1 });
  return { diffRatio: diffPixels / (live.width * live.height) };
}
