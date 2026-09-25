/**
 * What a brand read IS: the record both paths produce and every reader expects.
 *
 * ⚠️ THE LAST PLACE THE TWO READS COULD DISAGREE ABOUT THEIR OWN SHAPE. This
 * object was assembled by hand in analyzeBrandFromUrl (pre-signup) and in
 * api/brand-kit/import (signed in), five fields each, character for character
 * the same. Adding a sixth — a tagline, a founded year — meant remembering both,
 * and forgetting one shows up as a field the /start panel has and the brand kit
 * does not, or the reverse. That is the same failure that let a truncation sit
 * in deriveBrandFeedstock for four months: one decision, written twice.
 *
 * It stops here. The call ORDER around it is still duplicated (see the header of
 * analyzeBrandFromUrl) but the order does not decide anything; this does.
 *
 * @param {Object}   p.textAnalysis  analyzeBrandFromContent's output
 * @param {Object}   p.industry      classifyIndustry's output: { label, confidence, reasoning }
 * @param {Object}   p.branding      Firecrawl's branding block off the homepage
 * @param {string[]} p.logoColors    paletteFromLogoUrl's output, already awaited
 */
import { mergeBrandColors } from "./mergeBrandColors";

export function brandAnalysisFrom({
  textAnalysis = {},
  industry = {},
  branding = {},
  logoColors = [],
} = {}) {
  return {
    ...textAnalysis,
    /**
     * ⚠️ THE CANONICAL LABEL OR NULL, NEVER THE MODEL'S FREE TEXT. This is what
     * declares Meta's special_ad_categories later — credit, employment, housing,
     * politics — and a wrong one can get an ad account banned. A null means the
     * classifier was not confident, and the gate then has nothing prefilled,
     * which is the correct outcome: better an empty picker than a confident
     * wrong answer.
     */
    industry: industry.label,
    industry_classification: {
      source: "ai_firecrawl",
      confidence: industry.confidence,
      reasoning: industry.reasoning,
    },
    colors: mergeBrandColors(logoColors, branding.colors, textAnalysis.colors),
    detected_fonts: branding.typography?.fontFamilies
      ? Object.values(branding.typography.fontFamilies)
      : [],
  };
}
