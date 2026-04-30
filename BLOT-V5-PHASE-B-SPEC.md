# Blot v5 — Phase B Spec: Skeleton v5 Plan Generation (Wireframe Data)

**Phase:** B — Skeleton v5 plan generation
**Estimated days:** 4-6 (per master doc Section 22)
**Status:** spec drafted, awaiting founder approval before build session
**Derived from:** `BLOT-V5-ARCHITECTURE.md` (locked source of truth)
**Precedence:** if this spec contradicts the master doc, the master wins. Stop and reconcile.
**Depends on:** Phase A complete (all v5 schema substrate landed — verified per Change Log entry 2026-04-29).

---

## 0. Phase intent

Phase B teaches the **plan generation pipeline** to write v5-shaped plans. After Phase B, every newly-approved SALES + ecom_dtc plan persists with:

- v5 contract fields populated in `plan_data` JSONB (`hypothesis`, `expected_funnel_bands`, `source_inputs_snapshot`, `test_structure`, `audience.ad_sets[]`, `branch_points`, `restraint`, `ownership`).
- The 5 v5 top-level columns on `campaign_plans` populated (`playbook_versions`, `funnel_taxonomy_id`, `source_industry`, `source_sub_niche`, `source_business_model`).
- LLM tool args narrowed to the 2 cosmetic call sites locked in master Section 16 (`hypothesis.bet`, `restraint[].reason`). Everything else is deterministic.
- v4 fields kept additively. v4 plans untouched. v4 read paths unbroken.

**"Skeleton" = wireframe data, not full waterfall.** Phase B uses what the *current* L3-L7 benchmark resolver already produces. **The L1/L2 layers, multi-metric Bayesian generalization, and full attribution structure land in Phase E.** Phase B writes the *shape* and stubs the source attribution with what's available today.

The build session for Phase B writes JS only. It does **not** touch SQL migrations, the analyzer, UI components, or Meta API integration. Those are Phases A (done), C, D, E, F.

**The deliverable is a plan-shape change visible in the database, not a UI change.** Phase C wires the UI.

---

## 1. Locked decisions from the master doc that affect this phase

These are verbatim references. Build session must read each in the master doc before writing code.

### From Section 1 — v1 scope (verbatim)

> **v1 scope:**
> - Objective: SALES (only)
> - Business model: ecom_dtc (only)
> - Funnel taxonomy: ecom_dtc_v1 (impression → hook → click → LPV → ATC → purchase for video; impression → click → LPV → ATC → purchase for static)
> - Multi-angle structure default Option A; Option B unlock at 3× learning floor budget
> - LEADS, APP, TRAFFIC, AWARENESS, ENGAGEMENT objectives stay `coming_soon`
> - Other business models (creator, saas, service, nonprofit) deferred to v2

Phase B writes v5 fields for **SALES + ecom_dtc only**. LEADS/APP plan builders stay on v4 shape. `routeObjective.js` keeps dispatching them unchanged.

### From Section 2 — case-vs-law split (verbatim)

> What's frozen on the plan:
> - Hypothesis (target CPA band, expected funnel bands, profitability verdict)
> - Test structure (ad set count, ad count, angles, hooks, significance thresholds)
> - Audience structure
> - Branch points (named playbook references)
> - Ownership declarations
> - Restraint declarations
> - Source inputs snapshot
> - Pinned playbook versions

> **Playbook version pinning:** every plan stores `playbook_versions` snapshot at approval. Analyzer loads playbooks at the pinned version, never the latest. Strategy A: keep all playbook versions indefinitely (no sunsetting in v1).

Phase B implements the case side (frozen plan fields). Law-side (analyzer reading these) is Phase F.

### From Section 3 — v5 plan_data shape (verbatim)

The full JSONB shape in master Section 3 is the contract. Phase B writes every top-level key under `plan_data`:
- `plan_version: "5.0"`, `version: 1`, `objective`, `business_model`, `funnel_taxonomy_id`, `constraint_regime`
- `playbook_versions`
- `source_inputs_snapshot`
- `hypothesis` (bet, target_cpa_band, expected_funnel_bands, profitability_verdict, expected_unit_economics)
- `test_structure`
- `audience.ad_sets[]`
- `branch_points`
- `ownership`
- `restraint`
- v4 backward-compat fields (`campaign`, `ad_sets_v4`, `economics`, `cohort`, `product`, `audit`)

> **Notes:**
> - `predictions` field deprecated. Single source of truth in `hypothesis.profitability_verdict`.
> - `expected_funnel_bands` source field is structured object (layer, layer_name, attribution_text, evidence_link).
> - Per-ad-set `expected_funnel_bands` exist when ad_set_count > 1 (prospecting + retention have different bands).

### From Section 4 — source_inputs_snapshot fields (verbatim)

> **`source_inputs_snapshot` is frozen at plan approval.** Captures: industry, sub_niche, business_model, aov_cents, margin_percent, pixel_id, geo, snapshot timestamp.

Drift detection logic (analyzer-side) is **NOT in Phase B**. The snapshot just needs to be written at plan creation.

### From Section 5 — funnel taxonomy (verbatim)

> **Video creatives — 6 stages:**
> Impression → Hook (3-sec view) → Click (outbound) → LPV → ATC → Purchase
>
> **Static creatives — 5 stages:**
> Impression → Click (outbound) → LPV → ATC → Purchase

