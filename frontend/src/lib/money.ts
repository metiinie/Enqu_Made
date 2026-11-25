/**
 * Money helpers for Enku Made.
 * All amounts are integer santim (1 ETB = 100 santim). Never pass floats.
 */

export const CURRENCY = "ETB" as const;
const MINOR_PER_MAJOR = 100;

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
