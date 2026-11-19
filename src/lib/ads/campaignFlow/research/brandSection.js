/**
 * Business, buyer and voice, read from the brand kit (the server's flat shape).
 *
 * These fields were first written by a scrape at onboarding and can be wrong for the
 * business. So they are passed as the brand kit's record, not as truth: the strategy
 * checks them against the product and the page, and a contradiction is a finding worth
 * telling the owner. Pure.
 *
 * The kit's retired buyer fields (pain_points, use_cases, brand_story) are not read:
 * angles were being copied from the pain points verbatim. See deriveBrandFeedstock.
 */
import { getIndustryByLabel } from "@/playbooks/industriesMeta";
import { brandPrimary } from "@/lib/brand/brandStyle";

/**
 * Meta's special ad categories as this industry sees them: the ones it always carries, and
 * the question that decides whether this campaign adds another (a mortgage offer on a real
 * estate account, financing at an auto shop). Facts for the strategy to decide from, not a
 * decision: a job ad or a political message can come from any industry.
 */
function specialAdCategoriesFor(industryLabel) {
  const industry = getIndustryByLabel(industryLabel);
  if (!industry) return { industry_required: [], question: null };
  return {
    industry_required: industry.metaSpecialCategory ? [industry.metaSpecialCategory] : [],
    question: industry.subNiche
      ? {
        ask: industry.subNiche.question,
        answers: industry.subNiche.options.map((o) => ({ answer: o.label, adds: o.triggers })),
      }
      : null,
  };
}

const text = (v, max = 500) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const list = (v, max = 8) => (Array.isArray(v) ? v.map((x) => (typeof x === "string" ? x : x?.text || x?.topic || null)).filter(Boolean).slice(0, max) : []);
// An off-limits rule carries the owner's reason, so a writer can judge the edge cases the rule's
// words do not cover. Without it "Pricing" reads the same whether it is a legal limit or a taste.
const rules = (v, max = 8) => (Array.isArray(v) ? v.map((x) => {
  if (typeof x === "string") return x.trim() || null;
  const topic = x?.topic?.trim();
  return topic ? (x.reason?.trim() ? `${topic} (${x.reason.trim()})` : topic) : null;
}).filter(Boolean).slice(0, max) : []);

export function buildBrandSection(brandKit) {
  const kit = brandKit || {};

  const business = {
    name: text(kit.business_name, 120),
    description: text(kit.business_description, 800),
    industry: text(kit.industry, 80),
    website: text(kit.website_url, 300),
    value_props: list(kit.value_props, 8),
  };

  const buyer = {
    who: text(kit.target_audience, 600),
  };

  const voice = {
    examples: list(kit.brand_voice_examples, 5),
    tone: [...list(kit.tone_descriptors, 6), ...list(kit.brand_voice, 6)].slice(0, 8),
    positioning: text(kit.positioning_notes, 800),
    words_to_avoid: list(kit.words_to_avoid, 12),
    off_limits: rules(kit.restricted_topics, 8),
  };

  // The brand's color, so every ad drawn for it carries it (owner call 2026-11-19).
  const look = { color: brandPrimary(kit.colors) };

  const missing = [];
  if (!business.description) missing.push("business_description");
  if (!buyer.who) missing.push("buyer");
  if (!voice.examples.length && !voice.tone.length) missing.push("voice");

  return { found: Boolean(brandKit), business, buyer, voice, look, special_ad_categories: specialAdCategoriesFor(business.industry), missing };
}
