import { FONT_STACK_TAIL } from "./renderFonts";

/**
 * Static mapping of template keys to layout metadata and eligible ad angles.
 */
export const TEMPLATE_REGISTRY = {
  bold_hook_product: {
    component: "BoldHookProduct",
    angles: ["benefit", "curiosity"],
    anchor: "text",
  },
  social_proof_overlay: {
    component: "SocialProofOverlay",
    angles: ["social_proof", "authority"],
    anchor: "image",
  },
  split_before_after: {
    component: "SplitBeforeAfter",
    angles: ["comparison", "benefit"],
    anchor: "balanced",
  },
  feature_callout: {
    component: "FeatureCallout",
    angles: ["stat_driven", "comparison"],
    anchor: "balanced",
  },
  minimal_product: {
    component: "MinimalProduct",
    angles: ["lifestyle", "authority"],
    anchor: "image",
  },
  ugc_style: {
    component: "UgcStyle",
    angles: ["curiosity", "lifestyle"],
    anchor: "image",
  },
  stat_hero: {
    component: "StatHero",
    angles: ["stat_driven", "promo"],
    anchor: "text",
  },
  problem_solution: {
    component: "ProblemSolution",
    angles: ["benefit", "comparison"],
    anchor: "balanced",
  },
};

/** Return template keys whose angles include the given angleId. */
export function getTemplatesForAngle(angleId) {
  return Object.entries(TEMPLATE_REGISTRY)
    .filter(([, config]) => config.angles.includes(angleId))
    .map(([key]) => key);
}

/** Return the config object for a template key. */
export function getTemplateConfig(templateKey) {
  return TEMPLATE_REGISTRY[templateKey] || null;
}

/** Convert hex color to relative luminance per WCAG 2.1. */
function hexToLuminance(hex) {
  const raw = hex.replace("#", "");
  const r = parseInt(raw.substring(0, 2), 16) / 255;
  const g = parseInt(raw.substring(2, 4), 16) / 255;
  const b = parseInt(raw.substring(4, 6), 16) / 255;

  const toLinear = (c) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);

  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

/** Derive primary/secondary/accent/text colors from a brand kit. */
export function deriveBrandColors(brandKit) {
  const colors = brandKit?.colors || [];
  const primary = colors.find((c) => c.role === "primary")?.hex || "#1a1a1a";
  const secondary =
    colors.find((c) => c.role === "secondary")?.hex || "#ffffff";
  const accent = colors.find((c) => c.role === "accent")?.hex || primary;

  const bgLuminance = hexToLuminance(secondary);
  const text = bgLuminance > 0.5 ? "#1a1a1a" : "#ffffff";

  return { primary, secondary, accent, background: secondary, text };
}

/**
 * Derive heading/body font families from a brand kit.
 *
 * Returns full CSS font STACKS, not bare family names. Templates apply whatever
 * comes back as a single `fontFamily` value, so a bare "Inter" that fails to
 * download lands on the browser default (Times) rather than on anything we
 * chose. Ending every stack with the inlined local face means a font that never
 * loads degrades to a typeface we picked instead of one we didn't.
 */
export function deriveTypography(brandKit) {
  const typo = brandKit?.typography || [];
  const heading = typo.find((t) => t.role === "heading");
  const body = typo.find((t) => t.role === "body");
  const stack = (family) => `"${family || "Inter"}", ${FONT_STACK_TAIL}`;

  return {
    headingFamily: stack(heading?.family),
    bodyFamily: stack(body?.family),
    headingWeight: "700",
  };
}
