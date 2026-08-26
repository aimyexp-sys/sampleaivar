import fs from "node:fs";
import YAML from "yaml";

export interface DesignTokens {
  colors: { primary: string; ink: string; background: string };
  typography: { fontFamily: string; baseSizePx: number };
  layout: { navAlignment: string; minTapTargetPx: number; maxContentWidthPx: number };
  accessibility: { minContrastRatio: number; requireAltText: boolean; requireLabelForInputs: boolean };
  breakpoints: { mobileMaxPx: number };
}

export function loadDesignTokens(filePath: string): DesignTokens {
  return YAML.parse(fs.readFileSync(filePath, "utf-8")) as DesignTokens;
}
