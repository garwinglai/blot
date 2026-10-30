/**
 * Meta Marketing API best-practices block — current 2025-2026 guidance.
 *
 * Surfaced in the strategist's system prompt so the LLM doesn't reason from
 * stale training-data knowledge of pre-2024 Meta playbooks. This block IS the
 * source of truth for "what Meta recommends right now."
 *
 * Update this when:
 *   - Meta releases new product (Advantage+ X)
 *   - Meta deprecates a feature (e.g. lookalikes increasingly de-emphasized)
 *   - Documented thresholds change (learning phase floor, etc.)
 *
 * Last reviewed: 2026-05-11
 */

export const META_BEST_PRACTICES_BLOCK = `## Meta Best Practices (2025-2026)

This block reflects Meta's current published guidance. Use it to inform
campaign-structure decisions in the strategist's brief.

### Campaign delivery types — when to use which

**ADVANTAGE_PLUS_SHOPPING (ASC)** — Meta's most automated path for ecom DTC sales:
- Requires a Meta product catalog assigned to the ad account (typically
  one-click sync from Shopify via Meta Commerce Manager).
- Meta auto-picks which product to show each user + dynamically composes
  creative from catalog product photos + brand-supplied lifestyle assets.
- Documented case studies: 15-30% better CPA than manual Sales for ecom DTC
  under ~$50k/mo spend, particularly accounts with thin past data.
- Use when: catalog available, primary objective is direct sales, willing to
  let Meta optimize across products.
- Do NOT use when: no catalog, multi-vertical brand wanting product-level
  control, very high spend (>$100k/mo) where manual specialists outperform.

**MANUAL_CBO_ADVANTAGE_AUDIENCE** — Modern default for non-catalog Sales:
- Regular OUTCOME_SALES campaign with single CBO budget at campaign level.
- Each ad set explicitly enables Advantage+ Audience expansion via
  targeting_automation.advantage_audience: 1.
- Meta uses provided geo + age + (optional) interest hints as STARTING POINTS
  but expands beyond when its algorithm finds better-performing users.
- Use when: no catalog (yet), want simple structure (1-2 ad sets), running
  with broad targeting + customer-list exclusion.

**MANUAL_ABO_ADVANTAGE_AUDIENCE** — Multi-ad-set with budget control per set:
- Same as above but ABO (budget at ad set level).
- Use when: separating prospecting vs retention ad sets and want explicit
  per-set budget allocation; cohort math supports retention split.

**MANUAL_CBO_PLAIN / MANUAL_ABO_PLAIN** — No Advantage+ Audience expansion:
- For when you want STRICT targeting (regulated industries, B2B accounts,
  geo-locked test campaigns).
- Generally avoid for standard ecom DTC — Advantage+ Audience outperforms.

### Optimization event hierarchy (for SALES objective)

Pick the most-downstream event Meta can stably optimize on. Rule: Meta needs
~50 events of the chosen type per ad set per 7 days to exit learning phase.
Below that, optimization is unstable and CPAs run 20-50% high.

Recommended thresholds (events / 28 days, conservative floor for stability):
1. **PURCHASE** — strongest revenue signal. Use when pixel has ≥10 in 28d.
2. **INITIATE_CHECKOUT** — purchase-intent proxy when PURCHASE thin. Use ≥10/28d.
3. **ADD_TO_CART** — broader signal but further from revenue. Use ≥25/28d.
4. **VIEW_CONTENT** — last-resort fallback when all else thin. Use ≥50/28d.

Going further from revenue costs ~15-25% CPA per step (Meta optimizes on a
proxy, not the conversion that pays). But running PURCHASE optimization on
a pixel with 0-3 events doesn't optimize — it just learns slowly forever.

### Audience strategy (current best practice)

Meta has been steering ADVERTISERS AWAY from manual lookalikes since 2023:
- **Advantage+ Audience** (ad-set level expansion) replaces most manual
  lookalike use cases. Meta's algorithm finds similar users from a 100M+
  pool vs your custom audience's <1k people.
- **Lookalikes still useful** for: high-quality value-based seeds (top-LTV
  customers), accounts at scale (>$50k/mo) where Advantage+ saturated,
  markets where Advantage+ underperforms.

Customer list value (in modern order):
1. **Exclusion** — universal, always valuable. Don't show ads to people who
   already bought. Works at any audience size.
2. **Existing-customers signal in Advantage+ Sales** — when ASC available,
   marking the audience as "existing customers" lets Meta auto-balance
   prospecting vs retention budget.
3. **Lookalike audience seeding** — useful but increasingly redundant with
   Advantage+ Audience. Requires ≥100 confirmed matches.
4. **Dedicated retention ad set** — direct-target past customers. Requires
   ≥1000 confirmed matches AND budget that can sustain a separate ad set
   above learning floor.

### Privacy floors and approximate counts

For small custom audiences (<1000 actual matches), Meta returns a privacy-
floored approximate_count_lower_bound = 1000. The real number is hidden.
Treat these as "unknown size, likely below 1000" not "1000 matched."
- Exclusion still works fine (Meta excludes everyone in the list regardless).
- Lookalike + retention archetypes do NOT work — we can't confirm the source
  audience is large enough.

### Learning phase mechanics

- **50 events / 7 days per ad set** — documented floor for exit. Below this,
  the ad set never exits learning, CPAs are unstable, performance unreliable.
- **Significant edits restart learning** — changing audience targeting,
  creative or the optimization event, adding a new ad, or pausing an ad set
  for 7+ days triggers a re-learn. A budget change counts only when it is
  large: Meta publishes no cutoff, and ~20% steps are a cautious buyer habit,
  not a Meta rule. Plan major changes deliberately, not iteratively.
- **Learning-phase CPA is exploration cost, not real CPA** — don't read
  performance during learning as the actual ad set's potential.

### Special Ad Categories (SAC)

Some industries have restricted targeting under Meta's SAC rules:
- HOUSING / EMPLOYMENT / FINANCIAL_PRODUCTS_SERVICES: no age targeting, no detailed targeting,
  no zip-level geo, no lookalikes from customer lists.
- POLITICS / ISSUES OF SOCIAL IMPORTANCE: required disclosure + paid for by.
- GAMBLING / ALCOHOL: country-specific allow lists.

When SAC applies, use plain MANUAL targeting (no Advantage+ Audience
expansion to restricted attributes) and ensure special_ad_categories array
includes the right values on the campaign create.

### What NOT to do (common mistakes)

- Don't run multiple ad sets when budget can't sustain learning floor for
  EACH. Two undertfunded ad sets perform worse than one funded one.
- Don't pick PURCHASE optimization on a pixel with no PURCHASE events. Use
  the upstream-event recommendation instead.
- Don't fragment broad targeting into many narrow interest ad sets — Meta's
  Advantage+ Audience does this better at the ad-set level.
- Don't run lookalikes from privacy-floored small lists — the source signal
  is too thin to produce a useful seed.
- Don't include past customers in cold prospecting targeting — exclude them
  via excluded_custom_audiences. Otherwise budget burns on people who bought.
`;