> **Three states per stage:** `pass` / `fail` / `insufficient_signal` (when prereqs fail).

Phase B writes `expected_funnel_bands` as a per-stage array. Hook stage included for video taxonomy. Each stage carries the `requires` declaration from Section 5's prereq table. Static-vs-video creative dispatch lands at analyzer time (Phase F); plan stores both shapes-aware bands by stage, and consumers filter by creative_type.

### From Section 6 — confidence labels (verbatim)

> **Confidence labels propagated to plan:**
> - L1/L2 → "Based on your 3 past campaigns for this product" (HIGH)
> - L3 → "Based on 47 similar Blot campaigns" (HIGH)
> - L4 → "Based on 12 similar Blot campaigns (relaxed match)" (MODERATE)
> - L5 → "Based on industry-objective data (Triple Whale 2025)" (MODERATE)
> - L7 → "Cross-industry baseline — limited confidence" (LOW)

Phase B uses **only L3-L7 sources** because L1/L2 don't land until Phase E. Confidence labels for those layers ship at correct levels (HIGH/MODERATE/LOW per master). Plans created in Phase B may carry MODERATE/LOW confidence for most bands; that's correct and expected. Phase E re-runs the resolver with L1/L2 enabled; user-initiated `regenerate_plan` upgrades to higher confidence.

### From Section 8 — test structure (verbatim)

> **Option A — multi-ad single ad set (v1 default).** One ASC, one ad set, N ads each tagged with `angle_id`. Meta allocates spend across ads.

> **Multi-ad-set unlock behavior:** automatic Option A default. Option B surfaced in `restraint[]` as "we're not doing parallel ad-set angle testing because [reason]; revisit at $X/day or override here." User overrides via explicit choice.

> **Angle assembly flow:**
> 1. Plan declares `angles_planned: N` count at initial approval (no specific angles yet)
> 2. Creative generation phase picks specific angles based on full creative-batch context
> 3. **Before campaign push**, backfill: read committed angles + hooks from `creative_experiments`, write into `plan_data.test_structure.angles_under_test` and `hooks_under_test`, increment plan version
> 4. User reviews plan with actual creatives + angles, approves push
> 5. Analyzer reads finalized angles for per-angle attribution

> Plan lifecycle: `draft → approved → images_pending → ready (creative-committed) → pushed`.

