/**
 * runPreLaunchChecks — gates the plan-push to Meta.
 *
 * Tests cover: objective gating, pixel-required objectives, healthy / cold /
 * stale / missing pixel states, Meta-API-down fallback, and missing
 * connection. Mocks only the Meta API surface; pixelResolution +
 * checkPixelHealth run real so the integration is exercised.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/services/meta/pixel", () => ({
  getPixelsForAdAccount: vi.fn(),
  computePixelStatus: vi.fn(),
}));

import { getPixelsForAdAccount, computePixelStatus } from "@/services/meta/pixel";
import { runPreLaunchChecks } from "../preLaunchChecks";

const META = { accessToken: "tok", adAccountId: "act_1" };

const SALES_PLAN = {
  objective: "OUTCOME_SALES",
  product_focus: { landing_url: "https://acme.com/shop" },
};

const AWARENESS_PLAN = {
  objective: "OUTCOME_AWARENESS",
  product_focus: { landing_url: "https://acme.com/shop" },
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("runPreLaunchChecks — objective gating", () => {
  it("skips pixel check for non-pixel objectives (awareness)", async () => {
    const r = await runPreLaunchChecks(AWARENESS_PLAN, META);
    expect(r.pass).toBe(true);
    expect(r.blockers).toEqual([]);
    expect(r.warnings).toEqual([]);
    expect(getPixelsForAdAccount).not.toHaveBeenCalled();
  });

  it("runs pixel check for OUTCOME_SALES", async () => {
    getPixelsForAdAccount.mockResolvedValue([
      { id: "px1", name: "acme.com pixel", last_fired_time: new Date().toISOString() },
    ]);
    computePixelStatus.mockReturnValue("active");
    await runPreLaunchChecks(SALES_PLAN, META);
    expect(getPixelsForAdAccount).toHaveBeenCalledWith("tok", "act_1");
  });

  it("runs pixel check for website Leads (OFFSITE_CONVERSIONS)", async () => {
    getPixelsForAdAccount.mockResolvedValue([
      { id: "px1", name: "acme.com pixel", last_fired_time: new Date().toISOString() },
    ]);
    computePixelStatus.mockReturnValue("active");
    await runPreLaunchChecks(
      {
        objective: "OUTCOME_LEADS",
        product_focus: { landing_url: "https://acme.com" },
        ad_sets: [{ optimization_goal: "OFFSITE_CONVERSIONS" }],
        campaign: { promoted_object: { pixel_id: "px1", custom_event_type: "LEAD" } },
      },
      META,
    );
    expect(getPixelsForAdAccount).toHaveBeenCalled();
  });

  it("does NOT require a pixel for an Instant Form leads plan", async () => {
    // Instant Form leads optimize on Meta's native in-ad form (LEAD_GENERATION,
    // page-only promoted_object) — no website pixel. push.js resolveOptimization
    // takes the no-pixel branch, and this gate mirrors it so it never demands a
    // pixel the launch doesn't need. (Website leads still require one — covered
    // by the OFFSITE_CONVERSIONS case above.)
    const r = await runPreLaunchChecks(
      {
        objective: "OUTCOME_LEADS",
        lead_conversion_location: "INSTANT_FORM",
        // A finished form, so the only thing left that could block is the pixel
        // — which is the point of this test. An Instant Form with no form is a
        // real blocker, covered separately.
        lead_form_id: "form1",
        campaign: { promoted_object: { page_id: "pg1" } },
      },
      // The Page comes in as an OPTION, exactly as the push route supplies it
      // (identity.page_id || the account's Page). push.js resolves its own Page
      // the same way and never reads campaign.promoted_object.page_id, so
      // feeding this gate a plan-derived Page would let review pass on a Page
      // the launch ignores — the review-versus-launch split this file exists
      // to end. An Instant Form still needs a Page; it just doesn't need a pixel.
      { ...META, pageId: "pg1" },
    );
    expect(getPixelsForAdAccount).not.toHaveBeenCalled();
    expect(r.pass).toBe(true);
  });
});

describe("runPreLaunchChecks — Meta connection", () => {
  it("blocks Sales push when accessToken is missing", async () => {
    const r = await runPreLaunchChecks(SALES_PLAN, { adAccountId: "act_1" });
    expect(r.pass).toBe(false);
    expect(r.blockers[0].type).toBe("no_meta_connection");
  });

  it("blocks Sales push when adAccountId is missing", async () => {
    const r = await runPreLaunchChecks(SALES_PLAN, { accessToken: "tok" });
    expect(r.pass).toBe(false);
    expect(r.blockers[0].type).toBe("no_meta_connection");
  });

  it("doesn't block Awareness without Meta connection (no pixel required)", async () => {
    const r = await runPreLaunchChecks(AWARENESS_PLAN, {});
    expect(r.pass).toBe(true);
  });
});

describe("runPreLaunchChecks — pixel health", () => {
  it("passes when pixel is healthy (active + domain matched)", async () => {
    getPixelsForAdAccount.mockResolvedValue([
      { id: "px1", name: "acme.com pixel", last_fired_time: new Date().toISOString() },
    ]);
    computePixelStatus.mockReturnValue("active");
    const r = await runPreLaunchChecks(SALES_PLAN, META);
    expect(r.pass).toBe(true);
    expect(r.blockers).toEqual([]);
    expect(r.pixelResolution?.health?.healthy).toBe(true);
    expect(r.pixelResolution?.matchType).toBe("domain");
  });

  it("downgrades cold_start pixel to warning (not blocker)", async () => {
    getPixelsForAdAccount.mockResolvedValue([
      { id: "px1", name: "acme.com pixel", last_fired_time: null },
    ]);
    computePixelStatus.mockReturnValue("cold_start");
    const r = await runPreLaunchChecks(SALES_PLAN, META);
    expect(r.pass).toBe(true);
    expect(r.blockers).toEqual([]);
    expect(r.warnings.length).toBe(1);
    expect(r.warnings[0].type).toBe("pixel");
    expect(r.warnings[0].steps.length).toBeGreaterThan(0);
  });

  it("downgrades stale pixel to warning (not blocker)", async () => {
    getPixelsForAdAccount.mockResolvedValue([
      { id: "px1", name: "acme.com pixel", last_fired_time: "2026-04-01T00:00:00Z" },
    ]);
    computePixelStatus.mockReturnValue("stale");
    const r = await runPreLaunchChecks(SALES_PLAN, META);
    expect(r.pass).toBe(true);
    expect(r.warnings[0].title).toMatch(/not active/i);
  });

  it("blocks when no pixels exist on the account", async () => {
    getPixelsForAdAccount.mockResolvedValue([]);
    // computePixelStatus shouldn't be called since resolution.pixel is null
    const r = await runPreLaunchChecks(SALES_PLAN, META);
    expect(r.pass).toBe(false);
    expect(r.blockers[0].type).toBe("pixel");
    expect(r.blockers[0].title).toMatch(/no pixel found/i);
  });

  it("downgrades Meta API failure to warning (don't punish user for network issue)", async () => {
    getPixelsForAdAccount.mockRejectedValue(new Error("network down"));
    // The plan PINS a pixel, which is what makes this a network problem rather
    // than a setup problem: we know which pixel to use, we just couldn't verify
    // it. A Sales plan with no pixel anywhere is genuinely unlaunchable and is
    // blocked above — being unable to reach Meta is not a reason to wave it through.
    const r = await runPreLaunchChecks({ ...SALES_PLAN, pixel_id: "px2" }, META);
    expect(r.pass).toBe(true);
    expect(r.warnings.length).toBe(1);
    expect(r.warnings[0].type).toBe("pixel_check_failed");
  });

  it("resolves the pixel domain from product_focus.landing_url", async () => {
    getPixelsForAdAccount.mockResolvedValue([
      { id: "px1", name: "acme.com pixel", last_fired_time: new Date().toISOString() },
    ]);
    computePixelStatus.mockReturnValue("active");
    const plan = {
      objective: "OUTCOME_SALES",
      product_focus: { landing_url: "https://acme.com/lp" },
    };
    const r = await runPreLaunchChecks(plan, META);
    expect(r.pass).toBe(true);
    expect(r.pixelResolution?.domain).toBe("acme.com");
  });
});

describe("runPreLaunchChecks — pinned pixel (the plan is the contract)", () => {
  const TWO_PIXELS = [
    // px1 would win every resolvePixel heuristic: name matches the landing
    // domain AND it fired most recently. The pin must beat it anyway.
    { id: "px1", name: "acme.com pixel", last_fired_time: new Date().toISOString() },
    { id: "px2", name: "Shopify pixel", last_fired_time: "2026-06-01T00:00:00Z" },
  ];

  it("launches on the pinned pixel even when the heuristic prefers another", async () => {
    getPixelsForAdAccount.mockResolvedValue(TWO_PIXELS);
    computePixelStatus.mockReturnValue("active");
    const plan = { ...SALES_PLAN, pixel_id: "px2" };
    const r = await runPreLaunchChecks(plan, META);
    expect(r.pass).toBe(true);
    expect(r.pixelResolution?.pixel?.id).toBe("px2");
    expect(r.pixelResolution?.matchType).toBe("pinned");
  });

  it("reads the pin from campaign.promoted_object (buildSalesPlan shape)", async () => {
    getPixelsForAdAccount.mockResolvedValue(TWO_PIXELS);
    computePixelStatus.mockReturnValue("active");
    const plan = {
      ...SALES_PLAN,
      campaign: { promoted_object: { pixel_id: "px2" } },
    };
    const r = await runPreLaunchChecks(plan, META);
    expect(r.pixelResolution?.pixel?.id).toBe("px2");
    expect(r.pixelResolution?.matchType).toBe("pinned");
  });

  it("blocks (never substitutes) when the pinned pixel left the ad account", async () => {
    getPixelsForAdAccount.mockResolvedValue(TWO_PIXELS);
    const plan = { ...SALES_PLAN, pixel_id: "px_gone" };
    const r = await runPreLaunchChecks(plan, META);
    expect(r.pass).toBe(false);
    expect(r.blockers[0].type).toBe("pixel");
    expect(r.blockers[0].title).toMatch(/missing from your ad account/i);
    expect(r.pixelResolution).toBeNull();
    expect(computePixelStatus).not.toHaveBeenCalled();
  });

  it("falls back to the stored account-level selection for pre-pinning plans", async () => {
    getPixelsForAdAccount.mockResolvedValue(TWO_PIXELS);
    computePixelStatus.mockReturnValue("active");
    const r = await runPreLaunchChecks(SALES_PLAN, { ...META, storedPixelId: "px2" });
    expect(r.pixelResolution?.pixel?.id).toBe("px2");
    expect(r.pixelResolution?.matchType).toBe("pinned");
  });

  it("still health-checks the pinned pixel (cold_start stays a warning)", async () => {
    getPixelsForAdAccount.mockResolvedValue([
      { id: "px2", name: "Shopify pixel", last_fired_time: null },
    ]);
    computePixelStatus.mockReturnValue("cold_start");
    const plan = { ...SALES_PLAN, pixel_id: "px2" };
    const r = await runPreLaunchChecks(plan, META);
    expect(r.pass).toBe(true);
    expect(r.warnings[0].type).toBe("pixel");
  });
});
