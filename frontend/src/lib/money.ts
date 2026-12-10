/**
 * Money helpers for Enku Made.
 * All amounts are integer santim (1 ETB = 100 santim). Never pass floats.
 */

export const CURRENCY = "ETB" as const;
const MINOR_PER_MAJOR = 100;
const ETB_INPUT_REGEX = /^\s*(\d+)(?:\.(\d{1,2}))?\s*$/;

export function ensureMinorInt(value: number, fieldName = "amountMinor"): number {
  if (!Number.isSafeInteger(value)) {
    throw new TypeError(`${fieldName} must be a safe integer number of santim`);
  }
  return value;
}

export function etb(amountMinor: number): string {
  const checked = ensureMinorInt(amountMinor);
  const sign = checked < 0 ? "-" : "";
  const absMinor = Math.abs(checked);
  const major = Math.floor(absMinor / MINOR_PER_MAJOR);
  const minor = absMinor % MINOR_PER_MAJOR;
  const formattedMajor = major.toLocaleString("en-US");
  if (minor === 0) {
    return `${sign}${CURRENCY} ${formattedMajor}`;
  }
  return `${sign}${CURRENCY} ${formattedMajor}.${String(minor).padStart(2, "0")}`;
}

/**
 * Parse a user-entered ETB string (e.g. "1250" or "1250.50") into integer santim
 * without floating-point arithmetic.
 */
export function parseEtbToMinor(raw: string): number {
  const match = ETB_INPUT_REGEX.exec(raw);
  if (!match) {
    throw new ValueError("Enter a valid ETB amount (for example 1250 or 1250.50).");
  }
  const majorPart = Number.parseInt(match[1] ?? "0", 10);
  const decimals = (match[2] ?? "").padEnd(2, "0");
  const minorPart = decimals ? Number.parseInt(decimals, 10) : 0;
  const totalMinor = majorPart * MINOR_PER_MAJOR + minorPart;
  return ensureMinorInt(totalMinor, "priceMinor");
}

export function formatMinorForInput(amountMinor: number): string {
  const checked = ensureMinorInt(amountMinor);
  if (checked < 0) {
    throw new RangeError("Input amount cannot be negative");
  }
  const major = Math.floor(checked / MINOR_PER_MAJOR);
  const minor = checked % MINOR_PER_MAJOR;
  return minor === 0 ? String(major) : `${major}.${String(minor).padStart(2, "0")}`;
}

export function applyBps(amountMinor: number, bps: number): number {
  const checked = ensureMinorInt(amountMinor, "amountMinor");
  const checkedBps = ensureMinorInt(bps, "bps");
  if (checked < 0) {
    throw new RangeError("amountMinor cannot be negative");
  }
  if (checkedBps < 0) {
    throw new RangeError("bps cannot be negative");
  }
  return Math.floor((checked * checkedBps + 5_000) / 10_000);
}

export function computeCommissionMinor(basePriceMinor: number, commissionBps = 0): number {
  const checked = ensureMinorInt(basePriceMinor, "basePriceMinor");
  if (commissionBps <= 0) return 0;
  return applyBps(checked, commissionBps);
}

export function computeListingPriceMinor(basePriceMinor: number, commissionBps = 0): number {
  const checked = ensureMinorInt(basePriceMinor, "basePriceMinor");
  return ensureMinorInt(checked + computeCommissionMinor(checked, commissionBps), "listingPriceMinor");
}

export function formatCommissionPercent(commissionBps = 0): string {
  const checked = ensureMinorInt(commissionBps, "commissionBps");
  const pct = checked / 100;
  return Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(2).replace(/\.?0+$/, "")}%`;
}

class ValueError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ValueError";
  }
}
