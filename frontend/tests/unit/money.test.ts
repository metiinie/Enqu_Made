import { describe, expect, it } from "vitest";

import {
  CURRENCY,
  applyBps,
  computeCommissionMinor,
  computeListingPriceMinor,
  ensureMinorInt,
  etb,
  formatCommissionPercent,
  formatMinorForInput,
  parseEtbToMinor,
} from "@/lib/money";

describe("money helpers", () => {
  it("uses ETB currency", () => {
    expect(CURRENCY).toBe("ETB");
  });

  it("formats whole ETB amounts without trailing decimals", () => {
    expect(etb(0)).toBe("ETB 0");
    expect(etb(125000)).toBe("ETB 1,250");
    expect(etb(10000000)).toBe("ETB 100,000");
  });

  it("formats non-zero santim with two decimal digits", () => {
    expect(etb(50)).toBe("ETB 0.50");
    expect(etb(125005)).toBe("ETB 1,250.05");
    expect(etb(125050)).toBe("ETB 1,250.50");
  });

  it("formats negative santim values cleanly", () => {
    expect(etb(-125000)).toBe("-ETB 1,250");
    expect(etb(-50)).toBe("-ETB 0.50");
  });

  it("parses ETB form input strings into exact integer santim without float drift", () => {
    expect(parseEtbToMinor("0")).toBe(0);
    expect(parseEtbToMinor("1250")).toBe(125000);
    expect(parseEtbToMinor("1250.5")).toBe(125050);
    expect(parseEtbToMinor("1250.05")).toBe(125005);
    expect(parseEtbToMinor("19.99")).toBe(1999);
    expect(formatMinorForInput(125000)).toBe("1250");
    expect(formatMinorForInput(125050)).toBe("1250.50");
  });

  it("rejects non-integer floats, NaN, and malformed ETB strings", () => {
    expect(() => ensureMinorInt(12.5)).toThrow(TypeError);
    expect(() => etb(Number.NaN)).toThrow(TypeError);
    expect(() => parseEtbToMinor("12.999")).toThrow();
    expect(() => parseEtbToMinor("-10")).toThrow();
    expect(() => parseEtbToMinor("abc")).toThrow();
  });

  it("computes integer basis-point commissions with half-up rounding", () => {
    expect(applyBps(100_000, 500)).toBe(5_000);
    expect(computeCommissionMinor(100_000, 500)).toBe(5_000);
    expect(computeListingPriceMinor(100_000, 500)).toBe(105_000);
    expect(computeCommissionMinor(100, 500)).toBe(5);
    expect(computeCommissionMinor(100_000, 0)).toBe(0);
    expect(formatCommissionPercent(500)).toBe("5%");
    expect(formatCommissionPercent(1250)).toBe("12.5%");
  });
});
