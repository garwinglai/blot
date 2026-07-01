# BLOT-ANALYSIS-V2-PLAN

Source-of-truth plan for making Blot's campaign analysis think like a current (2026)
Meta media buyer. Extends [BLOT-ANALYSIS-DESIGN.md](./BLOT-ANALYSIS-DESIGN.md) (the
one-brain pipeline: `gatherFacts` → `reason` → `guard`, orchestrated by
`analyzeCampaign`). This doc is the plan for the gaps found in the 2026 review.

> **Build status (2026-06-21): Phases 1-3 SHIPPED.** Best-practice rules were built as
> a hand-reviewed cited policy (`metaBestPractices.js`), not a live LLM fetch — simpler
> for a global rulebook that changes a few times a year, upgradeable later. The recent
> window is behind `ANALYSIS_LIFETIME_VERDICT=1` (revert). `test_new_angle` AND
> `test_new_audience` were both dropped (both error on approve per the Tier 0 audit).
> Deliberately skipped: benchmark cache-TTL tightening (touches shared planning infra,
> low value) and geo segments (not in the sync table; needs a fetch). Tier 0 execution
> still deferred.

## The conviction

Blot already reasons in the right shape (funnel → economics → localize → judge), and
some pieces are genuinely good: it reads Meta's real per-ad-set `learningStatus`,
detects creative fatigue, is objective-aware, and now does break-even profit math. The
gaps are not the reasoning structure. They are (1) it is blind to the breakdowns where
optimization actually happens, (2) it judges on a bar below Meta's own, and (3) it never
learns from the account's own past results. Close those and Blot analyzes like a pro.

## The principle: data is deterministic, rules are fetched, only money is guarded

This shapes every phase. Three different things, handled three different ways, so we
neither over-hardcode nor trust the model's frozen memory:

- **Live data** (this campaign's per-placement CPA, learning status, per-ad-set volume,
  your past results) — the model CANNOT know this. It is fetched / computed deterministically
  and placed in the fact sheet. Most of this plan is exactly this: giving Blot the context
  it can't see.
- **Best-practice rules** (the ~50-conversion learning bar, consolidation, Advantage+
  defaults, scaling cadence) — NOT hardcoded as constants, and NOT left to the model's
  training memory (Meta renames and shifts these yearly: CBO is now "Advantage+ Campaign
  Budget"). They are FETCHED as a cited, cached, living policy (the `funnelEstimator` /
  `compliancePolicy` pattern) and fed to the prompt. The LLM applies them to the data.
- **Money safety** (don't kill an entity still in learning — it resets learning and burns
  spend) — a thin deterministic GUARD. Not because the model doesn't know the rule, but
  because a money-losing miss must be 0%, not occasional.

So the plan is mostly "fetch the right context," not "encode decisions."

## What we are explicitly deferring

- **Execution of new/segment actions (Tier 0).** Per decision, we are NOT wiring the
  executor this pass. Consequence: this plan must NOT make the analyzer recommend an
  `action_type` that cannot execute. New segment insight becomes part of the READ and
  reasoning; recommendations stay within the executable set (or are surfaced as advisory
  text), and any new executable action is flagged for a later execution phase.
- **Dayparting / hourly** (needs an infra decision: hourly insights are expensive).
- **Catalog / product-SKU breakdowns** (only relevant for catalog ads; revisit later).

## Sources (Meta 2026 best practice)

