import { describe, expect, it } from "vitest";

import { CURRENCY, ensureMinorInt, etb } from "@/lib/money";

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

  it("rejects non-integer floats and NaN", () => {
    expect(() => ensureMinorInt(12.5)).toThrow(TypeError);
    expect(() => etb(Number.NaN)).toThrow(TypeError);
  });
});
