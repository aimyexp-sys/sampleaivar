import Anthropic from "@anthropic-ai/sdk";
import type { Finding, Severity } from "../types.js";
import type { DesignTokens } from "./reference.js";
import { config } from "../config.js";

const SEMANTIC_SYSTEM_PROMPT = `You are a senior UX/visual QA reviewer. You are given a screenshot
of a live web page and a JSON design spec. Identify deviations from the spec, or — if nothing is
off-spec — general UX quality issues (e.g. a primary action below the fold, unclear error states).
Respond with ONLY a JSON array, each item: {"category": "layout"|"color_typography"|"accessibility"|"ux",
"severity": "critical"|"high"|"medium"|"low", "expected": string, "actual": string, "confidence": number 0-1}.
Return [] if nothing notable. No prose outside the JSON array.`;

interface RawSemanticFinding {
  category: string;
  severity: string;
  expected: string;
  actual: string;
  confidence: number;
}

/** No-ops without an API key — the deterministic track still runs on its own (see README). */
export async function runSemanticDesignCheck(screenshot: Buffer, tokens: DesignTokens, pageLabel: string): Promise<Finding[]> {
  if (!config.anthropicApiKey) return [];

  const client = new Anthropic({ apiKey: config.anthropicApiKey });
  const response = await client.messages.create({
    model: config.claudeModel,
    max_tokens: 1024,
    system: SEMANTIC_SYSTEM_PROMPT,
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: `Page: ${pageLabel}\nDesign spec: ${JSON.stringify(tokens)}` },
          { type: "image", source: { type: "base64", media_type: "image/png", data: screenshot.toString("base64") } },
        ],
      },
    ],
  });

  const textBlock = response.content.find((block) => block.type === "text");
  if (!textBlock || textBlock.type !== "text") return [];

  let parsed: RawSemanticFinding[];
  try {
    parsed = JSON.parse(textBlock.text);
  } catch {
    return []; // model didn't return valid JSON — fail closed rather than fabricate a finding
  }

  return parsed.map((item, index) => ({
    id: `finding_semantic_${Date.now()}_${index}`,
    category: item.category as Finding["category"],
    severity: item.severity as Severity,
    expected: item.expected,
    actual: item.actual,
    evidence: [`semantic review of ${pageLabel}`],
    confidence: item.confidence,
    timestamp: new Date().toISOString(),
  }));
}