- Learning phase needs ~50 optimization events/ad set/week to exit; CPAs run 20-50%
  higher during learning; killing early forces a fresh learning phase. ([Modern Marketing
  Institute](https://www.modernmarketinginstitute.com/blog/how-to-exit-the-meta-ads-learning-phase-fast-and-start-scaling-profitably-in-2026),
  [Cometly](https://www.cometly.com/post/facebook-ads-learning-phase-stuck))
- Give an ad set ≥50 conversions or 7 full days before judging.
- Consolidation is the cardinal rule: merge starved ad sets so they exit learning faster.
  ([OptiFOX](https://optifox.in/blog/meta-ads-best-practices-2026/))
- Use Advantage+ Campaign Budget (CBO) and let Meta allocate; scale 15-20% every 48-72h.
  ([get-ryze](https://www.get-ryze.ai/blog/meta-ads-budget-planning-how-much-spend-2026))

---

## Phase 1 — See where the inefficiency lives (breakdowns into the analysis)

**Goal:** Blot localizes WHERE to optimize (placement, geo, audience), not just which
funnel stage leaks. A buyer lives in these breakdowns; today the on-demand analyzer never
reads them.

**Why:** `fetchFreshData.js` pulls campaign/adset/ad totals only. Placement / age / gender
/ device breakdowns are synced to `campaign_metrics_breakdowns` for the daily cron but the
on-demand analyzer never reads them. Quality rankings are fetched but never shown to the
LLM. Targeting + creative attributes are fetched then discarded before the prompt.

**Changes:**
1. **Pull breakdowns in the on-demand path.** Decided: read the cron
   `campaign_metrics_breakdowns` table first (placement, geo, age+gender), and fetch only
   the missing / stale dimensions live in `fetchFreshData.js`. Cap the extra insights calls
   (latency: the function is 5-min bounded).
2. **Compute segment facts in `gatherFacts.js`.** For each dimension, compute per-segment
   spend share, cost-per-result, conversion rate, and significance (reuse the `MIN_*`
   gates). Emit a `segments` block: `{ placement:[], geo:[], audience:[] }`, each row
   `{label, spend_pct, cpa_cents, results, rate, significant}`. Flag the outliers (the
   segment burning budget at high cost, the clearly-efficient one).
3. **Surface quality diagnostics on ad nodes.** Thread `quality_ranking`,
   `engagement_rate_ranking`, `conversion_rate_ranking` into each ad's facts, with a plain
   gloss (below-average rankings localize the problem: creative vs audience vs landing).
4. **Light creative context.** Pass a compact per-ad creative summary (format, headline /
   primary text) into ad facts so the LLM can reason about the creative, not just its
   numbers. Keep it short to avoid prompt bloat.
5. **Teach the prompt to use segments** (`reason.js`): add a method step — "localize WITHIN
   the entity too: which placement / geo / audience is winning or wasting budget, with
   enough data. Call it out in the read."

**Recommendations stay executable.** Segment findings enrich the read and reasoning. Where
they imply an action, use an existing executable lever (a budget change, or "refine in
chat"). New segment-executable actions (exclude placement/geo, shift placement budget) are
DEFERRED to the execution phase — do not emit them yet.

**Files:** `fetchFreshData.js`, `src/services/meta/insights.js` (breakdown calls),
`gatherFacts.js` (segments + quality + creative on nodes), `reason.js` (prompt).

**Schema:** none. Facts ride the existing JSONB signal columns.

**Risk:** extra insights calls add latency/cost. Mitigate by reading the cron breakdown
table first and only fetching what's missing/stale; cap to the top dimensions.

---

## Phase 2 — Apply CURRENT Meta best practice (a living policy, not hardcoded rules)

**Goal:** Blot's judgment reflects current (not training-frozen) Meta best practice,
applied by the LLM to the grounded facts, with one thin money-safety guard. No "50" baked
into code, no static rule list that rots when Meta changes.

**The mechanism — a fetched, cited, cached Meta policy.** Build `metaPolicy.js` modeled on
`funnelEstimator.js` (LLM + `web_search`, sources cited, result cached): a single global
"current Meta best-practices rulebook" covering the learning-phase exit bar and the
"don't judge before ~50 conversions / 7 days" rule, learning-phase CPA inflation,
consolidation, Advantage+ / CBO defaults and how to scale each, and the recommended
attribution window. Cached globally with a long TTL (refresh roughly quarterly, or on
cache-miss) so there is no per-analysis fetch cost and it stays current. It is injected
into `reason.js`'s prompt as a cited "current Meta best practices" block, and the LLM
applies it to the fact sheet. This is the same pattern already trusted for benchmarks.

**The deterministic half is DATA, not rules — `gatherFacts.js` must surface the inputs the
policy needs, or the LLM has nothing to apply it to:**
- per-entity conversion counts and `days_running` (to apply the judge bar),
- Meta's real `learningStatus` per ad set (already read),
- per-ad-set volume / spend (to spot starved, consolidation-prone ad sets),
- `is_cbo` and `is_advantage_plus` (from `bid_strategy`, budget level, ASC/Advantage fields
  already fetched in campaign detail),
- the analysis window (see below).
The LLM cannot apply "below the learning bar" without the conversion count in front of it.
That is data, fetched deterministically; the rule that interprets it is fetched policy.

**Vocabulary cleanup:** drop `test_new_audience` from the emitted vocab (dated vs broad /
Advantage+, AND unexecutable). Consolidation stays advisory text this pass (decided) — the
LLM surfaces "these starved ad sets should be merged" from the per-ad-set facts + the
policy. The executable `consolidate_adsets` action waits for the deferred execution phase.

**The one money-safety guard (thin, deterministic):** in `guard.js`, drop an emitted
`kill_ad` / `kill_adset` when the entity is still in Meta's learning phase or below the
policy's judge bar — killing resets learning and burns spend. This is the only hard rule;
everything else is the LLM applying the fetched policy.

**Attribution / lookback window (decided: recent).** Move the canonical verdict from
lifetime to a recent window (last 14 days), widening automatically when conversions are too
thin to read, with lifetime kept as context. This is a deterministic DATA choice (which
window the facts are computed on), in `gatherFacts.js` / the scope path — not a rule. Ship
behind a one-line revert.

**Files:** new `metaPolicy.js` (fetch + cache, funnelEstimator-shaped), `gatherFacts.js`
(surface the inputs + the window change), `reason.js` (consume the policy block; drop
`test_new_audience`), `guard.js` (the kill-during-learning guard).

**Schema:** none for the analysis. The policy cache reuses the existing
`benchmark_research_cache` table the way `funnelEstimator` does (one global row), so no new
table. A dedicated cache table or an executable `consolidate_adsets` action would each be a
schema change needing sign-off — both deferred.

**Risk:** the window change is the one visible behavioral shift (a campaign fine on lifetime
may read worse on 14 days — that is the point); revert-gated. Policy-fetch reliability
mirrors `funnelEstimator`, already trusted in the codebase.

---

## Phase 3 — Get smarter per account (learn from your own results)

**Goal:** Blot calibrates the live read against THIS account's history, instead of judging
every campaign against generic researched benchmarks. This is the gap between a great buyer
and a competent one.

**Why:** `ad_outcomes` and `product_learnings` are written diligently but the live analyzer
never reads them. Benchmarks come from `funnelEstimator` (LLM-researched, cached up to 90
days), not the account's own actuals.

**Changes:**
1. **Feed past results into the live read.** In `analyzeCampaign.js`, load recent
   `product_learnings` for this product (a `loadPastLearnings` helper already exists) and
   pass a compact `prior_results` block into the fact sheet: last campaigns' actual CPA /
   ROAS, variance vs projection, known winning / losing angles.
2. **Teach the prompt to calibrate** (`reason.js`): "if this product's past campaigns ran
   +40% over projected CPA, weight that — set expectations and watch thresholds tighter.
   Prefer a known winning angle."
3. **Tighten benchmark freshness.** Lower the `funnelEstimator` cache TTL or invalidate it
   when a new `product_learnings` row lands, so a heavy user's recent reality isn't lagged.
4. **(Stretch, flagged)** aggregate `ad_outcomes` into the expected bands for the live read.
   More involved; do only after 1-3 land.

**Files:** `analyzeCampaign.js` (load + pass `prior_results`), `reason.js` (prompt),
`funnelEstimator.js` / benchmark cache (TTL/invalidation).

**Schema:** none. Reads existing tables.

**Risk:** low. Worst case is the prior-results block is empty (new product) → falls back to
today's behavior.

---

## Build order

1. **Phase 1** first — highest analytical ROI, no schema change, no behavioral surprise.
   Blot starts seeing placement/geo/audience and quality rankings.
2. **Phase 2** — the best-practice alignment. Gate everything behind a one-line env revert
   given the attribution-window change.
3. **Phase 3** — per-account calibration, once the read is richer and correctly gated.

Each phase is independently shippable and independently revertible. Everything is
deterministic facts + prompt guidance + thin guard — no autonomous execution, HITL intact.

## Decisions (locked 2026-06-21)

1. **Lookback window:** verdict on a recent window (last 14 days, widen when conversions are
   thin), lifetime kept as context. YES, behind a one-line revert.
2. **Consolidation:** advisory text this pass; the executable `consolidate_adsets` action is
   deferred with the execution phase. YES.
3. **Breakdown freshness:** read the cron `campaign_metrics_breakdowns` table first, fetch
   only the missing / stale dimensions live. YES.
4. **Best-practice rules:** a fetched, cited, cached living policy (`metaPolicy.js`, the
   `funnelEstimator` pattern) fed to the prompt — NOT constants in code, NOT the model's
   training memory. Only money safety stays a deterministic guard. Adopted.
