/**
 * Current Meta (Facebook / Instagram) ads best practices, as a cited LIVING policy.
 *
 * Fed to the analyzer's reason() prompt as context — the LLM APPLIES these rules to
 * the grounded facts. They are deliberately NOT hardcoded into the deterministic
 * judgment (no "50" baked into the math), so the model stays in charge and the rules
 * stay current without code changes. This is the compliancePolicy pattern: sourced,
 * dated, reviewed periodically.
 *
 * Upgrade path: if we want this auto-refreshed instead of hand-reviewed, swap the
 * constant for an LLM + web_search fetch in the researchBenchmarkBands shape and
 * cache it globally. Not worth the cost/latency while it changes a few times a year.
 *
 * Last reviewed: 2026-06.
 */

export const META_POLICY_REVIEWED = "2026-06";

export const META_BEST_PRACTICES = [
  "CURRENT META BEST PRACTICE (reviewed 2026-06, sources below). Apply these to the",
  "facts as guidance, not hard rules — where a fact contradicts a guideline, say so.",
  "",
  "- Learning phase: an ad set needs about 50 conversions per week, or roughly 7",
  "  days, before its performance is stable enough to JUDGE. Below that, cost per",
  "  result runs 20-50% higher and is NOT final — read a still-learning entity as",
  "  'stabilizing', not 'bad'. Do not call for killing or hard-scaling an entity that",
  "  is below ~50 conversions or 7 days, or still in learning: pausing it resets the",
  "  learning phase and wastes the spend already invested.",
  "- Consolidation is the default structure: fewer, bigger ad sets beat many small",
  "  ones. Five ad sets at $20/day are five starved learning cycles; one at $100/day",
  "  exits learning about 5x faster. If several ad sets are each below the learning",
  "  bar, recommend consolidating them. Adding ad sets to 'test audiences' is an",
  "  anti-pattern now: broad / Advantage+ audiences let Meta's algorithm find buyers.",
  "- Budget structure: prefer Advantage+ Campaign Budget (CBO, budget set at the",
  "  campaign level, Meta allocates across ad sets). On a CBO campaign (is_cbo true),",
  "  scale at the CAMPAIGN level and do NOT recommend per-ad-set budget moves. On a",
  "  manual (ABO) campaign, moving to Advantage+ is often the upgrade.",
  "- Scaling: raise budget about 15-20% every 48-72 hours. A jump over 20% resets the",
  "  ad set's learning phase, so prefer the gradual step.",
  "",
  "Sources: Modern Marketing Institute (2026), Cometly (2026), OptiFOX (2026),",
  "get-ryze (2026).",
].join("\n");
