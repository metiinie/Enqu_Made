import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

export const DESIGN_TOKENS = {
  clay: "#B5573A",
  clayStrong: "#9A4528",
  charcoal: "#2B2B2B",
  muted: "#5F5A52",
  offwhite: "#FAF7F2",
  sand: "#EFE8DC",
  gold: "#C9A227",
  green: "#4F7A4A",
  greenStrong: "#3F6A3A",
  danger: "#B3261E",
  focus: "#1F4FD8",
  white: "#FFFFFF",
} as const;

function parseHexChannel(hex: string, offset: number): number {
  const srgb = parseInt(hex.slice(offset, offset + 2), 16) / 255;
  return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(hex: string): number {
  const clean = hex.replace("#", "").trim();
  const r = parseHexChannel(clean, 0);
  const g = parseHexChannel(clean, 2);
  const b = parseHexChannel(clean, 4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(foregroundHex: string, backgroundHex: string): number {
  const l1 = relativeLuminance(foregroundHex);
  const l2 = relativeLuminance(backgroundHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

describe("WCAG 2.1 AA design token contrast (docs/DESIGN.md §1)", () => {
  it("keeps globals.css synced with the canonical v2 token hex values", () => {
    const cssPath = resolve(process.cwd(), "src/app/globals.css");
    const css = readFileSync(cssPath, "utf-8").toLowerCase();

    expect(css).toContain("--clay: #b5573a;");
    expect(css).toContain("--clay-strong: #9a4528;");
    expect(css).toContain("--charcoal: #2b2b2b;");
    expect(css).toContain("--muted: #5f5a52;");
    expect(css).toContain("--offwhite: #faf7f2;");
    expect(css).toContain("--sand: #efe8dc;");
    expect(css).toContain("--gold: #c9a227;");
    expect(css).toContain("--green: #4f7a4a;");
    expect(css).toContain("--green-strong: #3f6a3a;");
    expect(css).toContain("--danger: #b3261e;");
    expect(css).toContain("--focus: #1f4fd8;");
  });

  it("satisfies >= 4.5:1 AA contrast for every allowed text/fill pair", () => {
    expect(contrastRatio(DESIGN_TOKENS.charcoal, DESIGN_TOKENS.offwhite)).toBeGreaterThanOrEqual(
      4.5
    );
    expect(contrastRatio(DESIGN_TOKENS.charcoal, DESIGN_TOKENS.sand)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(DESIGN_TOKENS.muted, DESIGN_TOKENS.offwhite)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(DESIGN_TOKENS.muted, DESIGN_TOKENS.sand)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(DESIGN_TOKENS.white, DESIGN_TOKENS.clay)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(DESIGN_TOKENS.clayStrong, DESIGN_TOKENS.offwhite)).toBeGreaterThanOrEqual(
      4.5
    );
    expect(contrastRatio(DESIGN_TOKENS.clayStrong, DESIGN_TOKENS.sand)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(DESIGN_TOKENS.charcoal, DESIGN_TOKENS.gold)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(DESIGN_TOKENS.white, DESIGN_TOKENS.green)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(DESIGN_TOKENS.greenStrong, DESIGN_TOKENS.sand)).toBeGreaterThanOrEqual(
      4.5
    );
    expect(contrastRatio(DESIGN_TOKENS.white, DESIGN_TOKENS.danger)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(DESIGN_TOKENS.danger, DESIGN_TOKENS.offwhite)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(DESIGN_TOKENS.focus, DESIGN_TOKENS.offwhite)).toBeGreaterThanOrEqual(4.5);
  });
});
