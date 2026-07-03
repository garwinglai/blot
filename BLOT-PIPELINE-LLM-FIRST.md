# Blot pipeline — LLM-first rebuild

**Goal:** the LLM decides like a real media buyer, grounded by deterministic facts and bounded only by hard platform/legal validity. No deterministic code silently overrides the LLM's decision, freezes a strategic knob, or patches an under-decision at push.

## The three layers (the north star)
Every stage — planning AND creative — follows one shape:

1. **Fact sheet (deterministic, cited).** Compute + surface every number the buyer needs (break-even, learning floor, readable-ad range, funnel projection, retention-cohort stats, total→daily×duration allocation, target-CPA at buffers, event feasibility). Inputs only. Never decide. `spend_allocation` is the template.
2. **The media buyer (LLM).** Given the fact sheet + goal + product/brand, decide the ENTIRE campaign explicitly (budget, duration, structure incl. CBO/ABO + ad-set count + splits, ad count, optimization event, audience approach, target-CPA/bidding posture, angles), each with a one-line rationale recorded in the plan.
3. **Faithful translator + validity guard (deterministic).** Assemble Meta objects EXACTLY from the decided plan. Only hard platform/legal validity may constrain (special-ad-categories required by law, pixel required for an event, 50mi radius max) — and it is SURFACED as a note, never silent. Missing a required strategic field → FAIL LOUD, never default.

**default ≠ hardcode:** settled best practices (CBO default, Advantage+ on for prospecting) stay as the LLM's *default*, overridable with a grounded reason. A default is a starting point the buyer can move; a hardcode is a lock. Turn locks into grounded defaults — don't add interrogation.

## The three failure modes this fixes (from the audit)
- **A. Silent override:** ad count (`computeAdsPerAdSet` MIN_ADS=2 + tier table vs `computeTestSize`), optimization-event feasibility clamp (logged, not surfaced), retention ad-set-count gates drop 2→1 silently.
- **B. Frozen knobs:** CBO-only (`LOWEST_COST_WITHOUT_CAP` hardcoded), `PROFIT_BUFFER_PCT=30%` target-CPA buffer, retention split 75/25, ad-count tier table.
- **C. Under-decide → push patches:** bid_strategy / optimization_event / special_ad_categories default at push; defensive audience-exclusion injection; landing-page→homepage fallback; audience_approach unvalidated (lookalike w/ no seed → silent broad).

**Keep (already fair):** break-even = AOV×margin, learning floor = CPA×50÷7, budget number (user/LLM-owned pass-through), geo pass-through, funnel math, Advantage+-on-for-prospecting, duration (now LLM-owned).

## Build sequence (each slice ships green, same pattern as the duration fix)
1. **Ad count → one calculator, LLM-owned.** Unify `computeTestSize` + `computeAdsPerAdSet` into one `readable-ad-range` facts function both chat and plan consult; LLM decides ad_count; plan honors it, clamped only to physical validity WITH a surfaced note (no silent MIN_ADS=2).
2. **Surface every silent clamp + fail-loud at push.** Event downgrade, ad-set-count drop, geo clamp → decision_notes on the brief. Push refuses to launch a plan missing a required strategic field (bid_strategy, optimization_event) instead of defaulting; surface the injected exclusion + landing fallback.
3. **CBO/ABO + target-CPA buffer → LLM decisions with grounded defaults.** Add to the adaptive strategist's decision set; builders read them from the plan, default sensibly, never lock.
4. **Creative image-gen rebuild.** Split direction (LLM art-director brief) from render; ONE cohort-level direction pass that forces diversity (rotate setting/lighting/camera); validate each brief before rendering; NO generic fallback (retry, else empty box + honest status). v2: scene↔product compositing (creative model for scene + nano-banana for product fidelity) + a judge pass. Model fit: nano-banana=fidelity, Seedream=flair.
5. **Provided-image wiring + scenario matrix.** build_campaign threads asset_mapping + vision catalog into seedCreativesFromAngles so boxes bind shared images; LLM owns the per-ad source decision (use-as-is / style-ref / generate); hard product-image gate (no image + none shared → ask first).

## Slice 1 — exact diagnosis (execution-ready)
Root cause of the 1-vs-2 bug is a threshold mismatch + a decider that ignores the LLM:
- Chat facts `computeTestSize` (src/lib/ads/business/computeTestSize.js): readable ceiling = `floor(projectedConversions / 25)` over the FLIGHT (25 conv/ad, cited). Already a proper facts function.
- Plan decider `computeAdsPerAdSet` (src/lib/ads/business/computeAdsPerAdSet.js): different math — `bySignal = floor(monthlyConversions / 50)` (50/ad/MONTH) ∩ arbitrary `byBudgetCeiling` tier table, then hard `MIN_ADS=2`. Returns a decided number in [2,30].
- `buildAdSet` (src/lib/ads/plan/helpers/buildAdSet.js:44) calls `computeAdsPerAdSet` and NEVER receives the LLM's count — so `agreed_ad_count` (set in proposeCampaignPlan) is dropped; the plan always self-decides.

