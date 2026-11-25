/**
 * Date and ranking-period boundary helpers for Africa/Addis_Ababa (EAT, UTC+3, no DST).
 */

export const EAT_TIME_ZONE = "Africa/Addis_Ababa" as const;
const EAT_OFFSET_MS = 3 * 60 * 60 * 1000;

export type WeekStart = "MON" | "SUN";

export interface PeriodBounds {
  startUtc: Date;
  endUtc: Date | null;
  nextStartUtc: Date | null;
}

function getEatCalendarParts(date: Date): {
  year: number;
  month: number;
  day: number;
  dayOfWeek: number; // 0 = Sunday ... 6 = Saturday
} {
  if (Number.isNaN(date.getTime())) {
    throw new RangeError("Invalid Date supplied");
  }
  // Ethiopia (Africa/Addis_Ababa) is permanently UTC+3 with no DST.
  const shifted = new Date(date.getTime() + EAT_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth(), // 0-indexed
    day: shifted.getUTCDate(),
    dayOfWeek: shifted.getUTCDay(),
  };
}

function eatMidnightToUtc(year: number, monthIndex: number, day: number): Date {
  return new Date(Date.UTC(year, monthIndex, day, 0, 0, 0, 0) - EAT_OFFSET_MS);
}

export function getWeekBoundsEat(reference: Date, weekStartsOn: WeekStart = "MON"): PeriodBounds {
  const { year, month, day, dayOfWeek } = getEatCalendarParts(reference);
  const daysSinceStart = weekStartsOn === "MON" ? (dayOfWeek + 6) % 7 : dayOfWeek;

  const startUtc = eatMidnightToUtc(year, month, day - daysSinceStart);
  const nextStartUtc = eatMidnightToUtc(year, month, day - daysSinceStart + 7);
  const endUtc = new Date(nextStartUtc.getTime() - 1);

  return { startUtc, endUtc, nextStartUtc };
}

export function getMonthBoundsEat(reference: Date): PeriodBounds {
  const { year, month } = getEatCalendarParts(reference);
  const startUtc = eatMidnightToUtc(year, month, 1);
  const nextStartUtc =
    month === 11 ? eatMidnightToUtc(year + 1, 0, 1) : eatMidnightToUtc(year, month + 1, 1);
  const endUtc = new Date(nextStartUtc.getTime() - 1);

  return { startUtc, endUtc, nextStartUtc };
}

export function getAllTimeBounds(): PeriodBounds {
  return {
    startUtc: new Date(0),
    endUtc: null,
    nextStartUtc: null,
  };
}

export function formatEatDate(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: EAT_TIME_ZONE,
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(date);
}

export function formatEatDateTime(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: EAT_TIME_ZONE,
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}