Phase B writes the **angles_planned: N count only** at initial plan generation. The `angles_under_test` and `hooks_under_test` arrays are empty at draft. **The pre-push angle backfill (step 3) is part of Phase B** — the build session must wire the existing creative-commit → push flow to read committed angles from `creative_experiments` and write them into `plan_data.test_structure.angles_under_test` + bump the plan `version` counter before the Meta push fires. (Without this, the analyzer can't do per-angle attribution in Phase F.)

### From Section 9 — audience (verbatim)

> **`audience.ad_sets[]` array on plan. Frozen at approval, locked at push.**

> **Cohort gates for retention ad set (existing `computeAdSetCount.js` logic):** cohort exists, ≥1000 customers, ≥25% repeat rate, ≥40% match rate when known, both ad sets independently clear 50-events/week threshold.

Phase B uses `computeAdSetCount.js` and `buildAudienceConfig` unchanged for the gate logic, then re-shapes the output into v5's `audience.ad_sets[]` form (with `role`, `budget_split_pct`, `targeting`, `optimization_event`, per-ad-set `expected_funnel_bands` when count > 1).

### From Section 10 — 11 branch points (verbatim)

> **11 branches (locked in v1):**
>
> 1. `input_drift` — source_inputs_snapshot diverged from current
> 2. `observability_failure` — pixel broken, EMQ collapsed, CAPI degraded
> 3. `delivery_failure` — no impressions, no spend, high CPM, ad rejected
> 4. `hook_failure` — impression → hook stage drop-off
> 5. `click_failure` — hook → click stage drop-off
> 6. `lp_failure` — click → LPV stage drop-off
> 7. `atc_failure` — LPV → ATC stage drop-off
> 8. `checkout_friction` — ATC → purchase stage drop-off
> 9. `scale_signal` — campaign profitable for N days, scale lever available
> 10. `kill_signal` — campaign unprofitable AND Meta has stopped investing
> 11. `conflict` — multiple branches firing with competing recommendations

Phase B writes these as **declared references** in `plan_data.branch_points[]` — `branch_id`, `trigger_rule` (text reference to playbook), `playbook_ref` (string, e.g. `"diagnosticTree.hook_failure@v1"`), `alternatives: []`, `deterministic_diagnostics: []`, `user_action: ""`. **No actual trigger evaluation logic.** That's Phase F.

### From Section 12 — wired tables (verbatim, binding)

> **Wired to existing tables (no parallel architecture):**
> - `diagnosis_results` table = findings surface
> - `lifecycle_actions` table = recommendation queue + user action audit
> - `decision_log` table = closed-loop measurement
> - `campaign_plans.audit_log` JSONB = plan structural history only

Phase B does **not** write to `diagnosis_results` or `lifecycle_actions`. Plan generation only touches `campaign_plans`. (Findings come from analyzer in Phase F.)

### From Section 15 — ownership defaults (verbatim)

> ```jsonc
>   "ownership": {
>     "blot_recommends_proactively": ["budget_scale_within_20pct", "add_creative_to_existing_adset", "pause_underperforming_ad", "regenerate_plan_on_input_drift"],
>     "user_initiates_only": ["change_offer", "edit_audience", "change_landing_page", "raise_price", "raise_margin", "budget_change_over_20pct"]
>   }
> ```

These are the canonical defaults. Phase B writes them verbatim into every new v5 plan.

### From Section 16 — LLM call sites (verbatim, binding)

> **8 LLM call sites in v1:**
> | # | Call site | Tier | Purpose |
> |---|---|---|---|
> | 1 | `hypothesis.bet` | Cosmetic | One-line plan summary |
> | 2 | `restraint[].reason` | Cosmetic | Plain-language not-doing explanation |

> **Hard never-allowed list:**
> 1. Output numerical thresholds, bands, or budgets
> 2. Override or suggest changing deterministic plan fields
> ...

Phase B implements **call sites #1 and #2 only** (the cosmetic tier). The 6 diagnostic call sites are Phase F. The narrowed `proposePlanDocument` LLM tool accepts only `bet` and the optional `restraint_reasons[]` cosmetic strings; everything else is computed deterministically before/after the tool call.

### From Section 19 — top-level columns (verbatim)

> **`campaign_plans`:**
> - ADD `playbook_versions` JSONB
> - ADD `funnel_taxonomy_id` text
> - ADD `source_industry` text
> - ADD `source_sub_niche` text
> - ADD `source_business_model` text

These columns exist as of Phase A. Phase B's writers must populate them on plan insert/update for SALES + ecom_dtc plans.

### From Section 25 — wire map (verbatim, binding)

> **Critical rule: extend these files, do not create parallel ones.**

The exhaustive file list lives in master Section 25 under "Plan generation pipeline." Phase B touches the rows tagged EXTEND there, only. New files in the new `src/lib/ads/plan/v5/` subdirectory (per Section 3 below) compose those existing functions; they do not replace them.

### From Section 26 — anti-patterns (verbatim, binding)

> - **Don't create a new analyzer service.** Extend `evaluateCheckpoints.js`. The unified analyzer = `evaluateCheckpoints.js` + diagnostic tree.
> - **Don't create new tables when columns suffice.**
> - **Don't create new SWR hooks for plan data.** Extend `usePlanDashboardData.js`. New hooks fragment the read pattern.
> - **Don't create parallel "v5 plan generator" alongside `prefillPlanFields.js`.** Extend `prefillPlanFields.js`. v4 fields stay; v5 fields are additive.
> - **Don't create new playbook files for kill/scale rules.** Extend existing `scalingDecisionPlaybook.js`, `creativeFatiguePlaybook.js`. The diagnostic tree branches reference existing playbook constants.
> - **Don't expand LLM tool args beyond Section 16's call sites.**
> - **Don't ship threshold values without source comments.**

The "extend `prefillPlanFields.js`" rule is the most important here. Build session must add v5 fields **inside** the existing function, not in a parallel module. New helper functions live in `src/lib/ads/plan/v5/` but are **called from** `prefillPlanFields.js` and `buildSalesPlan.js`.

---

## 2. Files to extend

All paths absolute from repo root. Each row lists the extension purpose. No file outside this list is modified by Phase B without confirmation.

### Plan generation pipeline (master Section 25)

| Path | Extension purpose |
|---|---|
| `src/lib/ads/business/prefillPlanFields.js` | Compute v5 contract fields (`hypothesis.target_cpa_band`, `expected_funnel_bands`, `source_inputs_snapshot`, `test_structure`, `audience.ad_sets[]`, `branch_points`, `restraint`, `ownership`, `playbook_versions`). Pass them to the LLM tool as **prefilled** (the tool merges, doesn't ask LLM for them). |
| `src/lib/ai/tools/proposePlanDocument.js` | **Narrow** the tool's `inputSchema` so the LLM provides only `hypothesis_bet` (cosmetic one-liner) and optional `restraint_reasons[]`. Move every other arg into the prefilled deterministic merge. Persist the v5 fields plus the 5 new top-level columns on insert. |
| `src/lib/ads/plan/planDataSchema.js` | Add `PLAN_VERSION_V5 = "5.0"` and JSDoc typedefs for `Hypothesis`, `ExpectedFunnelBand`, `SourceInputsSnapshot`, `TestStructure`, `AudienceAdSet`, `BranchPoint`, `Ownership`, `Restraint`, `PlaybookVersions`. Mark v4 fields legacy. Additive only. |
| `src/lib/ads/plan/buildSalesPlan.js` | Branch by `plan_version`. When v5: call new v5 builder helpers (Section 3). When v4 (legacy regen path): unchanged. |
| `src/lib/ads/plan/routeObjective.js` | Unchanged. (LEADS/APP routes stay v4.) |
| `src/lib/ads/plan/applyConstraintRegime.js` | Unchanged. SAC stripping logic still runs over the v5 audience shape. |
| `src/lib/ads/business/computeTargetCpa.js` | Unchanged. Output feeds `hypothesis.target_cpa_band.point_estimate_cents`. |
| `src/lib/ads/business/computeAdSetCount.js` | Unchanged. Output drives `audience.ad_sets[].length`. |
| `src/lib/ads/business/computeAdsPerAdSet.js` | Unchanged. Output drives `test_structure.ad_count`. |
| `src/lib/ads/business/creativeCapacity.js` | Unchanged. Output drives `test_structure.angles_planned`. |
| `src/lib/ads/business/applyProductLearnings.js` | Unchanged in Phase B. (Per-product learning into angle picks is post-creative-commit, which lives in the existing creative pipeline.) |
| `src/lib/ads/business/profitabilityCheck.js` | Unchanged in Phase B. Output feeds `hypothesis.profitability_verdict`. (Master Section 25 says "EXTEND for live recompute against actuals" — that's a Phase F concern, not Phase B.) |
| `src/lib/ads/business/audienceStrategy.js` | Unchanged. Output (existing buildAudienceConfig) feeds the v5 ad-set shape via a new adapter (Section 3). |
| `src/lib/ads/business/rollupMetricsFromCampaigns.js` | Unchanged. (L1 layer plumbing is Phase E.) |

### Benchmark waterfall (skeleton-only — full waterfall is Phase E)

| Path | Extension purpose |
|---|---|
| `src/lib/ads/business/resolveBenchmarks.js` | Unchanged in Phase B. Phase B writes `expected_funnel_bands` using the **existing** L3-L7 output, with structured `source` objects (layer, layer_name, attribution_text, evidence_link). Phase E adds L1/L2. |

### Pre-push angle backfill (master Section 8 step 3)

| Path | Extension purpose |
|---|---|
| `src/services/meta/campaigns/write.js` (or whichever module orchestrates the push — build session greps for `creative_experiments` reads in the push flow before deciding) | Before Meta push, read `creative_experiments` rows for this plan, populate `plan_data.test_structure.angles_under_test[]` and `hooks_under_test[]`, increment `plan_data.version`. Append an `audit_log` entry of type `angle_backfill_pre_push`. |

If the push orchestrator is not in `write.js`, build session lists actual files to founder before editing.

### Tests

| Path | Extension purpose |
|---|---|
| `src/lib/ads/business/__tests__/prefillPlanFields.test.js` | Add v5 cases: snapshot capture, branch_points length === 11, ownership defaults, expected_funnel_bands count (5 for static, 6 for video), source attribution structure. |
| `src/lib/ads/plan/__tests__/buildSalesPlan.test.js` | Add v5 case: plan_version === "5.0", all v5 fields present and shaped correctly. v4 case still passes. |

---

## 3. Files to create

All under `src/lib/ads/plan/v5/`. New subdirectory keeps the v5 builders co-located, but every file is **called from** the existing `prefillPlanFields.js` / `buildSalesPlan.js` — they are not a parallel pipeline.

| Path | Purpose | Approx LOC budget (per CLAUDE.md 50-80 limit) |
|---|---|---|
| `src/lib/ads/plan/v5/buildSourceInputsSnapshot.js` | Pure function: from intake answers + brandKit + resolved pixel + geo, produce `source_inputs_snapshot` object. No DB writes. | ~50 |
| `src/lib/ads/plan/v5/buildHypothesis.js` | Compose `target_cpa_band`, `expected_funnel_bands`, `profitability_verdict`, `expected_unit_economics`. Calls existing `computeTargetCpa`, `profitabilityCheck`, current `resolveBenchmarks` output (L3-L7 only). LLM bet is merged in by `proposePlanDocument.js` after the call. | ~80 |
| `src/lib/ads/plan/v5/buildExpectedFunnelBands.js` | From resolved benchmarks + funnel taxonomy id, return per-stage band array (5 or 6 stages depending on creative mix declaration on the plan; v1 ships **both shapes**, consumer filters). Each stage: `{stage, low_pct, high_pct, source: {layer, layer_name, attribution_text, evidence_link}, confidence, data_volume, requires}`. | ~80 |
| `src/lib/ads/plan/v5/buildTestStructure.js` | From budget + target CPA + cohort gate + creativeCapacity output: `structure_option` (always "A_multi_ad_single_adset" in v1; "B_..." surfaced in `restraint` only), `ad_set_count`, `ad_count`, `angles_planned`, `significance_thresholds`, `minimum_data_window`. Empty `angles_under_test`/`hooks_under_test`. | ~70 |
| `src/lib/ads/plan/v5/buildAudienceAdSets.js` | Adapter: take existing audience config + ad-set count + buildAdSet helper output → produce v5 `audience.ad_sets[]` shape (role, budget_split_pct, targeting, optimization_event, per-ad-set expected_funnel_bands when count > 1). | ~80 |
| `src/lib/ads/plan/v5/buildBranchPoints.js` | Static array of 11 declared branches (master Section 10). Each: `{branch_id, trigger_rule, playbook_ref, alternatives, deterministic_diagnostics, user_action}`. Phase B values are stub strings; Phase F populates real trigger rules. | ~50 |
| `src/lib/ads/plan/v5/buildRestraintAndOwnership.js` | Compose `restraint[]` (Option B not unlocked when daily budget < 3× learning floor; LAL experimentation deferred per Section 23) and `ownership` (canonical defaults from master Section 15 verbatim). | ~50 |
| `src/lib/ads/plan/v5/buildPlaybookVersions.js` | Read pinned versions from a single constants module (`PINNED_PLAYBOOK_VERSIONS`) and emit the snapshot. | ~30 |
| `src/lib/ads/plan/v5/playbookVersions.constants.js` | Single source of truth: `{funnelTaxonomy: "v1", diagnosticTree: "v1", killScale: "v1", fatigue: "v1", profitability: "v3", benchmarks_data: "<ISO date>"}`. Values come from existing playbook files where available; benchmark-data date is the latest update of `industryObjectiveBenchmarks.js` / `industryBenchmarks.js`. Source comments per master anti-pattern. | ~30 |
| `src/lib/ads/plan/v5/funnelTaxonomy.constants.js` | Static taxonomy definition: `ECOM_DTC_V1 = { id: "ecom_dtc_v1", video_stages: [...], static_stages: [...], stage_requires: { ... } }`. Used by `buildExpectedFunnelBands`. | ~40 |
| `src/lib/ads/plan/v5/__tests__/buildSourceInputsSnapshot.test.js` | Unit tests. | — |
| `src/lib/ads/plan/v5/__tests__/buildHypothesis.test.js` | Unit tests: target CPA from existing computer; profitability from existing checker; bands have structured source. | — |
| `src/lib/ads/plan/v5/__tests__/buildExpectedFunnelBands.test.js` | Unit tests: 5 stages for static, 6 for video; `requires` matches Section 5; confidence labels match layer. | — |
| `src/lib/ads/plan/v5/__tests__/buildTestStructure.test.js` | Unit tests: Option A default; Option B surfaced in restraint when budget < 3× floor. | — |
| `src/lib/ads/plan/v5/__tests__/buildAudienceAdSets.test.js` | Unit tests: cohort gate honored; per-ad-set bands when count > 1; SAC regime applied. | — |
| `src/lib/ads/plan/v5/__tests__/buildBranchPoints.test.js` | Unit test: array length === 11; all branch_ids match master Section 10. | — |
| `src/lib/ads/plan/v5/__tests__/buildRestraintAndOwnership.test.js` | Unit tests: ownership defaults verbatim; Option B restraint surfaces at right budget threshold. | — |

---

## 4. Files to deprecate

**No file deletions in Phase B.** Per Section 26 schema anti-patterns and master Section 23 ("v4 plans become read-only legacy; user must regenerate to opt into v5"), v4 fields and v4 readers stay.

Soft-deprecation markers (commented `@deprecated` JSDoc, no behavior change):

| Path | Marker |
|---|---|
| `src/lib/ads/plan/planDataSchema.js` | Add `@deprecated since 5.0 — kept for v4 plan reads only; v5 uses hypothesis.profitability_verdict` to the existing `predictions` typedef (per master Section 3). |
| `src/lib/ads/plan/planDataSchema.js` | Add `@legacy v4 — superseded by hypothesis/test_structure/audience/branch_points` to the existing v4 top-level typedefs (`Campaign`, `AdSet`, `Economics`, `CohortSnapshot`, `ProductFocus`, `PlanAudit`). They stay readable; new plans still write them for v4 backward compat per Section 3. |

The `branding.learning_signals` and `branding.calibrated_metrics` deprecation noted in master Section 19 is **not Phase B's concern.** Phase B doesn't touch the L2 read path (Phase E) or the brand learnings table.

---

## 5. Schema migrations needed

**None.** Phase A landed every column and table Phase B needs:
- `campaign_plans.playbook_versions` (JSONB)
- `campaign_plans.funnel_taxonomy_id` (TEXT)
- `campaign_plans.source_industry` (TEXT)
- `campaign_plans.source_sub_niche` (TEXT)
- `campaign_plans.source_business_model` (TEXT)

Phase B's job is to **populate** these columns on plan insert/update for v5 plans.

If during build the session feels a new column is needed, **stop and confirm**. Per master Section 26: "If a build session feels the need for a third new table, stop and confirm with user." Same rule applies to columns inside Phase B.

---

## 6. Test surface

### New unit tests (under `src/lib/ads/plan/v5/__tests__/`)

Listed in Section 3 above. Each new builder gets a dedicated test file. Coverage targets:

- **buildSourceInputsSnapshot:** snapshot includes industry, sub_niche, business_model, aov_cents, margin_percent, pixel_id, geo, snapshot_at; missing inputs produce `null` (not `undefined`), preserving JSON shape.
- **buildHypothesis:** target CPA point estimate equals `computeTargetCpa()` output; profitability state propagated from `profitabilityCheck()`; expected unit economics includes `aov_cents`, `margin_percent`, `gross_per_sale_cents`, `target_cpa_cents`, `expected_profit_per_sale_cents`; LTV fields default to `null` when no cohort data.
- **buildExpectedFunnelBands:** 6 stages for ecom_dtc_v1 (video shape); 5 stages when caller declares `static_only`; each stage has structured `source: {layer, layer_name, attribution_text, evidence_link}`; `requires` matches master Section 5 verbatim; confidence label matches layer (L3 → HIGH, L4 → MODERATE, L5 → MODERATE, L6/L7 → LOW).
- **buildTestStructure:** Option A is always default; ad_count derived from `computeAdsPerAdSet`; `angles_planned` derived from `creativeCapacity.angle_count`; `angles_under_test` and `hooks_under_test` empty at draft; `significance_thresholds` matches master Section 3 verbatim (p_value_max 0.05, min_outperformance_pct 15, etc.).
- **buildAudienceAdSets:** ad_sets length matches `computeAdSetCount` output; prospecting ad set has Advantage+ Audience ON, 1% LAL signal, past-customers exclusion, age 18-65; retention ad set (when present) has direct cohort target, no exclusions, Advantage+ Audience OFF; per-ad-set `expected_funnel_bands` differ between roles when count > 1; SAC constraint regime applied via existing `applyConstraintRegime`.
- **buildBranchPoints:** array length === 11; branch_ids match master Section 10 exactly (`input_drift`, `observability_failure`, `delivery_failure`, `hook_failure`, `click_failure`, `lp_failure`, `atc_failure`, `checkout_friction`, `scale_signal`, `kill_signal`, `conflict`); each carries a `playbook_ref` string.
- **buildRestraintAndOwnership:** ownership defaults verbatim from master Section 15; Option B restraint surfaces when `daily_budget_cents < 3 * learning_floor_cents`; "LAL experimentation deferred to v1.1" restraint always present per master Section 9.
- **buildPlaybookVersions:** all 6 keys present (`funnelTaxonomy`, `diagnosticTree`, `killScale`, `fatigue`, `profitability`, `benchmarks_data`); values come from `playbookVersions.constants.js`.

### Extended existing tests

- `src/lib/ads/business/__tests__/prefillPlanFields.test.js` — add a "v5 shape" test that runs the full prefill against a representative ecom_dtc intake and asserts every v5 top-level key is present + correctly shaped.
- `src/lib/ads/plan/__tests__/buildSalesPlan.test.js` — add a v5 case asserting `plan_version === "5.0"`, `plan_data.hypothesis` is an object, `plan_data.audience.ad_sets` is an array, etc. The existing v4 test cases must still pass unchanged (regression guard).

### Integration smoke

- Existing `src/lib/ads/plan/__tests__/prefillPlanFieldsIntegration.test.js` — extend with a v5 path that flows from intake answers all the way to a campaign_plans-shaped output. Assert top-level columns (`playbook_versions`, `funnel_taxonomy_id`, `source_industry`, etc.) are present in the result.

### Pre-existing failing tests (DO NOT touch)

Per Phase A Change Log: `resolveBenchmarks.test.js` has 3 pre-existing failures (`industry_external` vs `industry_objective` source label) that are **not** Phase B regressions. Build session must verify these remain at the same count and not introduce new failures elsewhere — but must not "fix" them in Phase B (Phase E owns that file's behavior).

### Run discipline

`npm test` after every commit. Single-file run with `npx vitest run src/lib/ads/plan/v5/__tests__/<file>` while iterating. `npm run lint` clean.

---

## 7. Explicit non-goals

The following are **out of scope for Phase B**. Build session must not do these even if tempting.

1. **L1 / L2 benchmark waterfall layers.** Phase E. `expected_funnel_bands` in Phase B uses only L3-L7 from existing `resolveBenchmarks.js`.
2. **Multi-metric Bayesian generalization in `pastCampaignBlending.js`.** Phase E.
3. **Drift detection logic.** `source_inputs_snapshot` is just *captured* in Phase B. Comparing it to current state and emitting `input_drift` findings is Phase F.
4. **Plan regeneration flow / `PlanRegenerationReview` UI.** Phase B doesn't bump `version` on user-initiated regen except for the pre-push angle backfill. The full regen audit lifecycle is Phase F.
5. **Analyzer changes.** No edits to `evaluateCheckpoints.js`, `processUser.js`, `recordOutcome.js`, `lifecycleUpsert.js`, `fetchCampaignHealthData.js`, `transformMetrics.js`. Those are Phase F.
6. **Diagnostic services.** `pixelHealth`, `pageSpeed`, `urlAvailability`, LP/PDP vision LLM. Phase F.
7. **The 6 diagnostic LLM call sites.** Phase B implements only call sites #1 (`hypothesis.bet`) and #2 (`restraint[].reason`). Sites #3-#8 are Phase F.
8. **UI rendering of v5 fields.** No edits to `PlanBriefView/`, `PlanTab/`, `FunnelChart.jsx`, `MonitoringSection.jsx`, `Timeline.jsx`, `AdvancedDetails.jsx`, `RecommendationsTable.jsx`. That's Phase C.
9. **Meta API field extensions.** No edits to `src/services/meta/campaigns/read.js` or `transform.js` for video metrics / outbound clicks. That's Phase D.
10. **Dynamic plan_checkpoints recompute.** Phase F.
11. **Conflict findings.** Phase F.
12. **Folklore validation log writes.** The table exists (Phase A). Population is Phase F (analyzer-driven).
13. **Pixel health snapshot writes.** The table exists (Phase A). Population is Phase D (weekly cron).
14. **`branding.learning_signals` deprecation.** Read-time compute from `product_learnings` is Phase E.
15. **LEADS / APP / TRAFFIC / AWARENESS / ENGAGEMENT objectives.** They stay v4. `routeObjective.js` keeps dispatching them unchanged. (Master Section 1 + Section 23.)
16. **Other business models (creator, saas, service, nonprofit).** Deferred to v2. (Master Section 1.)
17. **Backfilling existing v4 plans into v5 shape.** v4 plans are read-only legacy. (Master Section 23: "user must regenerate to opt into v5.")
18. **New context providers.** (Master Section 26 anti-pattern.)
19. **New SWR hooks for plan data.** Phase C will extend `usePlanDashboardData.js`. (Master Section 26.)
20. **New playbook files.** Master Section 26: "Don't create new playbook files for kill/scale rules. Extend existing." Branch_points reference *existing* playbook constants by name.
21. **Native Postgres ENUMs.** Codebase uses TEXT + CHECK consistently.
22. **Pushing to remote.** Local commits only per build hygiene.

---

## 8. Deliverable checklist

Founder verifies against this. Build session is done when **every** box is checkable.

### plan_data v5 shape (per master Section 3)

- [ ] New SALES + ecom_dtc plan persists `plan_data.plan_version === "5.0"`.
- [ ] `plan_data.objective === "OUTCOME_SALES"` and `plan_data.business_model === "ecom_dtc"`.
- [ ] `plan_data.funnel_taxonomy_id === "ecom_dtc_v1"`.
- [ ] `plan_data.constraint_regime` is `"STANDARD"` or `"SPECIAL_AD_CATEGORY"`.
- [ ] `plan_data.playbook_versions` has all 6 keys (`funnelTaxonomy`, `diagnosticTree`, `killScale`, `fatigue`, `profitability`, `benchmarks_data`).
- [ ] `plan_data.source_inputs_snapshot` has all 8 fields (industry, sub_niche, business_model, aov_cents, margin_percent, pixel_id, geo, snapshot_at).
- [ ] `plan_data.hypothesis.bet` is a non-empty string (LLM-generated).
- [ ] `plan_data.hypothesis.target_cpa_band` is fully shaped (low/high/point/source/confidence/data_volume).
- [ ] `plan_data.hypothesis.expected_funnel_bands` is an array of 6 stages (ecom_dtc_v1 video taxonomy) with structured source attribution per stage.
- [ ] `plan_data.hypothesis.profitability_verdict` includes state, expected_roas, break_even_roas, gap_pct, reasoning, alternatives[].
- [ ] `plan_data.hypothesis.expected_unit_economics` has all 8 fields per master Section 3.
- [ ] `plan_data.test_structure.structure_option === "A_multi_ad_single_adset"`.
- [ ] `plan_data.test_structure.angles_planned` is a positive integer matching `creativeCapacity` output.
- [ ] `plan_data.test_structure.angles_under_test` is `[]` at draft.
- [ ] `plan_data.test_structure.hooks_under_test` is `[]` at draft.
- [ ] `plan_data.test_structure.significance_thresholds` matches master Section 3 verbatim.
- [ ] `plan_data.audience.ad_sets[]` is an array (length 1 or 2 per `computeAdSetCount`).
- [ ] When length === 2: prospecting + retention roles, each with own `expected_funnel_bands`.
- [ ] `plan_data.branch_points[]` is an array of length 11 with all branch_ids from master Section 10.
- [ ] `plan_data.ownership` matches master Section 15 verbatim defaults.
- [ ] `plan_data.restraint[]` includes the Option B item when daily budget < 3× learning floor; LAL deferral item always present.

### Top-level columns on `campaign_plans` (per master Section 19)

- [ ] `playbook_versions` populated (mirrors `plan_data.playbook_versions`).
- [ ] `funnel_taxonomy_id === "ecom_dtc_v1"` populated.
- [ ] `source_industry` populated from intake.
- [ ] `source_sub_niche` populated from intake (or NULL when not asked).
- [ ] `source_business_model === "ecom_dtc"` populated.

### LLM tool narrowing (per master Section 16)

- [ ] `proposePlanDocument` `inputSchema` accepts only `hypothesis_bet` (string) and optional `restraint_reasons[]` (string array). All other v4 args removed or moved to deterministic merge.
- [ ] LLM cannot output numerical thresholds, bands, or budgets via the tool.
- [ ] Validation rejects calls where `hypothesis_bet` is empty or > 200 chars.
- [ ] No new LLM call sites added beyond the 2 cosmetic.

### Pre-push angle backfill (per master Section 8 step 3)

- [ ] Before Meta push fires, the orchestrator reads `creative_experiments` for the plan and writes `angles_under_test[]` + `hooks_under_test[]` into `plan_data.test_structure`.
- [ ] `plan_data.version` increments by 1 at this backfill.
- [ ] `plan_data.audit_log` gets a new entry of type `angle_backfill_pre_push` with timestamp and ad/angle counts.
- [ ] If the backfill fails, the push aborts cleanly (existing error handling preserved).

### v4 backward compat (per master Section 3 + Section 23)

- [ ] v4 plans (existing rows in `campaign_plans` with `plan_version === "4.0"`) read unchanged via existing UI.
- [ ] LEADS/APP plan generation unchanged (still v4 shape, still goes through `buildLeadsPlan.js` / `buildAppPlan.js`).
- [ ] No v4 fields removed from new v5 plans (`campaign`, `ad_sets_v4`, `economics`, `cohort`, `product`, `audit` still written for backward compat).

### Code & process

- [ ] Every new file ≤ 80 LOC (per `CLAUDE.md`).
- [ ] No new context providers, hooks, or playbook files.
- [ ] Every new threshold or constant has a `// Source: ... | confidence: HIGH/MEDIUM/LOW` comment per master Section 26.
- [ ] `npm run lint` passes (warnings allowed at Phase A baseline; no new errors).
- [ ] `npm test` passes — new tests green; existing v4 tests still green; pre-existing `resolveBenchmarks.test.js` failures unchanged in count.
- [ ] Commits are small (5-10 commits, each migration of one builder or one wired call site).
- [ ] Master doc Change Log appended with a Phase B landing entry.
- [ ] Nothing pushed to remote.

---

## 9. Risk callouts (from master Section 24)

Phase B is medium-risk. The shape change touches the most-trafficked file in the planning pipeline (`prefillPlanFields.js`), and the LLM-tool narrowing is real prompt-engineering work.

### Risk #1 — LLM tool narrowing

> *"narrowing `proposePlanDocument` from dozens of fields to 2-3 requires real prompt-engineering work. LLM may try to "help" by suggesting target CPAs."*

**Phase B relevance: HIGH — this is the central risk of the phase.** Mitigation:
- Schema-level enforcement: `inputSchema` only accepts `hypothesis_bet` + `restraint_reasons[]`. The LLM literally cannot pass other args because Zod will reject them.
- Tool description rewritten to make the contract explicit: "Provide one short bet sentence and (optional) restraint reasoning. All numerical fields are computed by Blot — do not pass them. Tool will reject extra args."
- Validation: hard-fail if `hypothesis_bet` contains digits adjacent to "$", "%", "CPA", "ROAS" — the LLM is hallucinating a number. Fall back to canned text per master Section 16.
- Test: prompt-fuzz with examples that *try* to pass numerical claims. Expect rejection.

### Risk #6 — Static creative funnel handling

> *"Taxonomy is dynamic-length (5 vs 6 stages). UI rendering, analyzer aggregation, plan storage all need to handle the variable shape."*

**Phase B relevance: MEDIUM — plan storage must handle the shape from day one.** Mitigation:
- `funnelTaxonomy.constants.js` defines both `video_stages` and `static_stages` arrays.
- `buildExpectedFunnelBands` accepts a `creative_mix` flag (`video_only` / `static_only` / `mixed`). At draft time, `mixed` is the default — the plan writes the union (video shape, 6 stages) and analyzer-side filters per ad later. Test asserts both shapes.
- The plan stores ONE `expected_funnel_bands` array for the campaign + per-ad-set arrays when count > 1. Per-ad shape filtering is the analyzer's job (Phase F), not Phase B's.

### Risk #7 — Folklore-grade thresholds in v1

> *"~30% of v1 thresholds are LOW confidence. UI must surface this honestly without making the product feel uncertain."*

**Phase B relevance: LOW — Phase B writes confidence labels into the plan, but the UI surfaces them in Phase C.** Mitigation:
- `buildExpectedFunnelBands` propagates layer → confidence mapping verbatim from master Section 6.
- Source comments on every constant (e.g., `// Source: master Section 6 | confidence: MODERATE`).
- No "HIGH" confidence is claimed for L4-L5-L6-L7 layers in Phase B output.

### Cross-phase risk — v4 / v5 dual-path drift

The `prefillPlanFields.js` extension creates a dual-shape function: v5 path writes new fields, v4 path stays for LEADS/APP. **If the build session feels tempted to "clean up" the v4 path, stop.** v4 stays untouched per master Section 23. Both paths must coexist until v1.1 (which is when LEADS/APP migrate). Reviewer flags any v4 deletion in Phase B as a deviation.

### Cross-phase risk — pre-push angle backfill (master Section 8 step 3)

This is the only Phase B work that touches a non-plan file (the push orchestrator). The risk: build session creates a parallel push path instead of extending the existing one. Mitigation:
- Build session must `grep` for `creative_experiments` reads in the existing push flow and report the file path to the founder **before editing**.
- The backfill is a single function call at the right point in the existing orchestrator, not a new module.

### Cross-phase risk — playbook version pinning

Master Section 2: "Strategy A: keep all playbook versions indefinitely." `playbookVersions.constants.js` pins values, but the underlying playbook files are not versioned in code today. Phase B writes the *snapshot of the version string*, not snapshot of the playbook contents. The actual versioned-playbook-load mechanic (so the analyzer reads the pinned version, not latest) is Phase F. Phase B only pins the version string — risk is that Phase F discovers no historical playbook content exists for old strings, but Strategy A is "no sunsetting in v1," so as long as the strings don't change in v1, this is moot.

---

## 10. Build hygiene reminders (from master Section 22 + 26)

The build session must:

- Open with the pre-flight verification step. List the files-to-touch (Section 2 + 3 above) to founder before writing code.
- Read master Section 25 (wire map) before grepping for files.
- Make 5-10 small commits, each scoped to one builder file or one wired call site.
- Every new constant gets a `// Source: ... | confidence: HIGH/MEDIUM/LOW` comment.
- Every new builder ≤ 80 LOC per `CLAUDE.md`.
- Hand v4 unchanged. Resist cleanup urge.
- Stop and confirm if a third LLM call site is "obviously needed."
- Stop and confirm if a new playbook file feels needed.
- Stop and confirm if a new SWR hook or context feels needed.
- After the build, append a Change Log entry to `BLOT-V5-ARCHITECTURE.md` describing the Phase B landing date, deviations (none expected), and any open follow-ups for Phase C.
- Not push to remote.

---

## End of Phase B spec.