Fix (the change set):
1. `computeTestSize` is the single ceiling source. Make `computeAdsPerAdSet` (or a shared `computeReadableAdCeiling`) use the SAME 25/ad-over-flight math (needs durationDays threaded in). Delete `byBudgetCeiling`.
2. Thread the LLM's decided `ad_count` + `durationDays` through buildSalesPlan/buildLeadsPlan/buildAppPlan → `buildAdSet` → the calculator. Honor the LLM's count, clamped to [1, readableCeiling]. No silent MIN_ADS=2.
3. Reframe `campaignPlanInputSchema.ad_count` (proposeCampaignPlan.js) from "OMIT by default" → LLM-owned decision grounded by recommend_test_size (same treatment as duration). build_campaign inherits it.
4. Surface any clamp via the existing `ads_per_ad_set` audit entry (buildSalesPlan.js:290) → decision_note on the brief.
5. Tests: computeAdsPerAdSet, buildSalesPlan.golden (regenerate + eyeball), buildLeadsPlan, campaignPlanInputSchema.
NOTE: touches golden snapshots + 4 builders — do it unhurried with full verification, not at the tail of a long session.

## Status
- Architecture LOCKED (this doc).
- Slice 1 (ad count → one calculator, LLM-owned): DONE + shipped to master. `readableAdCeiling` unifies chat+plan; `computeAdsPerAdSet` honors the strategist's count (no forced MIN_ADS=2); threaded ad_count (now required) through the builder; clamp surfaced as a decision-note. Golden snapshots unchanged (default path preserved). NOTE for later cleanup: legacy tier-table default still lives in computeAdsPerAdSet for the no-count path (vestigial once the LLM always decides); retention ad set keeps the default (chosen count sizes prospecting only).
- Slice 1 follow-up (dogfood fix): the 1-vs-2 bug had a SECOND clamp. `proposePlanDocument`'s final ad-count override (runs after both plan paths converge) reimplemented the clamp with `Math.max(2, …)` and clobbered a legitimately-decided single ad back to 2 — so the brief + creatives showed 2 while Blot said 1. Fixed: extracted `clampDecidedAdCount` (floor 1, readable ceiling) as the ONE clamp, used by both `computeAdsPerAdSet` and the override, tested. Also tightened the angle beat in both prompt variants (planningLean + buildSimplePrompt) — angles are now an explicit stop-and-align beat ("propose + STOP, do NOT decide the angles yourself and build in the same turn"), fixing Blot jumping to build_campaign without the angle discussion.
- Slice 2 (surface every silent clamp + fail-loud at push): IN PROGRESS.
  - Increment 1 (SHIPPED): landing-page → homepage fallback now surfaces as a `warn` decision_note on the brief BEFORE approval (was a silent post-approval fallback that tanks conversion). New `deriveClampNotes` derives notes from the FINAL plan_data + intent — path-uniform, no per-builder threading; extensible for the next two clamps. Wired into proposePlanDocument after ad-count reconciliation. Tested.
  - Increment 2 (next): retention 2→1 drop → decision_note (reuse buildSalesPlan's `adSetCountExplanation` reason via re-derivation with the exported `resolveAdSetCount`/`isRetentionFeasible`; no false-positive reason).
  - Increment 3 (next): geo radius clamp → note. BLOCKED on preserving the RAW requested radius: it's clamped at intake (proposeCampaignPlan.js:52 + planEditTransforms.js:73) and the original value isn't stored, so it can't be detected post-hoc. Preserve `requested_radius` at the clamp sites first, then emit the note.
  - Fail-loud half: DEFERRED into Slice 3. bid_strategy + optimization_event still have safe conventional defaults (not yet LLM-owned), so hard-throwing at push now would break legacy re-pushes for no real gain. Once Slice 3 makes them LLM decisions, absence = a real bug worth failing loud on. Opt-event downgrade is ALREADY surfaced (buildDecisionNotes #4). SAC is already plan-stamped + read at push.
- Slice 3 (CBO/ABO + target-CPA buffer → LLM decisions): IN PROGRESS.
  - Increment 1 (SHIPPED): CBO vs ABO is now the strategist's call. Added `budget_control: z.enum(["cbo","abo"]).default("cbo")` to the choice schema — a QUALITATIVE field, so the numeric-free invariant (A3) holds (no invented numbers, no numeric slot). structureToProposedPlan reads it → delivery_type (MANUAL_CBO/ABO_ADVANTAGE_AUDIENCE) + budget_level. Push already fully supports both (branches on budget_level, places budget + bid strategy at the right level) — verified before exposing. Default CBO preserves the golden path; ABO's value is protecting a 2-ad-set split (e.g. retention) from Meta starving it. Prompt guidance + tests added.
  - Increment 2 (SHIPPED): target-CPA aggressiveness. Solved the numeric-invariant tension by making it a QUALITATIVE posture — `cpa_target_posture: enum(scale_volume|balanced|protect_margin).default(balanced)` on choiceSchema — mapped in deterministic code (`cpaPosture.js`, postureToBufferPct) to the contribution buffer (0.20/0.30/0.40). No invented constants: the values sit INSIDE the range computeTargetCpa already documents (agencies reserve 20-30%, up to ~0.5), the posture just picks where. runAdaptiveStrategist overrides enrichedInput.contribution_buffer_pct from the posture → buildSalesPlan recomputes target_cpa. balanced=0.30 → golden path byte-identical (verified: scale=$19.80, balanced=$17.32, protect=$14.85 on the fixture). Prompt guidance + tests (unit + end-to-end thread). OPTIONAL future: surface the posture as a decision_note when non-balanced (currently visible via target CPA on the brief + Blot's bet).
  - Retention 75/25 split + bid_strategy: KEPT as grounded defaults (settled best practice; audit itself said the split is OK frozen). Not exposed — remove-before-adding.
- Slice 4 (creative image-gen rebuild — the big lever): pending, next.
- Slice 5: pending.
