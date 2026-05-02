# Margin-Tier Decision Rules — 2026 Research

**Author:** Blot research agent
**Date:** 2026-05-01
**Scope:** Research-backed margin-tier rules for four decision sites in the v5 plan generation pipeline.
**Companion file:** `.claude/research/marginTierPlaybook-draft.js`

---

## Why margin tier matters

Margin tier (LOW <25%, MID 25-50%, HIGH >=50%) does **not** influence Meta's ad delivery rates — CTR, CPM, and CVR are buyer-behavior driven, not seller-economics driven. The prior funnel-benchmark research (`.claude/research/2026-meta-funnel-benchmarks.md`) explicitly excluded margin tier from those tables for that reason.

What margin tier **does** affect: **decisions** that the system makes when generating a plan. Specifically:

1. Which optimization event to pick (low-margin can't afford waste during learning).
2. The learning-floor event-count threshold (more false positives are unaffordable when each is more expensive).
3. The "verdict" cutoffs in the profitability check (less slop tolerance below break-even).
4. The CPA-drift kill threshold (less cushion to absorb volatility).

Each of these is a **business-economics** decision, not a Meta-platform decision. The literature for these is scattered (kill thresholds and ROAS targets are heavily covered; margin-conditioned optimization-event choice is essentially uncovered) — this report is honest about which rules are research-backed (HIGH/MODERATE) vs. reasoning-from-economics with no external source (LOW).

---

## Executive summary — coverage by decision site

| Decision site | Confidence | Notes |
|---|---|---|
| 1. Optimization event choice by margin | **MODERATE** | The 50-events/week floor and event-ladder are HIGH-confidence FACTS [^1][^2][^3]. Margin tier as a *decision input* is **internally derived** — no source explicitly conditions optimization event on margin. Reasoning-from-economics is sound (low-margin = each wasted dollar in learning is a higher % of expected profit), so we use a "graduate-up" required-events multiplier that scales by tier. |
| 2. Learning-floor event count | **MODERATE** | Meta's 50/week is FACT for 2026 [^1][^2][^3][^4]. *Per-tier inflation* (e.g. 75/week for LOW, 60/week for MID) is **not in any 2026 source we found** — it's a statistical-power argument from the desire to reduce false-positive winners on a thinner margin. We recommend leaving the budget-floor at 50/week and instead using a margin-tier confidence band on early-decisions (don't kill or scale until N events accumulated, where N grows for thinner margin). |
| 3. Profitability verdict thresholds | **HIGH** | Break-even ROAS = 1/margin is FACT (deterministic math) [^5][^6][^7]. Target-ROAS multiple above break-even is well-covered (commonly 1.5–2x break-even) [^5][^6][^7][^8]. Tier-specific differentiation (LOW needs more buffer above break-even; HIGH can run closer) is **HIGH** because Foundry CRO 2026 [^5] and TGM 2026 [^6] both explicitly call out that thin-margin brands should set their verdict bar higher. |
| 4. Kill threshold CPA drift | **MODERATE-HIGH** | Coinis 2026 [^9] and Modern Marketing Institute 2026 [^4] both publish numeric CPA-drift kill rules. Tier-specific differentiation (LOW = tighter drift before kill; HIGH = more cushion) is **MODERATE** — the math is in Wayflyer/Eightx contribution-margin guidance [^7][^11], but no single source publishes a per-tier table. We derive it from break-even-distance + observed industry tolerance bands. |
| Bonus: creative strategy by margin | **LOW** | Some 2026 commentary on discount-led creative for low-margin products [^12], but no deterministic rule emerges. Documented qualitatively, no rule shipped. |

---

## Decision Site 1 — Optimization Event Choice by Margin

### Background

Current code in `src/lib/ads/business/computeOptimizationEventCascade.js` chooses among PURCHASE / ADD_TO_CART / VIEW_CONTENT / LINK_CLICK based on whether projected weekly events at the target CPA clear the 50-event threshold. Margin tier is currently not a factor.

### Research findings

**Meta's 50-events/week threshold is unchanged in 2026** [^1][^2][^3][^4]. The threshold is officially "approximately 50 optimization events per week per ad set" per the Meta Business Help Center docs [^1] (still active May 2026).

**The optimization-event ladder (Purchase -> InitiateCheckout -> ATC -> ViewContent -> LandingPageView) is universally cited** [^2][^3][^4]. Modern Marketing Institute's 2026 framework [^4] is the most explicit:

| Average CPA | Daily budget | Recommended event |
|---|---|---|
| $5–$15 | $50–$75/day | Purchase |
| $15–$40 | $100–$150/day | Purchase OK if budget present, else step down |
| $40–$100 | $200–$400/day | Need significant budget for Purchase; step down at lower spend |
| $100+ | Use higher-funnel | ATC or InitiateCheckout |

**ATC fires ~5–10x as often as Purchase** [^2][^3] — confirms the existing 4:1 ratio in the Blot code is conservative. Lebesgue [^10] reports prospecting ATC rate at 7.2% of clicks vs prospecting Purchase rate ~1.6% (Triple Whale 2025 blended), implying ATC : Purchase ~= 4.5:1. The "5–10x" figure cited by AdStellar [^2] likely includes retargeting. For prospecting, **4–5x is the credible ratio**.

**ViewContent / LPV : Purchase ratio** is ~25–40x from the funnel benchmarks (LPV/click ~65%, Purchase/click ~1.6% blended -> ratio ~40x). The current Blot code uses 16:1 which is conservative on the safe side (i.e. it triggers earlier). For 2026, **30:1 is a more accurate central estimate** based on Lebesgue + DTC Pages funnel data.

**Margin tier as a decision input — no direct source.** No 2026 source we found explicitly conditions optimization event choice on margin tier. The reasoning-from-economics argument:

- The learning phase costs ~1–2 weeks of spend before the algorithm stabilizes.
- During learning, CPA runs 20–40% above target on average (Coinis 2026 [^9] implies this — they say "10-30% above target = hold for trend, 50%+ = kill" which means in-learning drift is normal up to ~30%).
- For a brand with 70% margin, a 30% CPA overrun in learning consumes a small slice of total profit. For a brand with 20% margin, the same 30% overrun can consume the entire planned profit and turn the campaign net-negative.
- Therefore: **low-margin advertisers should err toward higher-funnel optimization events** (which exit learning faster, even if they correlate less perfectly with revenue) **at lower CPA-coverage ratios** than high-margin advertisers can tolerate.

### Recommended rule

**Compute a margin-tier-conditioned event-count multiplier**, applied to the 50/week threshold:

| Margin tier | Required projected weekly events | Reasoning |
|---|---|---|
| HIGH (>=50%) | 50 | Standard Meta floor — high margin can tolerate normal learning-phase drift. |
| MID (25-50%) | 60 | 20% buffer — internally derived from cost-of-false-positive math. |
| LOW (<25%) | 75 | 50% buffer — 30% in-learning CPA drift on a 20%-margin product is profit-destroying; choosing a higher-funnel event one tier sooner reduces wasted learning-phase spend. |

This is implemented as: `requiredWeeklyEvents = 50 * tierMultiplier`. If projected weekly Purchases < required, step down to ATC; etc.

**Confidence:** MODERATE. The 50-event floor is HIGH-confidence FACT. The per-tier multiplier is internally-derived reasoning-from-economics. No source publishes a per-margin-tier event count.

### Edge cases / what we DON'T know

- We don't know if Meta's algorithm performs measurably differently on ATC vs Purchase optimization for a thin-margin brand vs a fat-margin brand. The choice is a *business* decision (don't waste cash in learning) not a *delivery* decision (Meta delivers the same events at the same cost regardless of margin).
- Advantage+ Shopping Campaigns (now default per OptiFOX 2026 [^13]) increasingly hide the optimization-event choice. For Blot's manually-structured campaigns, the choice still matters; for ASC campaigns, this rule is moot.

---

## Decision Site 2 — Learning-Floor Event Count

### Background

Current code uses `learning_floor = target_cpa * 50 / 7` (i.e. 50 events / 7 days * CPA). This sets the *minimum daily budget* required to clear learning.

### Research findings

**The 50/week floor is unchanged in 2026** [^1][^2][^3][^4][^14]. Multiple sources phrase it as "approximately 50 optimization events per week" — emphasizing the *approximate* and that quality of signal matters more than raw count [^14].

**Daily budget heuristics in 2026:**
- "Daily budget should be at least 10x target CPA per ad set" — AdStellar 2026 [^2].
- "At least 5x target CPA per day per ad set" — Coinis 2026 [^9] (less conservative).
- "If target CPA is $30, you need $300/day" — AdStellar 2026 [^2] (10x rule).

The Blot formula `target_cpa * 50 / 7` resolves to ~7.14x CPA per day — between the 5x and 10x rules cited in 2026. **That's the right zone**; no change needed at the cross-tier level.

**Per-margin-tier inflation — no direct source.** No 2026 source we found publishes "low-margin products need 75 events/week instead of 50" or similar.

### Recommended rule

**Don't change the budget floor.** Keep `learning_floor = target_cpa * 50 / 7` for all tiers.

However, **use the margin tier to inflate the *evaluation* event count** before declaring a winner or running a kill decision. This is the same idea as in Decision Site 1 but applied to the evaluation, not the learning entrance:

| Margin tier | Min events before declaring winner | Min events before kill |
|---|---|---|
| HIGH | 50 | 50 |
| MID | 60 | 60 |
| LOW | 75 | 75 |

Reasoning: this is statistical-power, not platform mechanics. With a 20%-margin product, a false-positive winner costs more (each "winner" carries through to a high-spend phase where waste is amplified). Requiring more events tightens confidence intervals before committing budget.

**Confidence:** MODERATE. Same reasoning as Decision Site 1 — internally derived from statistical-power + economics, not from a published source.

### Edge cases / what we DON'T know

- The 50/week threshold is a *practical* heuristic from Meta, not a statistical rigor floor. The 95%-CI for a binomial CVR test typically needs 300-500 events, not 50. So the per-tier inflation we propose is still under-powered relative to true significance — it's a directional improvement, not a rigor fix.
- Meta itself has been quieter on the 50-event rule in 2025-26 — newer Help Center copy [^1] phrases it as "approximately" and emphasizes signal *consistency* over count. Our rule may be stricter than Meta's own current guidance.

---

## Decision Site 3 — Profitability Verdict Thresholds

### Background

Current code (`src/lib/ads/business/profitabilityCheck.js`) uses a flat +/-15% buffer around break-even ROAS for all margin tiers:
- `green if projectedRoas >= breakEvenRoas * 1.15`
- `red if projectedRoas < breakEvenRoas * 0.85`
- `amber` otherwise

Margin tier is currently not a factor.

### Research findings

**Break-even ROAS = 1 / gross_margin** is FACT [^5][^6][^7][^8]. Foundry CRO 2026 [^5] table:

| Margin | Break-even ROAS |
|---|---|
| 20% | 5.0x |
| 30% | 3.3x |
| 50% | 2.0x |
| 70% | 1.43x |

**Target ROAS above break-even** is well-covered:
- Foundry CRO 2026 [^5]: "common rule of thumb is **2x break-even** for a healthy target."
- TGM 2026 [^6]: "Target ROAS = Break-even ROAS * (1 + Desired Profit %). 2.0x * 1.25 = 2.5x target ROAS" (i.e. **+25% buffer**).
- Eightx 2026 [^7]: "add a **0.5x to 1.0x buffer** above break-even."
- Promarketer 2026 [^8] tier-stratified: "high-margin brands (digital, software) can be profitable at 2x, **low-margin brands may need 8x or higher**."
- Adligator 2026 [^20]: "low-margin products (20-30%) may need 5x-8x ROAS to maintain profitability."

**Margin-tier asymmetry** is the key finding. The TGM [^6] formula `target = break_even * (1 + buffer)` produces *absolute* ROAS targets that scale dramatically with margin:

| Margin | Break-even | Target with +25% buffer | Target with +50% buffer |
|---|---|---|---|
| 20% (LOW) | 5.0x | 6.25x | 7.5x |
| 30% | 3.3x | 4.16x | 5.0x |
| 50% (MID/HIGH boundary) | 2.0x | 2.5x | 3.0x |
| 70% (HIGH) | 1.43x | 1.79x | 2.14x |

The implication is that LOW margin brands need substantially higher *absolute* ROAS to break even, AND a modest %-buffer translates to a much larger *absolute* ROAS gap. For our 3-tier system this means:

**The buffer should NOT scale with tier in dollar terms**; what should scale is the **% buffer above break-even** to count as "green":

| Tier | Buffer for green | Buffer for red | Reasoning |
|---|---|---|---|
| HIGH (>=50% margin) | +15% above break-even | -15% below | Existing Blot logic. HIGH margin can absorb a tight verdict — there's already cushion in unit economics. |
| MID (25-50%) | +25% above break-even | -15% below | Per TGM 2026 [^6] "1+25%" rule. |
| LOW (<25%) | +50% above break-even | -10% below | Per Promarketer 2026 [^8] (low-margin needs higher target) and Foundry [^5] (2x break-even = +100% rule of thumb). We use +50% as conservative midpoint. The red threshold tightens to -10% because low-margin brands have less room to recover from a near-break-even verdict. |

### Recommended rule

```text
green:  projectedRoas >= breakEvenRoas * (1 + greenBuffer[tier])
red:    projectedRoas < breakEvenRoas * (1 - redBuffer[tier])
amber:  otherwise

greenBuffer = { HIGH: 0.15, MID: 0.25, LOW: 0.50 }
redBuffer   = { HIGH: 0.15, MID: 0.15, LOW: 0.10 }
```

**Confidence:** HIGH. Multiple 2026 sources support the asymmetric-buffer pattern. The specific +15/+25/+50 numbers are interpolated from the literature's range (TGM's "1.25x" and Foundry's "2x" anchor the band).

### Edge cases / what we DON'T know

- The buffer applies to *projected* ROAS at industry-prior performance. Brand-specific historical ROAS (L1/L2 in the v5 waterfall) should override this. The buffer is a statistical-margin against industry-prior uncertainty, not against actual performance.
- "+50% buffer for LOW margin" is tighter than Promarketer's "8x = +60% above 5x break-even" rule [^8]. We're being conservative here. If low-margin brands hit too many "green" verdicts, dial up to +75%.

---

## Decision Site 4 — Kill Threshold CPA Drift

### Background

Blot does not yet have a deployed kill-threshold rule. The architecture (BLOT-V5-ARCHITECTURE.md sec 10/11) calls for a kill signal when CPA drifts above a threshold. We need to set that threshold.

### Research findings

**Universal hard kill rules from 2026 sources:**
- "3x target CPA spent with zero purchases = kill immediately" — Coinis 2026 [^9].
- "Triple Whale Sinking Ship: spent >=3x AOV with zero ROAS = auto-kill" — Triple Whale Rules Engine docs [^15].
- "Triple Whale Leaky Bucket: spent >=3x AOV with below-account-avg ROAS = auto-kill" — same [^15].

**CPA-drift kill thresholds (post-learning):**
- "Day 10+, CPA >50% above target with no downward trend = pause ad set" — Coinis 2026 [^9].
- "10–30% above target = hold 3 days for trend" — Coinis 2026 [^9] gray zone.
- "AdAmigo example rule: pause when CPA above 2–3x target" [^16] — wider threshold for pause vs kill.

**Margin-tier-specific kill rules — no direct source.** No 2026 source publishes a per-margin-tier kill table. The reasoning-from-economics argument:

- Each $1 of CPA drift above target consumes 1 break-even-CPA worth of profit.
- For a LOW margin product: break-even CPA is small (e.g. 20% margin * $50 AOV = $10 BE-CPA). A 50% drift = $5 over target = significant chunk of $10 BE-CPA buffer.
- For a HIGH margin product: BE-CPA is large (e.g. 70% margin * $50 AOV = $35 BE-CPA). 50% drift = $5 over target = small chunk of $35 BE-CPA buffer.
- Therefore: **LOW margin needs tighter drift tolerance** before declaring the campaign no-longer-profitable.

The *honest* finding is: per-tier kill drift is a *secondary* effect when target CPA is already margin-aware. The primary kill rule (50% above target, day 10+) holds across tiers. The per-tier adjustment is small and conservative.

### Recommended rule

| Margin tier | Hard-kill: spend with zero purchases | CPA drift kill (day 10+) | CPA drift hold-zone |
|---|---|---|---|
| HIGH (>=50%) | 3x target CPA | 60% above target | 10–60% |
| MID (25-50%) | 3x target CPA | 50% above target | 10–50% |
| LOW (<25%) | 2.5x target CPA | 40% above target | 10–40% |

The hard-kill rule for LOW margin tightens to 2.5x (from 3x) because every dollar of zero-conversion spend on a thin-margin product is closer to absolute loss territory.

The CPA drift kill tightens by 10 percentage points per tier from MID's 50%-above-target baseline.

**Confidence:** MODERATE. Coinis 2026 [^9] and Triple Whale [^15] anchor the 50%-above-target and 3x-CPA-zero-purchases rules at HIGH confidence. The per-tier adjustment is internally derived (no published source by margin tier).

### Edge cases / what we DON'T know

- Kill rules should also factor in time (not just %drift). "50% above target after spending 5x target CPA" is a more rigorous formulation than "50% above target by day 10". The latter assumes a daily budget of ~5xCPA which is itself the learning floor — close enough for v1.
- Kill rules don't distinguish drift caused by attribution lag (purchases will come in 2–3 days late) vs a true performance regression. In 2026, attribution windows are tightening (per Three Chapter Media [^17]) so this concern is more salient.

---

## Bonus — Creative Strategy by Margin

### Research findings

**Discount-led creative for low-margin products:**
- Verdemedia 2026 [^12]: "discounts drive volume but can train customers to wait for sales and erode margins. Use for customer acquisition on proven products, **but avoid them if you're building a premium brand or if your margins don't support it**."
- StackMatix 2026 [^18]: "best-performing ads use UGC-style visuals, mention a concrete benefit or discount."

The literature is **divided** — some sources recommend discount-led hooks for fast learning-phase exit on low-margin products, others warn it erodes the very margin the brand is trying to protect.

### No deterministic rule emerges. Recommended action: defer.

If we shipped a rule, it would be: "for LOW margin tier, prefer benefit-led over discount-led hooks unless the brand explicitly opts in." But this is opinion, not research.

**Confidence:** LOW (no consensus). Defer to brand kit / human judgment.

---

## Bibliography

[^1]: **Meta Business Help Center — About the Learning Phase.** <https://www.facebook.com/business/help/112167992830700> — accessed 2026-05-01.

[^2]: **AdStellar 2026 — Meta Ads Learning Phase Struggles: Complete Guide.** <https://www.adstellar.ai/blog/meta-ads-learning-phase-struggles> — accessed 2026-05-01.

[^3]: **Cometly 2026 — Facebook Ads Learning Phase Stuck: Fix Guide.** <https://www.cometly.com/post/facebook-ads-learning-phase-stuck> — accessed 2026-05-01.

[^4]: **Modern Marketing Institute 2026 — How to Exit the Meta Ads Learning Phase Fast and Start Scaling Profitably.** <https://www.modernmarketinginstitute.com/blog/how-to-exit-the-meta-ads-learning-phase-fast-and-start-scaling-profitably-in-2026> — accessed 2026-05-01. Includes specific CPA x daily-budget recommendation table.

[^5]: **Foundry CRO 2026 — ROAS Benchmarks by Industry + Free Break-Even Calculator.** <https://foundrycro.com/blog/roas-benchmarks-by-industry-2026/> — accessed 2026-05-01. Contains explicit margin/break-even ROAS table and "2x break-even = healthy target" rule.

[^6]: **Top Growth Marketing 2026 — ROAS Calculator Free Break-Even & Target Tool.** <https://topgrowthmarketing.com/tools/roas-calculator/> — accessed 2026-05-01. Source for `Target ROAS = Break-Even ROAS * (1 + Desired Profit %)` formula.

[^7]: **Eightx 2026 — Break-Even ROAS Calculator + Average DTC Gross Margin (SEC Data).** <https://eightx.co/tools/break-even-roas-calculator> and <https://eightx.co/blog/average-dtc-gross-margin-public-companies> — accessed 2026-05-01. Median DTC gross margin: 57% (p25 46%, p75 64%) from 11 public companies.

[^8]: **Promarketer 2026 — Break Even ROAS Calculator & guidance.** <https://www.promarketer.ca/calculators/break-even-roas-calculator> — accessed 2026-05-01. Source for "low-margin brands may need 8x or higher ROAS" (cited in Site 3).

[^9]: **Coinis 2026 — When to Kill a Meta Ad and When to Give It More Time.** <https://coinis.com/blog/when-to-kill-meta-ads-decision-framework> — accessed 2026-05-01. Numeric kill rules: 3x target with zero purchases, 50%+ above target by day 10, 10-30% gray zone.

[^10]: **Lebesgue — Add-to-Cart Rate Benchmarks for Facebook Ads.** <https://lebesgue.io/facebook-ads/add-to-cart-rate-benchmarks-a-closer-look-at-facebook-ads> — accessed 2026-05-01. ATC rate: 7.2% prospecting, 17.5% retargeting.

[^11]: **Wayflyer 2026 — Contribution Margin: Formula, Calculator & Examples.** <https://wayflyer.com/blog/contribution-margin-over-revenue> — accessed 2026-05-01. CM3 floor 20%, sustainable target 20-25%, best-in-class 25-35%.

[^12]: **Verdemedia 2026 — Small Business Guide to Meta Ads Creative.** <https://verdemedia.com/blog/the-guide-to-meta-ads-creative-2026> — accessed 2026-05-01.

[^13]: **OptiFOX 2026 — Meta Ads Best Practices: Advantage+ Shopping Campaigns & Ecommerce Strategy.** <https://optifox.in/blog/meta-ads-best-practices-2026/> — accessed 2026-05-01.

[^14]: **Wonderful 2026 — Meta Ads Learning Phase 50 Conversions Per Week Help Center.** <https://www.usewonderful.com/blog/meta-ads-learning-phase-50-conversions-per-week-help-center> — accessed 2026-05-01.

[^15]: **Triple Whale 2025/26 — How Rules Engine Saves Time for Ecom Businesses.** <https://www.triplewhale.com/blog/rules-engine-explained> — accessed 2026-05-01. Sinking Ship + Leaky Bucket auto-kill rules.

[^16]: **AdAmigo 2026 — Ultimate Guide to Automated Campaign Pausing in Meta Ads.** <https://www.adamigo.ai/blog/ultimate-guide-to-automated-campaign-pausing-in-meta-ads> — accessed 2026-05-01. "Pause High CPA Campaigns Above $50" example, 2-3x target threshold.

[^17]: **Three Chapter Media 2026 — Why Did My Meta Ads Performance Drop? The 2026 Attribution Update Explained.** <https://www.threechaptermedia.com/blog/meta-ads-performance-drop-2026> — accessed 2026-05-01.

[^18]: **StackMatix 2026 — Best Meta Ads Examples for Facebook & Instagram.** <https://www.stackmatix.com/blog/meta-ads-examples> — accessed 2026-05-01.

[^19]: **Northbeam 2026 — Benchmarks & Stoplights: Turning Data Into Daily Decisions.** <https://www.northbeam.io/blog/benchmarks-stoplights-turning-data-into-daily-decisions-for-ad-optimization> — accessed 2026-05-01. Stoplight framework (custom benchmarks, no published universal numbers).

[^20]: **Adligator 2026 — Meta Advantage+ Shopping Campaigns Setup & Optimization Guide.** <https://adligator.com/blog/meta-advantage-plus-shopping-campaigns-guide> — accessed 2026-05-01. "Low-margin products (20-30%) may need 5x-8x ROAS to maintain profitability."

---

## What we DON'T know — open questions

1. **Does Meta's algorithm itself perform differently for thin-margin products?** Almost certainly no — Meta sees impressions, clicks, and pixel events; it doesn't see margins. But we have no published study testing this. The decision to pick a higher-funnel optimization event for thin-margin brands is a *business* decision (don't waste cash in learning), not a *delivery* decision.

2. **How does this interact with Advantage+ Shopping Campaigns (ASC)?** ASC is now default for ecommerce per OptiFOX 2026 [^13]. ASC abstracts away the optimization-event choice — it's always purchase-optimized. For ASC campaigns, the optimization-event rule is moot but the kill-threshold and verdict rules still apply.

3. **Is there a published margin-tier x industry interaction?** No 2026 source we found cross-cuts margin tier with industry. Beauty might have 80%+ margin and Fashion 55-65% [^11], so the tier multipliers we're shipping are likely already implicit in the industry-level multipliers via correlation. We may be double-counting; needs validation against shipped campaigns.

4. **The 50-event/week floor itself is being softened by Meta in 2025-26.** Wonderful 2026 [^14] notes Meta's own copy now says "approximately 50" and emphasizes signal *consistency*. We should monitor whether the floor is officially deprecated; if so, our entire computeOptimizationEventCascade architecture needs revisiting.

5. **Attribution-window changes.** Three Chapter Media 2026 [^17] notes 2026 attribution updates compressed reporting windows. Kill thresholds based on observed CPA need to account for late-attribution events; current rules treat day-10 CPA as ground truth.
