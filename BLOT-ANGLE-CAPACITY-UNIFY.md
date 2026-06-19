# Unify Ad/Angle Capacity — Signal Facts → LLM Decision → Guardrail

**Status:** IMPLEMENTED (2026-06-18). Final design below supersedes the spec sections.
**Owner:** Garwing
**Problem branch context:** `gar/adaptive-strategist`

---

## 0. FINAL DESIGN (as shipped) — plan decides ADS, creative phase decides ANGLES

The drift (brief "1 angle 2 ads" → creative phase "2 angles 2 ads") is eliminated at the
root: **the plan commits only the ad count. The angle count is decided in the creative
phase**, then written back to the plan so brief + cohort always match. One number, no reconcile.

**CRITICAL live-path note (verified by tracing runBlot.js):** the LIVE creative phase is
`buildSimpleCreativePrompt` + `lock_creative_angles` (`simple/generateCreativeSet.js`). The
gated trio (`confirm_counts` / `propose_creative_plan` / `confirm_creative_plan` in
`creativePhase/tools/`) and `renderCreativePhaseBlock` (`contextBlocks/creativePhase.js`) are
**DEAD** — not imported by any live path. An early pass edited those by mistake; the real fix
lives on the `simple/` path. `v5/buildTestStructure.js` is also dead.

**What shipped:**
- Plan gen decides ads only: `proposeCampaignPlan` dropped the `angle_count` arg;
  `proposePlanDocument` sets `creative_capacity.suggested_angles = null` and persists signal
  facts (`clears_learning_phase`, `affordable_clean_cells`, `projected_conversions_per_week`,
  `projected_cpa_cents`). `buildSimplePrompt` tells Blot to size ads only.
- `getAdAndAngleCounts` now returns angle=0 ("TBD") for a fresh plan → brief shows ads only.
- LIVE creative phase decides angles: `summarisePlanForBlock` surfaces the signal facts;
  `buildSimpleCreativePrompt` has a "DECIDE HOW MANY ANGLES" beat (sub-threshold → 1 angle of
  execution variants; clears learning → 2-3; high volume → more, capped). Blot states its call,
  then `lock_creative_angles` distributes the plan's ad count across the chosen angles AND calls
  `syncPlanCounts` to write the angle count back to the plan.
- Brief: `PlanBlock` shows "ads" + "angles chosen when you build creatives" when angle=0;
  `TestingEditor` is ad-count-only (it used to write `ads_per_angle: Infinity` on empty angles).
- `syncPlanCounts` (shared helper) writes both `creative_capacity` and `test_structure` shapes,
  clamps angles ≤ ads, derives ads-per-angle. Tests: `syncPlanCounts.test.js`,
  `lockCreativeAngles.test.js`, `computeTestSize.test.js` (affordable_clean_cells).

---

---

## 1. The bug, restated

A plan brief said **1 angle, 2 ads**. The creative phase produced **2 angles, 2 ads**, and the
brief was never updated to match. The plan is now internally inconsistent and the user saw it.

Root cause is **not** a clamp bug. It is two structural facts:

