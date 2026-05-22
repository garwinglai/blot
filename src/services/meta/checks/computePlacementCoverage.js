/**
 * Compute placement coverage for a cohort.
 *
 * Meta serves ads across multiple aspect ratios (Feed 1:1 / 4:5,
 * Stories 9:16, Reels 9:16). Missing any one of those means the
 * algorithm can't fill that inventory slot — typically the user
 * loses ~25-60% of the impression budget depending on the gap.
 *
 * Coverage logic:
 *   For each ASPECT_RATIO_PLACEMENT mapping, determine if AT LEAST ONE
 *   asset assigned in the cohort matches that aspect ratio (within
 *   tolerance). If none match, the placement is uncovered.
 *
 * Aspect ratio detection from asset metadata:
 *   - If width/height available → compute ratio
 *   - Else fall back to `asset_category` hint when present
 *   - Else assume `unknown`
 *
 * The placement IS still considered covered when at least one asset
 * could plausibly serve there. The warning is soft (not a hard gate)
 * because Meta's auto-cropping covers a lot of cases — the warning
 * tells the user what's at risk, not what's impossible.
 *
 * Inventory-share estimates are from Meta's 2025 placement breakdown
 * articles (~50% Reels/Stories, ~50% Feed for ecom). We round to give
 * users a rough sense.
 */

// Placement → aspect-ratio map. Approx; Meta's auto-crop covers small misses.
const PLACEMENT_DEFINITIONS = [
  {
    id: "feed_1_1",
    label: "Feed (1:1)",
    target_ratio: 1.0,
    tolerance: 0.05,
    inventory_share: 0.35,
  },
  {
    id: "feed_4_5",
    label: "Feed (4:5)",
    target_ratio: 0.8,
    tolerance: 0.05,
    inventory_share: 0.15,
  },
  {
    id: "stories_9_16",
    label: "Stories (9:16)",
    target_ratio: 0.5625,
    tolerance: 0.05,
    inventory_share: 0.25,
  },
  {
    id: "reels_9_16",
    label: "Reels (9:16)",
    target_ratio: 0.5625,
    tolerance: 0.05,
    inventory_share: 0.25,
  },
];

/**
 * @param {Object} args
 * @param {Object[]} args.creatives - cohort_draft.creatives
 * @param {Object[]} args.assets - assets table rows (with width/height when available)
 * @returns {{
 *   coveredPlacements: string[],     // ids
 *   missingPlacements: { id, label, target_ratio, inventory_share }[],
 *   inventoryLossPct: number,        // 0-100
 * }}
 */
export function computePlacementCoverage({ creatives = [], assets = [] }) {
  const assignedAssetIds = creatives
    .map((c) => c?.asset_id)
    .filter(Boolean);

  const assetsById = new Map(assets.map((a) => [a.id, a]));
  const usedAssets = assignedAssetIds
    .map((id) => assetsById.get(id))
    .filter(Boolean);

  const covered = [];
  const missing = [];

  for (const placement of PLACEMENT_DEFINITIONS) {
    const hasMatch = usedAssets.some((a) => _matchesPlacement(a, placement));
    if (hasMatch) {
      covered.push(placement.id);
    } else {
      missing.push({
        id: placement.id,
        label: placement.label,
        target_ratio: placement.target_ratio,
        inventory_share: placement.inventory_share,
      });
    }
  }

  // Note: Feed 1:1 and Feed 4:5 are partially substitutable (Meta crops
  // between them). When both are missing the loss is real; when only
  // one is missing, the other can usually carry the Feed inventory.
  const inventoryLossPct = _estimateInventoryLoss(missing, covered);

  return {
    coveredPlacements: covered,
    missingPlacements: missing,
    inventoryLossPct,
  };
}

/**
 * Does an asset's actual or inferred aspect ratio match this placement?
 * - Prefer explicit width/height when available
 * - Fall back to asset_category hints when shape isn't in DB
 * - Unknown shapes assume "could serve" so we don't false-positive missing
 */
export function _matchesPlacement(asset, placement) {
  if (!asset) return false;
  const w = Number(asset.width);
  const h = Number(asset.height);
  if (w > 0 && h > 0) {
    const ratio = w / h;
    return Math.abs(ratio - placement.target_ratio) <= placement.tolerance;
  }

  // Heuristic: when we don't have dimensions, generous match by
  // category. lifestyle / studio / hero often ship as 1:1 or 4:5;
  // story / reel categories almost always 9:16.
  const cat = (asset.asset_category || "").toLowerCase();
  if (placement.id.startsWith("feed")) {
    return ["product", "lifestyle", "studio", "hero", "in-context", "flat-lay", "editorial"].includes(cat);
  }
  if (placement.id === "stories_9_16" || placement.id === "reels_9_16") {
    return ["story", "reel", "vertical"].includes(cat);
  }
  return false;
}

/**
 * Estimate the inventory loss as a sum of missing-placement inventory
 * shares, capped at 80% (the algorithm can rebalance to extant
 * placements; we don't claim total loss).
 *
 * Feed 1:1 ↔ Feed 4:5 substitution: when one is covered, count the
 * other's loss at 30% of its nominal share (Meta auto-crops between).
 */
function _estimateInventoryLoss(missing, covered) {
  const coveredSet = new Set(covered);
  let loss = 0;
  for (const m of missing) {
    if (m.id === "feed_1_1" && coveredSet.has("feed_4_5")) {
      loss += m.inventory_share * 0.3;
    } else if (m.id === "feed_4_5" && coveredSet.has("feed_1_1")) {
      loss += m.inventory_share * 0.3;
    } else {
      loss += m.inventory_share;
    }
  }
  return Math.round(Math.min(loss, 0.8) * 100);
}

/**
 * Build the warning gate row given coverage output.
 */
export function buildPlacementCoverageGate(coverage) {
  if (!coverage || coverage.missingPlacements.length === 0) {
    return {
      id: "placement_coverage",
      ok: true,
      severity: "soft",
      title: "Placement coverage",
      detail: "All placement aspect ratios covered.",
      cta: null,
    };
  }
  const labels = coverage.missingPlacements.map((p) => p.label).join(", ");
  return {
    id: "placement_coverage",
    ok: false,
    severity: "soft",
    title: "Placement coverage",
    detail: `Missing ${labels}. ~${coverage.inventoryLossPct}% of inventory may go unfilled.`,
    cta: { label: "Add aspect ratios", href: null },  // null href: in-app, no navigation
    meta: {
      missingPlacements: coverage.missingPlacements,
      inventoryLossPct: coverage.inventoryLossPct,
    },
  };
}

// Exported for tests
export const __test__ = {
  PLACEMENT_DEFINITIONS,
  _matchesPlacement,
  _estimateInventoryLoss,
};
