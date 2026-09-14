/**
 * Business, buyer and voice, read from the brand kit (the server's flat shape).
 *
 * The buyer fields were first written by a scrape at onboarding and at least one live
 * account holds another brand's pain points in them. So they are passed as the brand
 * kit's record, not as truth: the strategy checks them against the product and the
 * page, and a contradiction is a finding worth telling the owner. Pure.
 */
const text = (v, max = 500) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const list = (v, max = 8) => (Array.isArray(v) ? v.map((x) => (typeof x === "string" ? x : x?.text || x?.topic || null)).filter(Boolean).slice(0, max) : []);

export function buildBrandSection(brandKit) {
  const kit = brandKit || {};

  const business = {
    name: text(kit.business_name, 120),
    description: text(kit.business_description, 800),
    industry: text(kit.industry, 80),
    website: text(kit.website_url, 300),
    tagline: text(kit.tagline, 160),
    value_props: list(kit.value_props, 6),
    story: text(kit.brand_story, 600),
  };

  const buyer = {
    who: text(kit.target_audience, 600),
    pain_points: list(kit.pain_points),
    use_cases: list(kit.use_cases),
  };

  const voice = {
    examples: list(kit.brand_voice_examples, 5),
    tone: [...list(kit.tone_descriptors, 6), ...list(kit.brand_voice, 6)].slice(0, 8),
    positioning: text(kit.positioning_notes, 800),
    words_to_avoid: list(kit.words_to_avoid, 12),
    off_limits: list(kit.restricted_topics, 8),
  };

  const missing = [];
  if (!business.description) missing.push("business_description");
  if (!buyer.who && !buyer.pain_points.length) missing.push("buyer");
  if (!voice.examples.length && !voice.tone.length) missing.push("voice");

  return { found: Boolean(brandKit), business, buyer, voice, missing };
}
