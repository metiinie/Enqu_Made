import { describe, expect, it } from "vitest";

import {
  EAT_TIME_ZONE,
  formatEatDate,
  getAllTimeBounds,
  getMonthBoundsEat,
  getWeekBoundsEat,
} from "@/lib/dates";

describe("Africa/Addis_Ababa (EAT) date boundaries", () => {
  it("exposes the canonical EAT time zone", () => {
    expect(EAT_TIME_ZONE).toBe("Africa/Addis_Ababa");
  });

  it("splits Monday-start weeks accurately across midnight EAT (21:00 UTC)", () => {
    // 2026-03-01 20:59:59 UTC == 2026-03-01 23:59:59 EAT (Sunday end of week)
    const sundayEndUtc = new Date("2026-03-01T20:59:59.000Z");
    // 2026-03-01 21:00:00 UTC == 2026-03-02 00:00:00 EAT (Monday start of new week)
    const mondayStartUtc = new Date("2026-03-01T21:00:00.000Z");

    const prevWeek = getWeekBoundsEat(sundayEndUtc, "MON");
    const nextWeek = getWeekBoundsEat(mondayStartUtc, "MON");

    expect(prevWeek.startUtc.toISOString()).toBe("2026-02-22T21:00:00.000Z");
    expect(prevWeek.nextStartUtc?.toISOString()).toBe("2026-03-01T21:00:00.000Z");
    expect(nextWeek.startUtc.toISOString()).toBe("2026-03-01T21:00:00.000Z");
    expect(nextWeek.nextStartUtc?.toISOString()).toBe("2026-03-08T21:00:00.000Z");
  });

  it("supports Sunday-start weeks", () => {
    // 2026-03-01 09:00:00 UTC == 2026-03-01 12:00:00 EAT (Sunday)
    const sundayNoonEat = new Date("2026-03-01T09:00:00.000Z");
    const bounds = getWeekBoundsEat(sundayNoonEat, "SUN");

    expect(bounds.startUtc.toISOString()).toBe("2026-02-28T21:00:00.000Z");
    expect(bounds.nextStartUtc?.toISOString()).toBe("2026-03-07T21:00:00.000Z");
  });

  it("handles month boundaries around midnight EAT including leap years and year rollover", () => {
    const feb29EndEat = new Date("2024-02-29T20:59:59.000Z");
    const mar1StartEat = new Date("2024-02-29T21:00:00.000Z");

    const febBounds = getMonthBoundsEat(feb29EndEat);
    const marBounds = getMonthBoundsEat(mar1StartEat);

    expect(febBounds.startUtc.toISOString()).toBe("2024-01-31T21:00:00.000Z");
    expect(febBounds.nextStartUtc?.toISOString()).toBe(marBounds.startUtc.toISOString());
    expect(marBounds.startUtc.toISOString()).toBe("2024-02-29T21:00:00.000Z");

    const dec31EndEat = new Date("2025-12-31T20:59:59.000Z");
    const jan1StartEat = new Date("2025-12-31T21:00:00.000Z");
    expect(getMonthBoundsEat(dec31EndEat).nextStartUtc?.toISOString()).toBe(
      getMonthBoundsEat(jan1StartEat).startUtc.toISOString()
    );
  });

  it("formats dates in Africa/Addis_Ababa and returns epoch for ALL_TIME", () => {
    // 2026-03-01T22:00:00Z is already March 2 in EAT
    expect(formatEatDate(new Date("2026-03-01T22:00:00.000Z"))).toBe("Mar 2, 2026");

    const allTime = getAllTimeBounds();
    expect(allTime.startUtc.toISOString()).toBe("1970-01-01T00:00:00.000Z");
    expect(allTime.endUtc).toBeNull();
  });
});
