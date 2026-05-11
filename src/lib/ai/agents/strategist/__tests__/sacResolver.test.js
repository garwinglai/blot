import { describe, it, expect } from "vitest";
import { resolveSac, isSacActive, restrictionsByScope } from "../sacResolver";

describe("resolveSac", () => {
  it("returns STANDARD regime for non-SAC industry", () => {
    const sac = resolveSac("Fashion & Apparel", null);
    expect(sac.regime).toBe("STANDARD");
    expect(sac.categories).toEqual([]);
    expect(sac.restrictions).toEqual([]);
    expect(sac.requires_sub_niche).toBe(false);
    expect(sac.sub_niche_pending).toBe(false);
  });

  it("returns STANDARD regime for unknown industry", () => {
    const sac = resolveSac("Made-up Industry", null);
    expect(sac.regime).toBe("STANDARD");
  });

  it("returns STANDARD for null industry", () => {
    const sac = resolveSac(null, null);
    expect(sac.regime).toBe("STANDARD");
    expect(sac.industry_label).toBeNull();
  });

  describe("mandatory SAC industries (no sub_niche question)", () => {
    it("Real Estate auto-applies HOUSING SAC even without sub-niche answer", () => {
      const sac = resolveSac("Real Estate", null);
      expect(sac.regime).toBe("SPECIAL_AD_CATEGORY");
      expect(sac.categories).toContain("HOUSING");
      expect(sac.requires_sub_niche).toBe(true);  // Real Estate has BOTH
      expect(sac.sub_niche_pending).toBe(true);
      expect(sac.restrictions.length).toBeGreaterThan(0);
    });

    it("Political auto-applies ISSUES_ELECTIONS_POLITICS, no sub-niche needed", () => {
      const sac = resolveSac("Political, Advocacy & Issues", null);
      expect(sac.regime).toBe("SPECIAL_AD_CATEGORY");
      expect(sac.categories).toEqual(["ISSUES_ELECTIONS_POLITICS"]);
      expect(sac.requires_sub_niche).toBe(false);
      expect(sac.sub_niche_pending).toBe(false);
    });

    it("Employment auto-applies EMPLOYMENT, no sub-niche needed", () => {
      const sac = resolveSac("Employment & Recruiting", null);
      expect(sac.regime).toBe("SPECIAL_AD_CATEGORY");
      expect(sac.categories).toEqual(["EMPLOYMENT"]);
      expect(sac.requires_sub_niche).toBe(false);
    });

    it("Gambling auto-applies ONLINE_GAMBLING_AND_GAMING", () => {
      const sac = resolveSac("Gambling, Lottery & Sweepstakes", null);
      expect(sac.regime).toBe("SPECIAL_AD_CATEGORY");
      expect(sac.categories).toEqual(["ONLINE_GAMBLING_AND_GAMING"]);
    });
  });

  describe("conditional SAC industries (sub_niche refines)", () => {
    it("Legal Services with debt_relief sub-niche adds CREDIT", () => {
      const sac = resolveSac("Legal Services", "debt_relief");
      expect(sac.regime).toBe("SPECIAL_AD_CATEGORY");
      expect(sac.categories).toContain("CREDIT");
      expect(sac.sub_niche_pending).toBe(false);
    });

    it("Legal Services with standard_legal sub-niche stays STANDARD", () => {
      const sac = resolveSac("Legal Services", "standard_legal");
      expect(sac.regime).toBe("STANDARD");
      expect(sac.categories).toEqual([]);
    });

    it("Finance & Insurance with credit_products triggers CREDIT", () => {
      const sac = resolveSac("Finance & Insurance", "credit_products");
      expect(sac.regime).toBe("SPECIAL_AD_CATEGORY");
      expect(sac.categories).toContain("CREDIT");
    });

    it("Finance & Insurance with insurance_only stays STANDARD", () => {
      const sac = resolveSac("Finance & Insurance", "insurance_only");
      expect(sac.regime).toBe("STANDARD");
    });

    it("Real Estate with mortgage_financing applies BOTH HOUSING and CREDIT", () => {
      const sac = resolveSac("Real Estate", "mortgage_financing");
      expect(sac.regime).toBe("SPECIAL_AD_CATEGORY");
      expect(sac.categories).toContain("HOUSING");
      expect(sac.categories).toContain("CREDIT");
    });

    it("Mobile Apps & Games with real_money_gambling triggers ONLINE_GAMBLING_AND_GAMING", () => {
      const sac = resolveSac("Mobile Apps & Games", "real_money_gambling");
      expect(sac.regime).toBe("SPECIAL_AD_CATEGORY");
      expect(sac.categories).toContain("ONLINE_GAMBLING_AND_GAMING");
    });
  });

  describe("restrictions list", () => {
    it("Real Estate (HOUSING) includes audience, geo, demographics, creative scopes", () => {
      const sac = resolveSac("Real Estate", "listing_only");
      const scopes = new Set(sac.restrictions.map((r) => r.scope));
      expect(scopes.has("audience")).toBe(true);
      expect(scopes.has("geo")).toBe(true);
      expect(scopes.has("demographics")).toBe(true);
      expect(scopes.has("cost")).toBe(true);
    });

    it("dedups identical restrictions across multi-category SAC", () => {
      const sac = resolveSac("Real Estate", "mortgage_financing");
      // HOUSING + CREDIT both block lookalikes — should appear once
      const lookalikeCount = sac.restrictions.filter((r) =>
        r.scope === "audience" && /lookalike/i.test(r.text)
      ).length;
      expect(lookalikeCount).toBe(1);
    });

    it("opener strings are present for SAC industries", () => {
      const sac = resolveSac("Real Estate", null);
      expect(sac.openers.length).toBeGreaterThan(0);
      expect(sac.openers[0]).toMatch(/HOUSING/);
    });
  });
});

describe("isSacActive", () => {
  it("true when regime is SPECIAL_AD_CATEGORY with categories", () => {
    expect(isSacActive(resolveSac("Real Estate", null))).toBe(true);
  });
  it("false for STANDARD regime", () => {
    expect(isSacActive(resolveSac("Fashion & Apparel", null))).toBe(false);
  });
  it("false for null/undefined", () => {
    expect(isSacActive(null)).toBe(false);
    expect(isSacActive(undefined)).toBe(false);
  });
});

describe("restrictionsByScope", () => {
  it("filters audience restrictions only", () => {
    const sac = resolveSac("Real Estate", "listing_only");
    const audOnly = restrictionsByScope(sac, "audience");
    expect(audOnly.every((r) => r.scope === "audience")).toBe(true);
    expect(audOnly.length).toBeGreaterThan(0);
  });
  it("returns empty for unknown scope", () => {
    const sac = resolveSac("Real Estate", "listing_only");
    expect(restrictionsByScope(sac, "made_up_scope")).toEqual([]);
  });
});
