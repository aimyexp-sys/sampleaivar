import type { ElementHandle } from "playwright";

export interface AxNode {
  role: string;
  name: string;
}

/**
 * Practical accessible role/name computation. Playwright removed page.accessibility.snapshot()
 * (the legacy AX-tree API) in newer releases, so this reimplements just enough of the accessible
 * name algorithm in-page for the healing engine's role+name signal — not full WAI-ARIA compliance.
 */
export async function getElementAxNode(handle: ElementHandle): Promise<AxNode> {
  return handle.evaluate((node) => {
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    const inputType = tag === "input" ? (el as HTMLInputElement).type : "";
    const roleByTag: Record<string, string> = { button: "button", a: "link", img: "img", h1: "heading", h2: "heading", h3: "heading" };
    const inputRole = inputType === "submit" || inputType === "button" ? "button" : "textbox";
    const role = el.getAttribute("role") || (tag === "input" ? inputRole : roleByTag[tag] || tag);

    const labelledBy = el.getAttribute("aria-labelledby");
    const labelledText = labelledBy ? document.getElementById(labelledBy)?.textContent?.trim() : "";
    const associatedLabel = el.id ? document.querySelector(`label[for="${el.id}"]`)?.textContent?.trim() : "";

    const name =
      el.getAttribute("aria-label") ||
      labelledText ||
      associatedLabel ||
      el.textContent?.trim() ||
      el.getAttribute("alt") ||
      el.getAttribute("placeholder") ||
      "";

    return { role, name };
  });
}
