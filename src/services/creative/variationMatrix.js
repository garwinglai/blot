import { getTemplatesForAngle } from "./templateRegistry";
import { BUDGET_TIERS } from "@/lib/ads/business/tiers";

const ASPECT_RATIOS = {
  "1:1": { width: 1080, height: 1080 },
  "4:5": { width: 1080, height: 1350 },
  "9:16": { width: 1080, height: 1920 },
};

/**
 * Build a filtered, diverse set of ad variations.
 * @param {Object} params
 * @param {Object} params.experiment - { angle_id, hooks[], headlines[], ctas[] }
 * @param {Array} params.productImages - [{ id, url }]
 * @param {string|null} params.logo
 * @param {string} params.budgetTier - "tier_0" through "tier_3"
 * @param {Object} params.brandColors
 * @param {Object} params.typography
 * @returns {Array<Object>} VariationSpec[]
 */
export function buildVariationMatrix({
  experiment, productImages, logo, budgetTier, brandColors, typography,
}) {
  const templates = getTemplatesForAngle(experiment.angle_id);
  if (!templates.length || !experiment.hooks?.length) return [];

  const hooks = experiment.hooks.map((h) => (typeof h === "string" ? h : h.text));
  const headlines = experiment.headlines?.map((h) => (typeof h === "string" ? h : h.text)) || [];
  const ctas = experiment.ctas?.map((c) => (typeof c === "string" ? c : c.text)) || [];
  const images = productImages.length ? productImages : [{ id: null, url: null }];

  const tierConfig = BUDGET_TIERS[budgetTier] || BUDGET_TIERS.tier_0;
  const maxVariations = tierConfig.creatives?.max || 5;
  const ratioKeys = budgetTier === "tier_0" ? ["4:5", "1:1"] : ["4:5", "1:1", "9:16"];

  const candidates = buildCandidates(
    templates, hooks, headlines, ctas, images, ratioKeys,
    { logo, brandColors, typography, angleId: experiment.angle_id }
  );

  const selected = selectDiverse(candidates, maxVariations, templates.length);
  return selected.map(({ _templateIdx, _hookIdx, _imageIdx, ...spec }) => spec);
}

/** Cross-product all template/hook/image/ratio combinations. */
function buildCandidates(templates, hooks, headlines, ctas, images, ratioKeys, shared) {
  const candidates = [];
  for (const templateKey of templates) {
    for (let hi = 0; hi < hooks.length; hi++) {
      for (let ii = 0; ii < images.length; ii++) {
        for (const ratio of ratioKeys) {
          candidates.push({
            templateKey,
            hookText: hooks[hi],
            headline: headlines[hi % headlines.length] || "",
            ctaText: ctas[hi % ctas.length] || "Learn More",
            productImageUrl: images[ii].url,
            productImageId: images[ii].id,
            logoUrl: shared.logo,
            brandColors: shared.brandColors,
            typography: shared.typography,
            dimensions: ASPECT_RATIOS[ratio],
            aspectRatio: ratio,
            angleId: shared.angleId,
            _templateIdx: templates.indexOf(templateKey),
            _hookIdx: hi,
            _imageIdx: ii,
          });
        }
      }
    }
  }
  return candidates;
}

/**
 * Select diverse candidates via round-robin across templates.
 * No two consecutive items share the same template.
 */
function selectDiverse(candidates, max, templateCount) {
  const groups = new Map();
  for (const c of candidates) {
    const key = c.templateKey;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(c);
  }

  // Within each group, sort by hook diversity then image diversity
  for (const [, items] of groups) {
    items.sort((a, b) => a._hookIdx - b._hookIdx || a._imageIdx - b._imageIdx);
  }

  const keys = [...groups.keys()];
  const selected = [];
  const pointers = new Map(keys.map((k) => [k, 0]));

  while (selected.length < max) {
    let added = false;
    for (const key of keys) {
      if (selected.length >= max) break;
      const idx = pointers.get(key);
      const group = groups.get(key);
      if (idx >= group.length) continue;

      // No consecutive same template
      if (selected.length > 0 && selected[selected.length - 1].templateKey === key) continue;

      selected.push(group[idx]);
      pointers.set(key, idx + 1);
      added = true;
    }
    if (!added) break;
  }

  return selected;
}
