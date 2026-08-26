/**
 * Platform best practices playbook — Meta placements and format guidance.
 * Research-backed recommendations for where and how to run ads.
 *
 * Sources:
 * - Meta Business Help Center: placement specs, Advantage+ placements
 * - Industry consensus: format performance by placement
 * - Meta (2025–2026): creative specs, placement recommendations
 */

export const PLAYBOOK_META = {
  summary: "Where ads should run across Meta and what each spot needs. Covers placements, Advantage+, and the sizes and formats that hold up in each one.",
  usedFor: "Added to the chat when someone asks where their ads should run or what format to use.",
  lastReviewed: "2026-01-15",
  nextReviewDue: "2026-04-15",
  sources: [
    { name: "Meta Business Help Center", url: "https://www.facebook.com/business/help/", accessed: "2026-01-15" },
    { name: "Meta Advantage+", url: "https://www.facebook.com/business/help/advantage-plus", accessed: "2026-01-15" },
  ],
  valuesToVerify: ["creative specs", "placement recommendations"],
};

/**
 * Get platform best practices knowledge block for system prompt injection.
 * Covers: Feed vs Stories vs Reels, Advantage+ placements, format by objective.
 * @returns {string}
 */
export function getPlatformBestPracticesBlock() {
  return `
PLATFORM BEST PRACTICES KNOWLEDGE — use this to answer the user's question accurately.

PLACEMENTS — where your ads appear:

Feed (Facebook + Instagram):
- Most established, highest reach, most competitive
- Best for: static images, carousels, short video (< 30s)
- Specs: 1:1 (square) or 4:5 (portrait) recommended. 1080x1080 or 1080x1350.
- Tips: High-contrast visuals, text overlay < 20%, strong first line of copy

Stories (Facebook + Instagram):
- Full-screen vertical, disappears after 24h feel, intimate
- Best for: vertical video, interactive elements, behind-the-scenes
- Specs: 9:16 (1080x1920). Keep under 15 seconds for best completion.
- Tips: Add text/stickers for no-sound viewing, use motion in first 1-2s, clear CTA

Reels (Facebook + Instagram):
- Short-form video, algorithmic discovery, highest organic reach potential
- Best for: UGC-style content, demos, tutorials, trending formats
- Specs: 9:16 (1080x1920). 15-30 seconds optimal, max 90s.
- Tips: Native feel (not polished ads), hook in first 1s, trending audio helps, text overlays for accessibility

Right Column / Sidebar:
- Desktop only, small format, cheaper CPMs
- Best for: retargeting (familiar brand), simple offers
- Not recommended for cold traffic or brand awareness

Audience Network:
- Ads in third-party apps. Lower quality, cheaper.
- Generally not recommended unless maximizing reach at lowest cost.

ADVANTAGE+ PLACEMENTS & CAMPAIGNS (Meta default since Andromeda, Oct 2025):
- Default to Advantage+ placements and Advantage+ campaigns for all tiers.
- Since Andromeda (Oct 2025), Advantage+ campaigns are the default for Sales, Leads, and App Promotion. Advantage+ Audience, Placements, and Creative enhancements are all pre-selected. Keep these defaults unless you have a specific reason to override.
- Algorithm distributes budget to best-performing placements automatically.
- When to override: If you have creative designed specifically for one placement (e.g., vertical video only for Reels), manual placement selection makes sense.
- For testing: Start with Advantage+, let Meta optimize. Review placement breakdown after 7 days to see where your budget went.

FORMAT RECOMMENDATIONS BY OBJECTIVE:
- Awareness: Video (Reels/Stories) for attention, static for brand recall
- Traffic: Static with clear CTA, carousel for multi-page/product
- Leads: Carousel (step-by-step value), static with offer, video testimonial
- Sales: Product-focused static, lifestyle video, carousel for catalogs
- General rule: Test 2-3 formats per campaign. Don't assume video always wins — static outperforms video in many eCommerce categories.

CREATIVE SPECS QUICK REFERENCE:
- Feed image: 1080x1080 (1:1) or 1080x1350 (4:5). < 20% text overlay.
- Feed video: 1:1 or 4:5. < 60s recommended, < 15s for feed scrollers.
- Stories/Reels: 1080x1920 (9:16). 15-30s optimal.
- Carousel: 1080x1080 per card, 2-10 cards. Same aspect ratio across all cards.
- Primary text: < 125 chars before "See more" truncation. First sentence is your hook.
- Headline: < 40 chars. Benefit-led.

Cite these principles when answering. Tailor to the user's specific needs and creative assets when known.`;
}
