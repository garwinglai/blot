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

describe("potential_sac (conditional industries with sub-niche pending)", () => {
  // Regression: Finance & Insurance, Legal Services, Automotive Services,
  // Mobile Apps & Games, and Nonprofit & Charity all have null base SAC
  // but sub-niche options that can trigger SAC. Until the user picks,
  // Blot must still warn about what restrictions COULD apply — previously
  // these industries stayed silent because regime was "STANDARD".

  it("Finance & Insurance (sub-niche pending) exposes potential_sac with CREDIT path", () => {
    const sac = resolveSac("Finance & Insurance", null);
    expect(sac.regime).toBe("STANDARD");
    expect(sac.potential_sac).toBeTruthy();
    expect(sac.potential_sac.question).toMatch(/credit/i);
    expect(sac.potential_sac.paths.length).toBe(3);
    const creditPath = sac.potential_sac.paths.find((p) => p.categories.includes("CREDIT"));
    expect(creditPath).toBeTruthy();
    expect(creditPath.restrictions.length).toBeGreaterThan(0);
    expect(creditPath.restrictions.some((r) => r.scope === "audience")).toBe(true);
    expect(creditPath.restrictions.some((r) => r.scope === "cost")).toBe(true);
    // No-SAC path also surfaced so Blot can show both branches
    const noSacPath = sac.potential_sac.paths.find((p) => p.categories.length === 0);
    expect(noSacPath).toBeTruthy();
  });

  it("Legal Services (sub-niche pending) exposes potential_sac with debt_relief → CREDIT", () => {
    const sac = resolveSac("Legal Services", null);
    expect(sac.regime).toBe("STANDARD");
    expect(sac.potential_sac).toBeTruthy();
    const creditPath = sac.potential_sac.paths.find((p) => p.option_id === "debt_relief");
    expect(creditPath.categories).toEqual(["CREDIT"]);
    expect(creditPath.restrictions.some((r) => r.scope === "creative")).toBe(true);
  });

  it("Automotive Services (sub-niche pending) exposes potential_sac with financing → CREDIT", () => {
    const sac = resolveSac("Automotive Services", null);
    expect(sac.regime).toBe("STANDARD");
    expect(sac.potential_sac).toBeTruthy();
    const creditPath = sac.potential_sac.paths.find((p) => p.option_id === "financing_terms");
    expect(creditPath.categories).toEqual(["CREDIT"]);
  });

  it("Mobile Apps & Games (sub-niche pending) exposes potential_sac with real_money_gambling → GAMBLING", () => {
    const sac = resolveSac("Mobile Apps & Games", null);
    expect(sac.regime).toBe("STANDARD");
    expect(sac.potential_sac).toBeTruthy();
    const gamblingPath = sac.potential_sac.paths.find((p) => p.option_id === "real_money_gambling");
    expect(gamblingPath.categories).toEqual(["ONLINE_GAMBLING_AND_GAMING"]);
    expect(gamblingPath.restrictions.some((r) => r.scope === "approval")).toBe(true);
  });

  it("Nonprofit & Charity (sub-niche pending) exposes potential_sac with issue_advocacy → POLITICS", () => {
    const sac = resolveSac("Nonprofit & Charity", null);
    expect(sac.regime).toBe("STANDARD");
    expect(sac.potential_sac).toBeTruthy();
    const politicsPath = sac.potential_sac.paths.find((p) => p.option_id === "issue_advocacy");
    expect(politicsPath.categories).toEqual(["ISSUES_ELECTIONS_POLITICS"]);
    expect(politicsPath.restrictions.some((r) => r.scope === "approval")).toBe(true);
  });

  it("Real Estate (sub-niche pending) keeps regime=SPECIAL_AD_CATEGORY because HOUSING is base — potential_sac still surfaces for CREDIT add-on", () => {
    const sac = resolveSac("Real Estate", null);
    expect(sac.regime).toBe("SPECIAL_AD_CATEGORY");  // base HOUSING already locks it
    expect(sac.potential_sac).toBeTruthy();
    // mortgage_financing path would ADD CREDIT (HOUSING already on baseline)
    const mortgagePath = sac.potential_sac.paths.find((p) => p.option_id === "mortgage_financing");
    expect(mortgagePath.categories).toEqual(["CREDIT"]);
  });

  it("non-SAC industry with no subNiche returns potential_sac=null", () => {
    const sac = resolveSac("Fashion & Apparel", null);
    expect(sac.potential_sac).toBeNull();
  });

  it("after sub-niche is picked, potential_sac clears (not pending anymore)", () => {
    const sac = resolveSac("Finance & Insurance", "insurance_only");
    expect(sac.potential_sac).toBeNull();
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
