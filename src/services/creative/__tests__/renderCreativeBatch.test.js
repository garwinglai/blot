import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/brand", () => ({ buildBrandKit: vi.fn() }));
vi.mock("@/lib/ads/business/tiers", () => ({
  getBudgetTier: vi.fn(() => "tier_0"),
  BUDGET_TIERS: { tier_0: { creatives: { max: 5 } } },
}));
vi.mock("@/lib/ads/angleTypes", () => ({
  ANGLE_TYPES: { benefit: { name: "Benefit-Led" } },
}));
vi.mock("../resolveImages", () => ({ resolveImages: vi.fn() }));
vi.mock("../prepareImages", () => ({ prepareImages: vi.fn() }));
vi.mock("../variationMatrix", () => ({ buildVariationMatrix: vi.fn() }));
vi.mock("../templateRegistry", () => ({
  deriveBrandColors: vi.fn(),
  deriveTypography: vi.fn(),
}));
vi.mock("../renderAd", () => ({ renderAd: vi.fn() }));
vi.mock("../qualityGates", () => ({ runQualityGates: vi.fn() }));
vi.mock("@/services/assets/saveImageToAssets", () => ({
  saveImageToAssets: vi.fn(),
}));

import { renderCreativeBatch } from "../renderCreativeBatch";
import { buildBrandKit } from "@/lib/brand";
import { resolveImages } from "../resolveImages";
import { prepareImages } from "../prepareImages";
import { buildVariationMatrix } from "../variationMatrix";
import { deriveBrandColors, deriveTypography } from "../templateRegistry";
import { renderAd } from "../renderAd";
import { runQualityGates } from "../qualityGates";
import { saveImageToAssets } from "@/services/assets/saveImageToAssets";

const mockSupabase = {
  from: vi.fn(),
};

function setupSupabaseChain(data) {
  const single = vi.fn(() => ({ data }));
  const eq2 = vi.fn(() => ({ single }));
  const eq1 = vi.fn(() => ({ eq: eq2 }));
  const select = vi.fn(() => ({ eq: eq1 }));
  mockSupabase.from.mockReturnValue({ select });
  return { select, eq1, eq2, single };
}

function setupInsertChain(row) {
  const singleInsert = vi.fn(() => ({ data: row }));
  const selectInsert = vi.fn(() => ({ single: singleInsert }));
  const insert = vi.fn(() => ({ select: selectInsert }));
  return insert;
}

const baseVariation = {
  templateKey: "bold_hook_product",
  hookText: "Test hook",
  headline: "Headline",
  ctaText: "Shop Now",
  dimensions: { width: 1080, height: 1080 },
  aspectRatio: "1:1",
  brandColors: { primary: "#ff0000", text: "#1a1a1a" },
};