1. **Two fact engines that disagree.** Ad count comes from
   [`computeAdsPerAdSet`](src/lib/ads/business/computeAdsPerAdSet.js) (dollar-per-ad tiers + a
   signal ceiling). Angle count comes from
   [`computeCreativeCapacity`](src/lib/ads/business/creativeCapacity.js) (a *different*
   dollar-per-creative formula). They are reconciled only by a downstream clamp
   ([`getAdAndAngleCounts`](src/lib/ads/draft/getAdAndAngleCounts.js#L55-L61)), never at the source.

2. **The creative phase ignores the plan's numbers entirely.** The prompt hard-codes an oversupply
   floor — *"propose at least 3 angles, never fewer than 3 even for a 1-angle test"*
   ([creativePhase.js:121](src/lib/ai/agents/blot/contextBlocks/creativePhase.js#L121),
   [:200](src/lib/ai/agents/blot/contextBlocks/creativePhase.js#L200),
   [:423](src/lib/ai/agents/blot/contextBlocks/creativePhase.js#L423)) — and
   [`confirm_creative_plan`](src/lib/ai/agents/blot/creativePhase/tools/confirmCreativePlan.js#L69-L90)
   derives final counts from whatever angles get picked, overwriting `confirmed_counts` with no
   propagation back to the plan. With 2 ad slots and a variety-biased buffet, "2 single-ad angles"
   is the natural outcome.

---

## 2. The good news: the right architecture is already half-built

The plan-generation path **already** implements the facts → LLM → guardrail split we want:

- **Facts:** [`computeTestSize`](src/lib/ads/business/computeTestSize.js) is a pure fact-gatherer.
  It returns conversions-based capacity — `projected_conversions_*`, `max_ads_for_signal`,
  `clears_learning_phase` — and **explicitly does not decide** counts. Thresholds are cited
  (min 25 conversions/ad, 50 events/week/ad set, Meta hard cap 50). This is exactly the
  signal-gated fact layer from our discussion.
- **LLM decision:** the [`recommend_test_size`](src/lib/ai/agents/strategist/tools/mathTools.js#L80-L104)
  tool hands those facts to Blot — *"YOU decide the final ad and angle counts from these, leaning
  conservative"* — and Blot's choice lands in `workingDraft.user_inputs.agreed_ad_count` /
  `agreed_angle_count` ([proposeCampaignPlan.js:228-231](src/lib/ai/agents/blot/simple/proposeCampaignPlan.js#L228-L231)).
- **Guardrail:** [proposePlanDocument.js:401-417](src/lib/ai/agents/strategist/proposePlanDocument.js#L401-L417)
  treats Blot's decision as primary, the deterministic capacity as a *fallback only*, and clamps
  `1 ≤ angles ≤ ads`.

**So the philosophy you want is already the live plan-side design.** The defects are:
(a) a stale second fact engine still wired in as the fallback, and (b) the creative phase being
blind to all of it.

This means the work is **consolidation, not invention.**

---

## 3. Target design (facts → LLM → guardrail → HITL, end to end)

```
                 ┌─────────────────── PLAN PHASE ──────────────────┐
 budget, CPAest, │  FACTS (deterministic, cited)                   │
 window, sets ──▶│  computeTestSize → max_ads_for_signal,          │
                 │  clears_learning_phase, projected_conversions   │
                 │                    │                            │
                 │                    ▼                            │
                 │  LLM (recommend_test_size): decide ad+angle     │
                 │  counts from the facts + product/past-winners   │
                 │                    │                            │
                 │                    ▼                            │
                 │  GUARDRAIL: 1 ≤ angles ≤ ads; flag sub-threshold│
                 │                    │                            │
                 │                    ▼                            │
                 │  test_structure persisted (the brief's promise) │
                 └────────────────────┬────────────────────────────┘
                                      │  same facts + decided counts
                 ┌────────────────────▼──── CREATIVE PHASE ────────┐
                 │  LLM proposes angles, HONORS the decided count   │
                 │  (no hard "≥3 angles" floor — see §4.2)          │
                 │                    │                            │
                 │                    ▼                            │
                 │  If user changes counts → confirm_counts        │
                 │  PROPAGATES back to test_structure (brief stays  │
                 │  consistent — the missing link today)           │
                 └─────────────────────────────────────────────────┘
```

**The rule we settled on:** let the LLM *decide*, never let it *count*. Arithmetic and the cited
thresholds are deterministic; the structural choice is the LLM's; hard validity is a deterministic
clamp; the user has final say.

---

## 4. Concrete changes

### 4.1 Fact layer — make `computeTestSize` the single source, retire the dollar engine

**Goal:** one fact engine feeds both phases. Kill the disagreement at the source.

- **Keep** [`computeTestSize`](src/lib/ads/business/computeTestSize.js) as the SoT. Add one derived
  fact it doesn't yet return, so the LLM can reason about *regime* without us hard-coding it:
  - `affordable_clean_cells` = `floor(projected_conversions_per_week_per_ad_set / learning_events_per_week)`
    capped at `ad_set_count`-aware sensible max. This is the "how many isolated angle reads can this
    budget buy" number from our discussion. Null when CPA unknown.
  - Keep returning facts only — **no decided counts.**
- **Demote** [`computeAdsPerAdSet`](src/lib/ads/business/computeAdsPerAdSet.js) and
  [`computeCreativeCapacity`](src/lib/ads/business/creativeCapacity.js) to a **single deep-fallback**
  used only when there is no CPA projection at all (cold pixel, margin unknown). When CPA exists,
  `computeTestSize` is authoritative. Today both run and the dollar engine can override —
  [proposePlanDocument.js:392-417](src/lib/ai/agents/strategist/proposePlanDocument.js#L392-L417)
  needs to prefer the signal facts.
- **Collapse** [`buildTestStructure`](src/lib/ads/plan/v5/buildTestStructure.js): it currently calls
  *both* legacy engines and reconciles them. Rework it to take the LLM's decided counts (or the
  single fallback) and emit `test_structure` — it stops being a second reconciler.

> Net: the "two calculators that can disagree" comment in
> [getAdAndAngleCounts.js:55-61](src/lib/ads/draft/getAdAndAngleCounts.js#L55-L61) becomes obsolete.
> The clamp stays as a belt-and-suspenders invariant, but nothing upstream should ever violate it.

### 4.2 Creative phase — honor the plan, drop the hard floor

**The 1→2 drift lives here.** Three edits in
[creativePhase.js](src/lib/ai/agents/blot/contextBlocks/creativePhase.js):

1. **Replace the absolute oversupply floor with budget-aware guidance.** Today: *"at least 3, never
   fewer than 3 even for a 1-angle test"* (lines 121, 200, 423). New framing, fed the same signal
   facts the plan saw:
   - When the plan decided **1 angle** because the budget buys < 1 clean cell: tell Blot to propose
     a small buffet of *creative-execution variants of that one angle* (different visuals/hooks,
     same buyer reason) — **not** multiple angles. The brief's "1 angle" is honored.
   - When the budget supports multiple clean cells: oversupply a buffet of distinct angles as today,
     capped at the affordable-cells number, not an arbitrary 3.
   - The buffet is still a *pick-from-variety* UX; what changes is the floor is now the plan's
     decided angle count, not a constant.
2. **`confirm_counts` must propagate.** When the user genuinely wants a different structure, the
   creative-phase
   [`confirm_counts`](src/lib/ai/agents/blot/creativePhase/tools/confirmCounts.js) /
   [`confirm_creative_plan`](src/lib/ai/agents/blot/creativePhase/tools/confirmCreativePlan.js)
   path must **write the new counts back into `test_structure`** (via the existing
   [`buildTestStructureUpdate`](src/lib/ads/plan/planEditTransforms.js#L216-L223) /
   [`applyPlanEdit`](src/lib/ads/business/applyPlanEdit.js) transform), so the brief and the cohort
   never disagree. This is the single missing wire that caused the visible inconsistency.
3. **Keep no-hard-block.** Per [[feedback_no_hard_blocks]], the user can still override. The
   difference is an override now *updates the plan* instead of silently diverging from it.

### 4.3 Guardrail — one clamp, one honest flag

- Keep the `1 ≤ angles ≤ ads` invariant in
  [getAdAndAngleCounts](src/lib/ads/draft/getAdAndAngleCounts.js) (read SoT) and at the decision
  site in proposePlanDocument.
- Add a **sub-threshold flag** to `test_structure` when `clears_learning_phase` is false: the brief
  should say plainly *"this budget tests creative execution, not distinct angles"* rather than
  implying a controlled angle experiment. This is the honesty fix for small budgets — surfaced to
  the user per [[feedback_action_card_principles]].

### 4.4 HITL / brief copy

The plan brief renders from `test_structure`. Once the above lands, it reads consistently in every
regime and states what's actually being tested. No new UI — just truthful numbers + the
sub-threshold note when applicable.

---

## 5. Edit map (where the work lands)

| Concern | File | Change |
|---|---|---|
| Add `affordable_clean_cells` fact | [computeTestSize.js](src/lib/ads/business/computeTestSize.js) | one derived field, still facts-only |
| Prefer signal facts over dollar engine | [proposePlanDocument.js:392-417](src/lib/ai/agents/strategist/proposePlanDocument.js#L392-L417) | dollar capacity → fallback-only |
| Stop double-reconciling | [buildTestStructure.js](src/lib/ads/plan/v5/buildTestStructure.js) | take decided counts; emit structure |
| Demote legacy engines | [computeAdsPerAdSet.js](src/lib/ads/business/computeAdsPerAdSet.js), [creativeCapacity.js](src/lib/ads/business/creativeCapacity.js) | used only when no CPA |
| Drop hard angle floor | [creativePhase.js:121,200,423](src/lib/ai/agents/blot/contextBlocks/creativePhase.js#L121) | budget-aware guidance + feed facts |
| Propagate count changes to plan | [confirmCounts.js](src/lib/ai/agents/blot/creativePhase/tools/confirmCounts.js), [confirmCreativePlan.js](src/lib/ai/agents/blot/creativePhase/tools/confirmCreativePlan.js) | write back via `buildTestStructureUpdate` |
| Sub-threshold honesty flag | [buildTestStructure.js](src/lib/ads/plan/v5/buildTestStructure.js) + brief renderer | new flag, plain-English note |
| Invariant (unchanged) | [getAdAndAngleCounts.js](src/lib/ads/draft/getAdAndAngleCounts.js) | keep clamp as backstop |

---

## 6. Decisions (resolved)

1. **Regime 3 structure — RESOLVED by research (see §9).** Do NOT auto-flip to separate ad sets at a
   hardcoded budget. **Way B (consolidated, variety-in-one-ad-set, read per-ad) is the default at
   every budget, including big spenders.** Separate-ad-set isolation (Way A) is kept as a
   *deliberate, transient, opt-in* testing posture, gated by:
   - **Necessary (deterministic):** the budget can fund each isolated cell to ~50 events/week —
     `affordable_clean_cells ≥ N`. Below this, Way A is impossible, not just unwise.
   - **Sufficient (LLM judgment, NOT a dollar cutoff):** there is an actual reason to force a fair,
     equal-spend read on the angle (strategically distinct angles; a prior consolidated read came
     back ambiguous). Default is B unless this is true.
   - **Always consolidate winners after** — Way A funnels into a Way-B-style scale structure; never
     a permanent isolated structure.
   > The earlier "flip at ~150 sales/week" is demoted: 150/week is the *floor below which isolation
   > is impossible*, NOT the point at which it becomes worth it. No verified spend threshold exists
   > (§9). The plan-side `structure_option: B_multi_adset` gate stays as the affordability backstop,
   > but the trigger to use it is contextual judgment, surfaced to the LLM with the signal facts.

2. **Buffet — RESOLVED (user picked).** Over-propose angles for *choice*, but default the committed
   count to the plan's decided number. The user can expand via `add_ads` if they fall for extras.
   No silent count drift.

3. **Migration:** existing in-flight plans carry v4 `creative_capacity`. The read clamp already
   handles them; let them age out (no backfill).

---

## 7. Test plan

- Unit: `computeTestSize` regimes — sub-cell (1 angle), single-cell (variety), multi-cell (N angles);
  `affordable_clean_cells` math.
- Unit: count-change in creative phase propagates to `test_structure` (brief == cohort).
- Integration: a small-budget plan stays **1 angle** through creative generation; a large-budget plan
  produces N distinct angles, brief matches.
- Regression: the original "1 angle, 2 ads" → must NOT become "2 angles, 2 ads" silently.

---

## 8. Rollout

Per [[feedback_senior_engineer_mode]]: gate the fact-source switch behind an env flag with a
one-line revert (same posture as `ADAPTIVE_STRATEGIST_ENABLED`). Land fact-layer consolidation
first (plan side, low risk), then the creative-phase honoring + propagation, then the sub-threshold
copy.

---

## 9. Research verdict — 2026 Meta structure (adversarially verified)

Deep-research run, 2026-06-17. 22 sources fetched, 25 claims 3-vote verified, 10 killed. Source
caveat: most are agency/vendor blogs; only Meta's Business Help Center (learning-phase mechanic) and
Meta's 2025 Marketing API announcements (campaign-type consolidation) are authoritative.

**Confirmed:**
- ~50 optimization events/week **per ad set** to exit learning — a guideline, not a hard gate.
  ([Meta Help Center](https://www.facebook.com/business/help/112167992830700))
- Fragmenting budget across low-volume ad sets keeps accounts Learning Limited (20-50% higher CPA);
  consolidation is the documented fix → supports **Way B default**.
- ASC phased out in 2025 → unified Advantage+ Sales, which **restored unlimited ad sets**. Meta leans
  consolidation but does NOT force single-ad-set.
  ([Foxwell](https://www.foxwelldigital.com/blog/metas-new-ad-campaign-type-what-it-is-why-it-matters-and-how-to-make-it-perform), [Jon Loomer](https://www.jonloomer.com/meta-advertising-changes-2025/))
- ≤6-ads-per-ad-set cap removed; 25-50 ads showed no advantage; adding an ad no longer reliably
  resets learning → variety-in-one-ad-set needs few ads, iterating is low-risk.
- ABO-per-angle testing NOT deprecated (medium conf) — Segwise/Flighted/Skaleit still use forced-equal
  ad-set-per-angle for clean reads. But a real counter-school exists (Five Nine: 1 ad set, 25
  creatives beat a 5-ad-set structure +17% conv / −16% cost). **Field is genuinely split.**
- Scale = consolidate winners, not isolate (high conf, 5+ sources).
- Practical signal floor heuristic: 2-3 conversions/ad set/day, daily ad-set budget ≈ 2-3× target CPA
  ([Segwise](https://segwise.ai/blog/meta-ads-creative-testing)).

**Refuted (do NOT encode):**
- "Clean isolated reads no longer matter (Breakdown Effect)" — **0-3**. Per-ad reads are not proven
  worthless.
- Any specific spend threshold for isolation — "$5k+/day warrants ABO" AND "under $2k/day just
  consolidate" both **0-3**. **No validated budget flip point exists.**
- "Use Advantage+ CBO from day one" (0-3); "$20 spend identifies a winner" (0-3); "ASC CPA advantage
  disappeared" (0-3); fixed "2-3 ad sets, 3-5 creatives" structure (0-3).

**Implication:** default Way B for everyone; treat Way A as affordability-gated + judgment-triggered
+ transient (§6.1). Do not hardcode a budget flip — the evidence won't support one.
```
