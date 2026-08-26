/**
 * Creative direction playbook — what makes good ad creative.
 * Synthesizes from existing creativePlaybooks.js and hormoziCreativeConstraints.js.
 *
 * Sources:
 * - David Ogilvy: Confessions of an Advertising Man
 * - Alex Hormozi: $100M Offers, $100M Leads
 * - Eugene Schwartz: Breakthrough Advertising (awareness levels)
 * - Meta: Creative best practices (2025–2026)
 * - Demand Curve / Neal O'Grady: hook frameworks
 *
 * @see creativePlaybooks.js — awareness levels, hook patterns, archetypes
 * @see hormoziCreativeConstraints.js — Ogilvy + Hormozi principles
 */

import { HOOK_PATTERNS_BY_ANGLE, HEADLINE_FORMULAS } from "./creativePlaybooks";
import { OGILVY_PROMPT, HORMOZI_VALUE_EQUATION_PROMPT } from "./hormoziCreativeConstraints";

export const PLAYBOOK_META = {
  summary: "What separates an ad that works from one that does not. Built from Ogilvy on headlines, Hormozi on making an offer feel worth more than it costs, and Schwartz on how much the reader already knows about their problem.",
  usedFor: "Added to the chat when someone asks how to make a better ad. It pulls the hook and headline patterns from Creative Playbooks and the copy rules from Hormozi Creative Constraints.",
  lastReviewed: "2026-01-15",
  nextReviewDue: "2026-04-15",
  sources: [
    { name: "David Ogilvy", url: "https://en.wikipedia.org/wiki/Confessions_of_an_Advertising_Man", accessed: "2026-01-15" },
    { name: "Alex Hormozi", url: "https://www.acquisition.com", accessed: "2026-01-15" },
    { name: "Eugene Schwartz", url: "https://en.wikipedia.org/wiki/Breakthrough_Advertising", accessed: "2026-01-15" },
    { name: "Meta Creative Best Practices", url: "https://www.facebook.com/business/help/", accessed: "2026-01-15" },
  ],
  valuesToVerify: ["creative budget ranges", "fatigue timelines"],
};

/**
 * Get creative direction knowledge block for system prompt injection.
 * Covers: what makes good creative, testing priorities, format guidance.
 * @returns {string}
 */
export function getCreativeDirectionBlock() {
  // Synthesize hook patterns into a compact reference
  const hookSummary = Object.entries(HOOK_PATTERNS_BY_ANGLE)
    .slice(0, 4) // Top 4 angles
    .map(([angle, patterns]) => `  ${angle}: ${patterns.join(", ")}`)
    .join("\n");

  return `
CREATIVE DIRECTION KNOWLEDGE — use this to answer the user's question accurately.

WHAT MAKES GOOD AD CREATIVE (research-backed):
1. Hook (first 1-3 seconds / first line): This is everything. 80% of ad performance is the hook.
   - Must stop the scroll in < 1 second
   - Types that work: curiosity gap, bold claim, specific result, pattern interrupt, direct question
   - Bad hooks: vague statements, "Check this out", starting with brand name

2. Visual principles:
   - High contrast and bright colors outperform muted tones in feed
   - Faces (especially making eye contact) increase stop rates
   - Text overlay: keep to < 20% of image area (Meta penalizes heavy text)
   - Product should be visible and prominent, not buried in design

3. Copy structure (Meta primary text):
   - Line 1: Hook (stop scroll, create curiosity)
   - Line 2-3: Agitate problem or present transformation
   - Line 4-5: Solution + proof (specific numbers, testimonials)
   - Final line: CTA (clear action, reduce friction)
   - Keep under 125 characters for the preview line — the rest is "See more"

4. Headline (appears below image, max 40 chars):
   - Benefit-led, specific, include brand when it fits
   - "Save 30% Today" > "Check Out Our Sale" > "Welcome to Our Store"

ANDROMEDA & CREATIVE DIVERSITY (Meta 2025-2026):
- Meta's Andromeda retrieval engine matches creative to users based on behavioral signals. Creative diversity IS your targeting now.
- Aim for diverse creative concepts — vary angle (benefit vs curiosity vs social proof), format (static vs video vs carousel), and visual style (product shot vs lifestyle vs UGC).
- Creative Similarity above 60% triggers retrieval suppression — CPMs rise, reach drops. Vary your assets.
- Ad fatigue happens faster under Andromeda. Top performers drop off after 2-4 weeks. Plan for continuous creative refresh.
- Low budget? Quality and diversity over volume. 3-5 genuinely different creatives beats 10 similar ones.
- Budget-aware creative counts: <$30/day → 3-5 creatives, $30-100 → 6-8, $100-300 → 8-12, $300+ → 10-20.

TESTING PRIORITIES (what to test first):
1. Hooks — test 3-5 different hooks with the same body. Biggest impact on performance.
2. Visuals — same hook, different image/video styles (product shot vs lifestyle vs UGC)
3. Copy angles — benefit vs pain vs social proof vs curiosity
4. Format — once hooks/visuals are proven, test static vs video vs carousel
5. Creative refresh — under Andromeda, continuous creative testing replaces audience testing. Plan 3-4 new variations every 2-4 weeks.

FORMAT GUIDANCE:
- Static image: Fastest to produce, good for clear product shots, promo offers. Works for all placements.
- Video (< 15 sec): Best for hooks that need movement, demos, UGC style. Reels/Stories native format.
- Carousel: Best for multi-product, step-by-step, storytelling. Higher engagement in feed, doesn't work in Stories.
- Key rule: Match format to message. Product launch → lifestyle video + static product shot. Sale → static with clear offer. Tutorial/how-to → video or carousel.

HOOK PATTERNS BY ANGLE (proven structures):
${hookSummary}

${OGILVY_PROMPT.trim()}
${HORMOZI_VALUE_EQUATION_PROMPT.trim()}

Cite these principles when answering. Be specific — give examples tailored to the user's product/brand when known.`;
}
