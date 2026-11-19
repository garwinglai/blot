/**
 * [THE CLIENT]: what the v2 ad step knows about the business, as the 2026-09-29 experiment was
 * given it. Pure.
 *
 * ⚠️ A SHORT PROFILE, NOT THE RESEARCH DUMP. The experiment's ~150 words of plain facts beat
 * ~1,800 words of brand kit record and raw page text, because the model reasons from what is
 * loudest, and on a page that is the hero line. When no facts were read yet (an account from
 * before business_facts, or the deep read still running) the page's own copy stands in.
 */
const lines = (items, quote = false) => (items || []).map((t) => `  - ${quote ? `"${t}"` : t}`);

function block(title, items, quote = false) {
  return items?.length ? [title, ...lines(items, quote)].join("\n") : null;
}

function productLines(p) {
  if (!p?.found) return null;
  return [
    `THE PRODUCT THIS CAMPAIGN SELLS: ${p.title || "unnamed"}${p.price_display ? `, ${p.price_display}` : ""}${p.type ? ` (${p.type})` : ""}`,
    p.description ? `  ${p.description}` : null,
  ].filter(Boolean).join("\n");
}

/**
 * When nothing on file says what this product is like, said rather than left for the writer to
 * fill from the business's other lines (owner call 2026-11-04). Pure.
 */
function productGap(product, facts) {
  if (!product?.found || product.description || facts.about_product?.length) return null;
  return "  Nothing on file describes this product itself beyond its name and price, so the ad shows it as it looks and claims nothing about it that a line below does not say.";
}

const brandColorLine = (brand) => (brand?.look?.color ? `Brand color: ${brand.look.color}` : null);

export function renderClientBlock(sections) {
  const { brand = {}, facts = {}, product, page } = sections || {};
  const b = brand.business || {};
  const v = brand.voice || {};
  const hasFacts = (facts.count || 0) > 0;
  const siteCopy = !hasFacts && page?.site_copy ? String(page.site_copy).slice(0, 1500) : null;
  return [
    `[THE CLIENT] ${b.name || "This business"}${b.industry ? ` (${b.industry})` : ""}`,
    b.description ? `  ${b.description}` : null,
    brandColorLine(brand),
    productLines(product),
    block("About this product:", facts.about_product),
    productGap(product, facts),
    hasFacts ? (product?.found ? "WHAT IS TRUE ABOUT THE BUSINESS, and so about this product only where a line names it. Material to build from, never lines to quote." : "WHAT IS TRUE ABOUT IT. Material to build from, never lines to quote.") : null,
    // Any business, not only software: what it is, what it is made of or how it works, what the buyer gets.
    block("What it is and what the buyer gets:", facts.how_it_works),
    block("Proof it can back up:", facts.proof),
    block("What the buyer would use instead:", facts.alternative),
    block("Other facts:", facts.detail),
    !hasFacts ? block("What it does, in the owner's words:", b.value_props) : null,
    block("What customers say, in their own words:", facts.customer_words, true),
    block("How the business talks, its own lines:", [...(facts.brand_words || []), ...(hasFacts ? [] : v.examples || [])].slice(0, 8), true),
    v.tone?.length ? `Voice: ${v.tone.join(", ")}.` : null,
    brand.buyer?.who ? `THE BUYER, in the owner's words (theirs to say, so write to them): ${brand.buyer.who}` : null,
    v.words_to_avoid?.length ? `Never use: ${v.words_to_avoid.join(", ")}.` : null,
    v.off_limits?.length ? `Off-limits: ${v.off_limits.join("; ")}.` : null,
    siteCopy ? `WHAT THEIR PAGE SAYS:\n${siteCopy}` : null,
  ].filter(Boolean).join("\n");
}

/**
 * The business in a few lines: who it is, what it does, who buys, and the rules. Pure.
 *
 * ⚠️ WHAT BLOT'S PLAIN CHAT THINKS WITH (owner call 2026-10-31). With every Business Context fact in
 * view, the chat's angles were those facts said back ("20 creatives from one photo"), the 93% measured
 * 2026-10-26; an instruction beside the list never beat the list. The full facts still make each ad
 * true: the ad writer and the claims judge read renderClientBlock, and read_business brand returns it.
 */
export function renderClientSummary(sections) {
  const { brand = {} } = sections || {};
  const b = brand.business || {};
  const v = brand.voice || {};
  return [
    `[THE CLIENT] ${b.name || "This business"}${b.industry ? ` (${b.industry})` : ""}`,
    b.description ? `  ${b.description}` : null,
    brandColorLine(brand),
    brand.buyer?.who ? `THE BUYER, in the owner's words: ${brand.buyer.who}` : null,
    v.words_to_avoid?.length ? `Never use: ${v.words_to_avoid.join(", ")}.` : null,
    v.off_limits?.length ? `Off-limits: ${v.off_limits.join("; ")}.` : null,
  ].filter(Boolean).join("\n");
}
