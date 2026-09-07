/**
 * The ad template library, as the panel sees it.
 *
 * ⚠️ adTemplates.json IS GENERATED, NEVER HAND-EDITED. scripts/gen-ad-templates.mjs
 * writes it, and it writes it FROM DISK — a template appears here only once its
 * webp exists in public/ad-templates. That is what stops a failed generation from
 * rendering as a broken card, and it is why this file derives the industry list
 * from the manifest rather than from a second hand-kept list that could disagree
 * with it. Regenerate, do not patch.
 *
 * ⚠️ THE LABELS COME FROM industriesMeta.js, WHICH IS THE CATALOG THE REST OF THE
 * PRODUCT USES. The brand kit, onboarding, the Meta special-category resolver and
 * the benchmark lookups all key off those 32 ids, so a template library with its
 * own private list of industry names would be a second taxonomy to keep in sync —
 * and worse, an owner whose brand kit says "Beauty & Personal Care" could fail to
 * find the category of the same name here.
 */

import { getIndustryById } from "@/playbooks/industriesMeta";
import MANIFEST from "./adTemplates.json";

/** Every generated template, in generation order. */
export const AD_TEMPLATES = MANIFEST;

/**
 * The chips, derived from what actually exists.
 *
 * Order follows the manifest, which follows INDUSTRY_BRIEFS in the generator:
 * product categories, then service, then software. Half the avatar runs a service
 * business and assumes an ads tool means ecommerce, so the service block has to
 * be reachable without scrolling past six ecommerce chips first.
 */
export const TEMPLATE_INDUSTRIES = AD_TEMPLATES.reduce((acc, t) => {
  if (acc.some((i) => i.id === t.industry)) return acc;
  // An id with no catalog entry would be a generator bug, not a display problem —
  // but falling back to the raw id keeps the grid usable instead of blank while
  // someone works out which of the two lists moved.
  acc.push({ id: t.industry, label: getIndustryById(t.industry)?.label || t.industry });
  return acc;
}, []);

/** Templates for one industry id, or all of them when nothing is selected. */
export function templatesForIndustry(industryId) {
  if (!industryId) return AD_TEMPLATES;
  return AD_TEMPLATES.filter((t) => t.industry === industryId);
}

/** Where the generator put a template's image. */
export function templateImageUrl(id) {
  return `/ad-templates/${id}.webp`;
}
