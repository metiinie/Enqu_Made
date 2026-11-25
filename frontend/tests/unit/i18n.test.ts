import { describe, expect, it } from "vitest";

import { t } from "@/lib/i18n";

describe("i18n helper", () => {
  it("returns localized strings and interpolates parameters", () => {
    expect(t("brand.name")).toBe("Enku Made");
    expect(t("footer.copyright", { year: 2026 })).toContain("2026");
    expect(t("footer.copyright", { year: 2026 })).toContain("Africa/Addis_Ababa");
  });
});