describe("renderCreativeBatch", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    deriveBrandColors.mockReturnValue({ primary: "#ff0000", text: "#1a1a1a" });
    deriveTypography.mockReturnValue({ headingFamily: "Inter", bodyFamily: "Inter" });
    resolveImages.mockReturnValue({ productImages: [{ id: "img1", url: "url1" }], logo: null });
    prepareImages.mockResolvedValue(new Map([["img1", "url1"]]));
    buildVariationMatrix.mockReturnValue([baseVariation]);
    renderAd.mockResolvedValue(Buffer.from("png-data"));
    runQualityGates.mockResolvedValue({
      pass: true,
      warnings: [],
      scores: { resolution: true, contrast: 7 },
      corrections: [],
    });
    saveImageToAssets.mockResolvedValue({
      success: true,
      data: { url: "https://cdn/ad.png", storage_path: "ads/ad.png" },
    });
  });

  it("returns empty result when experiment not found", async () => {
    setupSupabaseChain(null);
    const result = await renderCreativeBatch({
      supabase: mockSupabase,
      userId: "user1",
      experimentId: "exp1",
    });
    expect(result.ads).toEqual([]);
    expect(result.warnings).toContain("Experiment not found");
    expect(result.totalRendered).toBe(0);
  });

  it("full happy path: resolves, renders, quality checks, persists", async () => {
    const experiment = {
      id: "exp1",
      angle_id: "benefit",
      hooks: ["Hook"],
      budget_total_cents: 5000,
    };

    // First call: experiment query. Second call: insert
    const insertFn = setupInsertChain({ id: "ad-row-1" });
    let callCount = 0;
    mockSupabase.from.mockImplementation((table) => {
      if (table === "creative_experiments") {
        const single = vi.fn(() => ({ data: experiment }));
        const eq2 = vi.fn(() => ({ single }));
        const eq1 = vi.fn(() => ({ eq: eq2 }));
        const select = vi.fn(() => ({ eq: eq1 }));
        return { select };
      }
      if (table === "generated_ads") {
        return { insert: insertFn };
      }
      return {};
    });

    const result = await renderCreativeBatch({
      supabase: mockSupabase,
      userId: "user1",
      experimentId: "exp1",
    });

    expect(resolveImages).toHaveBeenCalled();
    expect(prepareImages).toHaveBeenCalled();
    expect(buildVariationMatrix).toHaveBeenCalled();
    expect(renderAd).toHaveBeenCalled();
    expect(runQualityGates).toHaveBeenCalled();
    expect(saveImageToAssets).toHaveBeenCalled();
    expect(result.ads).toHaveLength(1);
    expect(result.totalRendered).toBe(1);
    expect(result.totalPassed).toBe(1);
  });

  it("handles render failure for individual variation (continues with others)", async () => {
    const experiment = { id: "exp1", angle_id: "benefit", hooks: ["H"], budget_total_cents: 0 };
    const variation2 = { ...baseVariation, templateKey: "split_before_after" };
    buildVariationMatrix.mockReturnValue([baseVariation, variation2]);

    const insertFn = setupInsertChain({ id: "ad-row-1" });
    mockSupabase.from.mockImplementation((table) => {
      if (table === "creative_experiments") {
        const single = vi.fn(() => ({ data: experiment }));
        const eq2 = vi.fn(() => ({ single }));
        const eq1 = vi.fn(() => ({ eq: eq2 }));
        const select = vi.fn(() => ({ eq: eq1 }));
        return { select };
      }
      return { insert: insertFn };
    });

    // First render fails, second succeeds
    renderAd.mockRejectedValueOnce(new Error("render error"));
    renderAd.mockResolvedValueOnce(Buffer.from("ok"));

    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await renderCreativeBatch({
      supabase: mockSupabase,
      userId: "user1",
      experimentId: "exp1",
    });

    expect(result.ads).toHaveLength(1);
    expect(result.warnings.some((w) => w.includes("Render failed"))).toBe(true);
    expect(result.totalRendered).toBe(2);
    consoleSpy.mockRestore();
  });

  it("handles quality gate failure (skips variation, adds warning)", async () => {
    const experiment = { id: "exp1", angle_id: "benefit", hooks: ["H"], budget_total_cents: 0 };
    mockSupabase.from.mockImplementation((table) => {
      if (table === "creative_experiments") {
        const single = vi.fn(() => ({ data: experiment }));
        const eq2 = vi.fn(() => ({ single }));
        const eq1 = vi.fn(() => ({ eq: eq2 }));
        const select = vi.fn(() => ({ eq: eq1 }));
        return { select };
      }
      return {};
    });

    runQualityGates.mockResolvedValue({
      pass: false,
      warnings: ["Resolution too low"],
      scores: {},
      corrections: [],
    });

    const result = await renderCreativeBatch({
      supabase: mockSupabase,
      userId: "user1",
      experimentId: "exp1",
    });

    expect(result.ads).toHaveLength(0);
    expect(result.warnings).toContain("Resolution too low");
  });

  it("triggers contrast re-render when corrections returned", async () => {
    const experiment = { id: "exp1", angle_id: "benefit", hooks: ["H"], budget_total_cents: 0 };
    const insertFn = setupInsertChain({ id: "ad-row-1" });
    mockSupabase.from.mockImplementation((table) => {
      if (table === "creative_experiments") {
        const single = vi.fn(() => ({ data: experiment }));
        const eq2 = vi.fn(() => ({ single }));
        const eq1 = vi.fn(() => ({ eq: eq2 }));
        const select = vi.fn(() => ({ eq: eq1 }));
        return { select };
      }
      return { insert: insertFn };
    });

    // First quality check: corrections needed (pass must be false for re-render branch)
    // Source condition: gates.corrections.length > 0 && !gates.pass !== false
    // !false !== false = true, so re-render is triggered
    runQualityGates.mockResolvedValueOnce({
      pass: false,
      warnings: ["Contrast low"],
      scores: { contrast: 3.2 },
      corrections: [{ type: "textColor", value: "#ffffff" }],
    });
    // Second quality check after re-render: passes
    runQualityGates.mockResolvedValueOnce({
      pass: true,
      warnings: [],
      scores: { contrast: 8.1 },
      corrections: [],
    });

    const result = await renderCreativeBatch({
      supabase: mockSupabase,
      userId: "user1",
      experimentId: "exp1",
    });

    // renderAd should be called twice (original + corrected re-render)
    expect(renderAd).toHaveBeenCalledTimes(2);
    expect(result.ads).toHaveLength(1);
  });

  it("returns warnings array with all issues", async () => {
    const experiment = { id: "exp1", angle_id: "benefit", hooks: ["H"], budget_total_cents: 0 };
    const insertFn = setupInsertChain({ id: "ad-row-1" });
    mockSupabase.from.mockImplementation((table) => {
      if (table === "creative_experiments") {
        const single = vi.fn(() => ({ data: experiment }));
        const eq2 = vi.fn(() => ({ single }));
        const eq1 = vi.fn(() => ({ eq: eq2 }));
        const select = vi.fn(() => ({ eq: eq1 }));
        return { select };
      }
      return { insert: insertFn };
    });

    runQualityGates.mockResolvedValue({
      pass: true,
      warnings: ["StatHero template uses large text"],
      scores: {},
      corrections: [],
    });

    const result = await renderCreativeBatch({
      supabase: mockSupabase,
      userId: "user1",
      experimentId: "exp1",
    });

    expect(result.warnings).toContain("StatHero template uses large text");
  });

  it("uses provided brandKit instead of building one", async () => {
    const experiment = { id: "exp1", angle_id: "benefit", hooks: ["H"], budget_total_cents: 0 };
    const insertFn = setupInsertChain({ id: "ad-row-1" });
    mockSupabase.from.mockImplementation((table) => {
      if (table === "creative_experiments") {
        const single = vi.fn(() => ({ data: experiment }));
        const eq2 = vi.fn(() => ({ single }));
        const eq1 = vi.fn(() => ({ eq: eq2 }));
        const select = vi.fn(() => ({ eq: eq1 }));
        return { select };
      }
      return { insert: insertFn };
    });

    const customKit = { colors: [], typography: [], assets: [] };
    await renderCreativeBatch({
      supabase: mockSupabase,
      userId: "user1",
      experimentId: "exp1",
      brandKit: customKit,
    });

    expect(buildBrandKit).not.toHaveBeenCalled();
    expect(deriveBrandColors).toHaveBeenCalledWith(customKit);
  });
});
