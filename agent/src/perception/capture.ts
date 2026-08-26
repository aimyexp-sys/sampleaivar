import type { Page, ElementHandle } from "playwright";
import type { BoundingBoxRelative } from "../types.js";
import { getElementAxNode } from "./axSnapshot.js";

const STYLE_PROPERTIES = ["color", "background-color", "font-size", "font-weight", "border-radius", "min-height"];

export interface ElementSnapshot {
  outerHTML: string;
  text: string;
  role: string;
  accessibleName: string;
  boundingBoxRelative: BoundingBoxRelative;
  styleSignature: Record<string, string>;
  screenshot: Buffer;
}

function toRelativeBox(box: { x: number; y: number; width: number; height: number } | null, viewport: { width: number; height: number }): BoundingBoxRelative {
  if (!box) return { xPct: 0, yPct: 0, wPct: 0, hPct: 0 };
  return {
    xPct: box.x / viewport.width,
    yPct: box.y / viewport.height,
    wPct: box.width / viewport.width,
    hPct: box.height / viewport.height,
  };
}

export async function captureElementSnapshot(page: Page, handle: ElementHandle): Promise<ElementSnapshot> {
  const [box, viewport, axNode, outerHTML, text, screenshot] = await Promise.all([
    handle.boundingBox(),
    Promise.resolve(page.viewportSize() ?? { width: 1280, height: 800 }),
    getElementAxNode(handle),
    handle.evaluate((el) => (el as Element).outerHTML),
    handle.innerText().catch(() => ""),
    handle.screenshot().catch(() => Buffer.alloc(0)),
  ]);

  const styleSignature: Record<string, string> = await handle.evaluate(
    (el, props: string[]) => {
      const computed = window.getComputedStyle(el as Element);
      const out: Record<string, string> = {};
      for (const prop of props) out[prop] = computed.getPropertyValue(prop);
      return out;
    },
    STYLE_PROPERTIES
  );

  return {
    outerHTML,
    text: text.trim(),
    role: axNode?.role ?? "",
    accessibleName: axNode?.name ?? "",
    boundingBoxRelative: toRelativeBox(box, viewport),
    styleSignature,
    screenshot,
  };
}

export async function capturePageScreenshot(page: Page): Promise<Buffer> {
  return page.screenshot({ fullPage: true });
}
