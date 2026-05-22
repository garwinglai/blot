import { describe, it, expect } from "vitest";
import {
  computePlacementCoverage,
  buildPlacementCoverageGate,
  __test__,
} from "../computePlacementCoverage";

const { _matchesPlacement, _estimateInventoryLoss, PLACEMENT_DEFINITIONS } = __test__;

// ── _matchesPlacement (heuristic) ────────────────────────────────────────

describe("_matchesPlacement", () => {
  const SQUARE = { id: "a", width: 800, height: 800 };
  const PORTRAIT_4_5 = { id: "a", width: 800, height: 1000 };
  const PORTRAIT_9_16 = { id: "a", width: 900, height: 1600 };
  const LIFESTYLE = { id: "a", asset_category: "lifestyle" };
  const REEL = { id: "a", asset_category: "reel" };

  it("matches a 1:1 image to Feed (1:1)", () => {
    const placement = PLACEMENT_DEFINITIONS.find((p) => p.id === "feed_1_1");
    expect(_matchesPlacement(SQUARE, placement)).toBe(true);
  });

  it("matches a 4:5 image to Feed (4:5) and NOT Feed (1:1)", () => {
    const fb45 = PLACEMENT_DEFINITIONS.find((p) => p.id === "feed_4_5");
    const fb11 = PLACEMENT_DEFINITIONS.find((p) => p.id === "feed_1_1");
    expect(_matchesPlacement(PORTRAIT_4_5, fb45)).toBe(true);
    expect(_matchesPlacement(PORTRAIT_4_5, fb11)).toBe(false);
  });

  it("matches a 9:16 image to Stories + Reels", () => {
    const stories = PLACEMENT_DEFINITIONS.find((p) => p.id === "stories_9_16");
    const reels = PLACEMENT_DEFINITIONS.find((p) => p.id === "reels_9_16");
    expect(_matchesPlacement(PORTRAIT_9_16, stories)).toBe(true);
    expect(_matchesPlacement(PORTRAIT_9_16, reels)).toBe(true);
  });

  it("falls back to category hint when dimensions missing", () => {
    const fb11 = PLACEMENT_DEFINITIONS.find((p) => p.id === "feed_1_1");
    expect(_matchesPlacement(LIFESTYLE, fb11)).toBe(true);
    const reels = PLACEMENT_DEFINITIONS.find((p) => p.id === "reels_9_16");
    expect(_matchesPlacement(REEL, reels)).toBe(true);
  });

  it("returns false for null asset", () => {
    expect(_matchesPlacement(null, PLACEMENT_DEFINITIONS[0])).toBe(false);
  });
});

// ── computePlacementCoverage ─────────────────────────────────────────────

describe("computePlacementCoverage", () => {
  const ASSET = (overrides) => ({ id: "a", width: 800, height: 800, ...overrides });

  it("returns all 4 placements missing when no creatives assigned", () => {
    const r = computePlacementCoverage({ creatives: [], assets: [] });
    expect(r.missingPlacements).toHaveLength(4);
    expect(r.coveredPlacements).toHaveLength(0);
    expect(r.inventoryLossPct).toBeGreaterThan(0);
  });

  it("covers Feed 1:1 when a 1:1 asset is assigned", () => {
    const asset = ASSET({ id: "sq" });
    const r = computePlacementCoverage({
      creatives: [{ asset_id: "sq" }],
      assets: [asset],
    });
    expect(r.coveredPlacements).toContain("feed_1_1");
    expect(r.missingPlacements.map((m) => m.id)).not.toContain("feed_1_1");
  });

  it("covers Stories + Reels when a 9:16 asset is assigned", () => {
    const asset = ASSET({ id: "v", width: 900, height: 1600 });
    const r = computePlacementCoverage({
      creatives: [{ asset_id: "v" }],
      assets: [asset],
    });
    expect(r.coveredPlacements).toContain("stories_9_16");
    expect(r.coveredPlacements).toContain("reels_9_16");
  });

  it("covers all 4 placements when 1:1 + 4:5 + 9:16 assets all present", () => {
    const sq = ASSET({ id: "sq" });
    const p45 = ASSET({ id: "p45", width: 800, height: 1000 });
    const v = ASSET({ id: "v", width: 900, height: 1600 });
    const r = computePlacementCoverage({
      creatives: [{ asset_id: "sq" }, { asset_id: "p45" }, { asset_id: "v" }],
      assets: [sq, p45, v],
    });
    expect(r.coveredPlacements).toHaveLength(4);
    expect(r.missingPlacements).toHaveLength(0);
    expect(r.inventoryLossPct).toBe(0);
  });

  it("ignores creatives that reference unknown asset_ids", () => {
    const r = computePlacementCoverage({
      creatives: [{ asset_id: "ghost" }],
      assets: [],
    });
    expect(r.coveredPlacements).toHaveLength(0);
  });
});

// ── _estimateInventoryLoss ───────────────────────────────────────────────

describe("_estimateInventoryLoss", () => {
  it("applies feed substitution discount (30%) when only one feed AR missing", () => {
    // Missing feed_1_1 (35%) but feed_4_5 covered → loss = 35% * 0.3 = 10.5 → rounds to 11
    const loss = _estimateInventoryLoss(
      [{ id: "feed_1_1", inventory_share: 0.35 }],
      ["feed_4_5", "stories_9_16", "reels_9_16"],
    );
    expect(loss).toBeLessThan(15);
    expect(loss).toBeGreaterThan(5);
  });

  it("counts full share when both feed ARs missing", () => {
    const loss = _estimateInventoryLoss(
      [
        { id: "feed_1_1", inventory_share: 0.35 },
        { id: "feed_4_5", inventory_share: 0.15 },
      ],
      ["stories_9_16", "reels_9_16"],
    );
    expect(loss).toBeGreaterThanOrEqual(50);
  });

  it("caps at 80% inventory loss", () => {
    const loss = _estimateInventoryLoss(
      PLACEMENT_DEFINITIONS.map((p) => ({ id: p.id, inventory_share: p.inventory_share })),
      [],
    );
    expect(loss).toBeLessThanOrEqual(80);
  });
});

// ── buildPlacementCoverageGate ───────────────────────────────────────────

describe("buildPlacementCoverageGate", () => {
  it("returns ok=true when nothing missing", () => {
    const gate = buildPlacementCoverageGate({
      coveredPlacements: ["feed_1_1", "feed_4_5", "stories_9_16", "reels_9_16"],
      missingPlacements: [],
      inventoryLossPct: 0,
    });
    expect(gate.ok).toBe(true);
    expect(gate.severity).toBe("soft");
  });

  it("returns ok=false with detail listing missing placements", () => {
    const gate = buildPlacementCoverageGate({
      coveredPlacements: ["feed_1_1"],
      missingPlacements: [
        { id: "stories_9_16", label: "Stories (9:16)", inventory_share: 0.25 },
      ],
      inventoryLossPct: 25,
    });
    expect(gate.ok).toBe(false);
    expect(gate.detail).toMatch(/Stories \(9:16\)/);
    expect(gate.detail).toMatch(/25%/);
    expect(gate.severity).toBe("soft");
  });

  it("includes meta.missingPlacements for the UI expansion", () => {
    const gate = buildPlacementCoverageGate({
      coveredPlacements: [],
      missingPlacements: [{ id: "feed_1_1", label: "Feed (1:1)", inventory_share: 0.35 }],
      inventoryLossPct: 35,
    });
    expect(gate.meta.missingPlacements).toHaveLength(1);
  });
});
