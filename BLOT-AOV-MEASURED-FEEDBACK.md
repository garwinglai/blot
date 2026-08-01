# BLOT — Measured AOV Feedback (Phase 2)

Phase 1 (shipped): the value side (break-even / target CPA / ROAS) defaults to the
**advertised unit price**, not the Shopify basket AOV. Basket AOV was store-wide-ish
(all traffic, cross-sell included) and got paired with the single product's margin —
it inflated break-even twice. Unit price is the honest, ad-attributable conversion
value for cold prospecting. Explicit owner-entered AOV (`aov_source === "user_manual"`)
and per-plan overrides are still honored.

Phase 2 lets a product **earn** a higher break-even than unit price with REAL data —
same philosophy as the CPA economics pin: measured truth > proxy > conservative default.

## The gap

- The analyzer already computes the real ad-attributed per-order revenue:
  `campaign_actual_aov = conversionValue / purchases` from live Meta `action_values`
  (`services/analysis/onDemand/gatherFacts.js:392`). This is the truth — what
  ad-driven orders actually totalled.
- But it is **not persisted** into `product_learnings` (crystallization stores the
  derived break-even, not raw AOV) and **not fed back** into future plan builds.
- `resolveRevenuePerOrder` has an `override` slot (`past_campaign_aov`) built for
  exactly this — but **no runtime caller passes it** (`buildSalesPlan` defaults it
  null; `composePrefilled` only passes the user's per-plan override, mislabeled).

## Plan

1. **Persist measured AOV at crystallization.** In `writeProductLearnings` /
   `crystallizeLearnings`, store the campaign's realized ad-attributed AOV
   (`campaign_actual_aov`) + `sample` (purchase count) + `window_days` + `objective`
   on the learning row. Ad-attributed only (Meta action_values), never store basket.

2. **Read it at plan build.** Add a loader that returns the most relevant measured
   AOV for (product, objective): most recent settled learning with `sample >= N`
   (confidence gate, e.g. ≥30 purchases). STRICT same-objective + same-product —
   reuse the gate from the objective-contamination fix (a Leads order value is not a
   Sales one). Pass it as the `override` into `resolveRevenuePerOrder` /
   `effectiveAov` so break-even keys on realized order value when earned, else unit
   price.

3. **Provenance + display.** Surface "break-even $X, based on $Y realized order value
   from '[campaign]' (N orders)" so the higher break-even is auditable. The pin/
   economics-snapshot should record the real source.

4. **Fix the mislabel** (Phase 1 leftover): the per-plan user override is currently
   wrapped and labeled `past_campaign_aov` in `composePrefilled` /
   `buildAdaptiveStrategistInput`. Label it `user_override` so a hand-typed number is
   never cited as coming from a past Meta campaign.

5. **Analyzer consistency (optional):** the analyzer already prefers realized AOV; its
   fallback now defaults to unit price (Phase 1, via the shared resolver). No change
   needed unless we want the fallback to also read the persisted measured AOV from #1.

## Invariant

Break-even revenue-per-conversion precedence, everywhere:
`explicit override → measured ad-attributed AOV (≥ sample gate, same objective+product)
→ unit price`. The Shopify basket AOV is a context signal only ("buyers of this
typically spend $X/order → consider a bundle"), never the break-even driver.
