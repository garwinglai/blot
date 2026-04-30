# Blot v5 — Phase E Spec: 7-Layer Waterfall + Per-Stage Bands Computation

**Phase:** E — 7-layer benchmark waterfall + per-stage funnel-band computation
**Estimated days:** 4-6 (per master doc Section 22)
**Status:** spec drafted, awaiting founder approval before build session
**Derived from:** `BLOT-V5-ARCHITECTURE.md` (locked source of truth)
**Precedence:** if this spec contradicts the master doc, the master wins. Stop and reconcile.
**Depends on:** Phase A complete (all v5 schema substrate landed — `platform_benchmarks` already has `audience_role`, `margin_tier`, and the funnel-stage rate columns from `20260429_v5_platform_benchmarks_funnel_rates.sql`). Phase B complete (skeleton `buildExpectedFunnelBands.js` and the L3-L7 wireframe; this phase replaces the wireframe). Phase C complete (`severity.js` ships unwired with classification logic; Phase E feeds it real bands). Phase D not a precondition — its data feeds Phase F, not Phase E.

---

## 0. Phase intent

Phase E ships the **benchmark resolution engine** v5 needs and **replaces the Phase B wireframe bands** with real, source-attributed values. After Phase E, every plan generated for SALES + ecom_dtc populates `hypothesis.expected_funnel_bands` (and per-ad-set `expected_funnel_bands` when `ad_set_count > 1`) from a real 7-layer waterfall, with each band carrying:

1. A real `low_pct` / `high_pct` derived from p25/p75 spread of whichever waterfall layer answered.
2. A structured `source: { layer, layer_name, attribution_text, evidence_link }`.
3. A `confidence` label (HIGH | MODERATE | LOW) propagated from the answering layer.
4. A `data_volume` payload describing how many campaigns / events backed the answer.
5. A `requires` declaration of observability prerequisites (already wired in Phase B via `STAGE_REQUIRES`).

Phase E also extends the existing aggregator cron so the **next monthly run after Phase E ships** populates the `platform_benchmarks` rows along the new dimensions (`audience_role`, `margin_tier`) and the new funnel-stage rate columns. Phase A landed the columns; Phase E teaches the aggregator to write to them.

**Phase E does not run the analyzer or fire findings.** It builds and serves the static, pre-launch bands the plan freezes. Live observed-vs-band comparison, severity classification at runtime, the `unmeasured` dispatch from EMQ thresholds, and the diagnostic tree are all Phase F.

The deliverable is verified by SQL + unit tests: a fresh plan generated against a representative test user populates `expected_funnel_bands` with non-skeleton attribution; the monthly aggregator (run manually once after build) writes funnel-stage rate columns onto `platform_benchmarks`; `useResolvedBenchmarks` returns L1/L2 layers when the user has matching past-product data.

---

## 1. Locked decisions from the master doc that affect this phase

These are verbatim references. Build session must read each in the master doc before writing code.

### From Section 6 — 7-layer benchmark waterfall (verbatim, binding)

> **L1: this product, this account.** Reads `products.calibrated_metrics` filtered to this product + `product_learnings` filtered to this product. Recency × volume gate from existing `pastCampaignBlending.js` matrix (≥1 campaign within 90d AND event count ≥ ±10% CI floor).

> **L2: this brand, all products.** Brand-level fallback. Computed at read-time from `product_learnings` aggregate (no longer from `branding.learning_signals` — that column deprecated).
> - **L2 only applies to brand-driven metrics: hook rate, CTR, CPM.**
> - **Skip L2 entirely for product-driven metrics: CVR, ATC/LPV, Purchase/ATC.**

> **L3: Blot platform exact bucket.** `platform_benchmarks` keyed on `industry × product_type × AOV_bracket × budget_bracket × objective × geo × audience_role × margin_tier`. Existing 10-campaign threshold.

> **L4: Blot platform relaxed bucket.** Progressive relaxation: drop geo → drop budget → drop AOV → drop optimization_event. Existing 5-campaign threshold.

> **L5: Industry × objective curated 2025/26.** From `industryObjectiveBenchmarks.js`.
> **L6: Industry pooled.** From `industryBenchmarks.js`.
> **L7: Cross-industry medians.** From `benchmarks.js`.

> **Sample-size requirements per metric (binomial CI math):**
>
> | Metric | ±10% CI floor (SMB) | ±3% CI floor |
> |---|---|---|
> | Hook rate | 300 imp | 3000 imp |
> | CTR | 500 imp | 5000 imp |
> | LPV/click | 100 clicks | 1000 clicks |
> | ATC/LPV | 50 LPVs | 500 LPVs |
> | Purchase/ATC | 25 events | 200 events |

> **Confidence labels propagated to plan:**
> - L1/L2 → "Based on your 3 past campaigns for this product" (HIGH)
> - L3 → "Based on 47 similar Blot campaigns" (HIGH)
> - L4 → "Based on 12 similar Blot campaigns (relaxed match)" (MODERATE)
> - L5 → "Based on industry-objective data (Triple Whale 2025)" (MODERATE)
> - L7 → "Cross-industry baseline — limited confidence" (LOW)

Phase E implements every line above. The two new keys at L3/L4 (`audience_role`, `margin_tier`) match the columns Phase A added to `platform_benchmarks`. The brand-driven-only restriction at L2 is **enforced in code**, not by data shape — code must explicitly skip L2 for `cvr_pct`, `atc_per_lpv_pct`, `purchase_per_atc_pct` and the master-spec equivalents.

### From Section 7 — per-stage funnel-band computation (verbatim, binding)

> Each stage's band (low_pct, high_pct) computed from waterfall p25/p75 spread for that metric. Source attribution structured object includes layer + layer_name + attribution_text + evidence_link.

> **Per-ad-set bands when ad_set_count > 1:**
> - Prospecting bands: cold-audience values (higher CTR, lower CVR baseline)
> - Retention bands: warm-audience values (lower CTR, higher CVR baseline)
> - Waterfall extended with `audience_role` dimension

> **`platform_benchmarks` schema additions for v5:**
> - Funnel-stage rate columns: `median_lpv_rate_pct`, `p25/p75_lpv_rate_pct`, plus same for atc_per_lpv, purchase_per_atc
> - `audience_role` text column (prospecting | retention | all)
> - `margin_tier` text column (HIGH ≥50%, MID 25-50%, LOW <25%)

The schema additions landed in Phase A migration `20260429_v5_platform_benchmarks_funnel_rates.sql`. Phase E teaches the aggregator and reader to use them. The `audience_role: all` value is the v4-shape default — old rows written by the existing aggregator will carry `all`; new rows after Phase E carry `prospecting | retention | all` per campaign.

### From Section 19 — schema additions and migrations (verbatim, binding for deprecation)

> **Deprecated:**
> - `branding.learning_signals` column (compute from `product_learnings` aggregate at read time). Backfill function populates remaining stored values from product_learnings. Remove column in v5.1.
> - `branding.calibrated_metrics` column kept but enforce L2 filter rule in code (CTR/CPM only, never CVR/ATC/Purchase).

Phase E owns this deprecation. Specifically: (a) **add `@deprecated since 5.0` JSDoc** to the read sites (`src/lib/brand/buildBrandKit.js` line 40, line 123; `src/lib/brand/schema.js` line 111). (b) **Do not delete the column or remove the read** (master Section 26 anti-pattern: "Don't drop columns in v5 migrations"). (c) **Add the backfill function** `src/services/benchmarks/backfillBrandLearningSignals.js` per Section 19's "Backfill function populates remaining stored values from product_learnings." This is a one-shot helper, not a cron. (d) **Add a code-level guard** at the L2 path (and at any v5 site reading `calibrated_metrics` from `branding`) that filters to `cpmCents`, `ctrPct`, and hook-rate fields only — explicitly not `cvrPct` / `atc_per_lpv` / `purchase_per_atc`.

### From Section 25 — wire map (verbatim, binding)

> **Critical rule: extend these files, do not create parallel ones.**

> | `src/lib/ads/business/resolveBenchmarks.js` | L3-L7 layers of benchmark resolution | EXTEND with L1 (this product) + L2 (this brand, filtered for brand-driven only) |
> | `src/lib/ads/business/pastCampaignBlending.js` | Bayesian past-CPA blending matrix | GENERALIZE from CPA-only to multi-metric (CTR/CPM/CVR with directional dampening per metric) |
> | `src/lib/ads/business/rollupMetricsFromCampaigns.js` | Past-campaign rollup with strict objective matching | KEEP — feeds L1 |
> | `src/lib/ads/business/resolveCohortMetrics.js` | Shopify cohort math | KEEP unchanged |
> | `playbooks/benchmarks.js` | Cross-industry medians (L7) | KEEP unchanged |
> | `playbooks/industryBenchmarks.js` | Industry-pooled benchmarks (L6) | KEEP unchanged |
> | `playbooks/industryObjectiveBenchmarks.js` | Industry × objective curated (L5) | KEEP unchanged |
> | `src/hooks/plan/useResolvedBenchmarks.js` | Read resolved benchmarks for plan | EXTEND for L1/L2 |

Phase E touches every row marked EXTEND and **does not modify** the rows marked KEEP. The three playbook files are read-only in Phase E.

### From Section 23 — locked vs deferred (verbatim)

> **Deferred to v1.1+:**
> - Denormalized per-angle / per-hook tables

Not relevant to Phase E (this is Phase D / Phase F territory), but called out so build session does not invent denormalized waterfall caches.

### From Section 26 — anti-patterns (verbatim, binding)

> - **Don't create new tables when columns suffice.** v5 adds exactly 2 new tables, both explicitly listed in Section 19: `pixel_health_snapshots` and `folklore_validation_log`.

Phase E adds **zero** new tables. Every new dimension reads from columns Phase A added.

> - **Don't drop columns in v5 migrations.** `branding.learning_signals` is deprecated but stays for v5; removed in v5.1.

Phase E ships the deprecation marker + backfill helper, not a column drop.

> - **Don't ship threshold values without source comments.** `// Source: ... | confidence: HIGH/MEDIUM/LOW` on every constant.

Every CI floor, every dampening factor, every confidence-label string Phase E lands gets a source comment.

> - **Don't surface bands as "Meta says X."** Use the L1-L7 source attribution, not Meta-attribution.

The `attribution_text` strings Phase E generates are L1-L7-shaped per Section 6, never platform-attributed.

> - **Don't grep for "what does Blot have today" instead of reading section 25.** The wire map is faster + accurate.

Build session reads Section 25 first, identifies the EXTEND files, lists them to founder before writing code.

### From Section 22 — build phasing (verbatim)

> | E | 7-layer waterfall + bands computation | 4-6 |

> **Tracer-bullet recommendation:** for Phases D-F, build hook_failure end-to-end first across all backend phases before adding other branches.

Phase E's hook-stage slice across the tracer-bullet: ensure `hook_rate_pct` flows through L1→L2→L3 (brand-driven set), with the spread coming from p25/p75 of whichever layer answered. Other stages (click, lpv, atc, purchase) follow as breadth.

---

## 2. Files to extend

All paths absolute from repo root. Each row lists the extension purpose. No file outside this list is modified by Phase E without confirmation.

### Benchmark resolution core (master Section 25 EXTEND rows)

| Path | LOC today | Extension purpose |
|---|---|---|
| `src/lib/ads/business/resolveBenchmarks.js` | 336 | EXTEND with L1 (this product) and L2 (this brand) prepended to the existing L3-L7 cascade. Add `audience_role` and `margin_tier` to the platform_benchmarks lookup keys (exact + relaxed). Add funnel-stage rate column reads (`median_lpv_rate_pct`, `p25/p75_lpv_rate_pct` and same for `atc_per_lpv`, `purchase_per_atc`) to the formatted return shape. Return value gains `dataVolume: { campaigns, events }` per metric where the answering layer can produce it. Existing return shape stays superset-compatible — no caller breaks. **Master Section 26 anti-pattern check**: this file MUST stay one file even if it grows past Section 6's 7-layer count. The L1/L2 logic is delegated to the two new resolvers below; this file is the dispatcher. |
| `src/lib/ads/business/pastCampaignBlending.js` | 94 | GENERALIZE: keep `blendPastCPA` for backward compat (existing callers in `computeBudgetImpact` / `budgetPacingPlaybook`). Add a **new exported function `blendPastMetric`** with signature `({ pastValue, eventCount, dataAgeDays, industryBenchmarkValue, metric, objectiveKey })` where `metric ∈ { "cpa_cents", "ctr_pct", "cpm_cents", "cvr_pct", "hook_rate_pct" }`. Per-metric directional dampening: CPA / CPM dampen on **higher-than-industry** (cost metrics — past being worse than industry should pull weight down); CTR / CVR / hook_rate dampen on **lower-than-industry** (rate metrics — past being worse than industry should pull weight down). Reuse `WEIGHT_MATRIX` and `OBJECTIVE_WEIGHT_CAP` unchanged. Return shape: `{ blendedValue, pastWeight, source }`. |
| `src/lib/ads/business/rollupMetricsFromCampaigns.js` | 463 | KEEP behaviorally per Section 25. Phase E only adds **read access patterns** for L1: extends the export surface so the L1 resolver can request a per-product rollup with the funnel-stage rate fields included. If the file already returns those fields (verify via grep), no change. Otherwise add the missing keys to the returned object — no math change. |
| `src/lib/ads/plan/v5/buildExpectedFunnelBands.js` | 69 | REPLACE the Phase B `SPREAD = 0.2` envelope with real waterfall p25/p75 reads. New signature accepts a richer `resolvedBenchmarks` shape that carries per-stage `{ point, p25, p75, source, confidence, dataVolume }` payloads. The function becomes a thin formatter: pull stage point/p25/p75 from the resolver result, attach the structured `source` object, attach `requires` (already wired), return. Static-vs-video stage filter stays via `stagesForCreativeMix`. Per-ad-set variant added when caller passes `audienceRole` (computed against the matching `audience_role` slice of L3/L4). |
| `src/hooks/plan/useResolvedBenchmarks.js` | 36 | EXTEND the SWR fetcher to surface L1 and L2 layers. The hook itself keeps its public shape; the API route does the lifting. Add a thin pass-through for the new `dataVolume` field on `meta`. |

### Aggregator cron (master Section 7 + Phase D non-goal #7 hand-off)

| Path | Extension purpose |
|---|---|
| `src/app/api/cron/aggregate-benchmarks/route.js` | EXTEND the dimension build to include `audience_role` (per-campaign — derived from the campaign's `audience_role` flag if present, else `all`) and `margin_tier` (HIGH ≥50%, MID 25-50%, LOW <25% — derived from each campaign's product margin from `business_profiles` / `products` join already done in this cron). EXTEND the metric computation to compute median/p25/p75 for `lpv_rate_pct`, `atc_per_lpv_pct`, `purchase_per_atc_pct` (in addition to the existing CPM/CTR/CVR/CPA/ROAS). EXTEND the `platform_benchmarks` upsert payload to carry the new columns. Existing dimensions, existing metrics, existing 5-campaign threshold all stay. **Idempotent**: re-running the same period overwrites the same rows. |
| `src/app/api/cron/aggregate-benchmarks/__tests__/route.test.js` (CREATE if missing) | New tests for the new dimensions + new metrics. Covered under Section 6 below. |

### API route serving the SWR hook

| Path | Extension purpose |
|---|---|
| `src/app/api/benchmarks/resolve/route.js` | EXTEND to call the new `resolveBenchmarks` shape (now returning L1/L2 when matched) and serialize the new `dataVolume` field. Existing query-param contract (`objective`, `dailyBudgetCents`, `aovCents`) stays — Phase E may add **optional** `productId`, `audienceRole`, `marginTier` parameters but old callers must work unchanged. |

### Plan generation orchestrator (already wired in Phase B)

| Path | Extension purpose |
|---|---|
| `src/lib/ads/business/prefillPlanFields.js` | KEEP behaviorally. The `buildV5Fields` helper Phase B added already passes `resolvedBenchmarks` into `buildExpectedFunnelBands`. Phase E enriches the upstream `resolvedBenchmarks` payload (via the extended `resolveBenchmarks.js`) so downstream files automatically receive richer data. **No new orchestration code** in `prefillPlanFields.js`. If a build session feels the need to add orchestration here, stop and confirm. |

### Brand kit deprecation markers (master Section 19)

| Path | Extension purpose |
|---|---|
| `src/lib/brand/buildBrandKit.js` (line ~40 select; line ~123 read) | ADD `@deprecated since 5.0 — read computed L2 from product_learnings via resolveBenchmarks instead. Column kept for backward compat; removed in v5.1.` JSDoc comment above the affected lines. **Do not remove the column read.** Existing v4 callers continue to receive the old shape. |
| `src/lib/brand/schema.js` (line 111) | ADD same `@deprecated since 5.0` JSDoc comment on the `learning_signals` Zod field. |

### Tests

| Path | Extension purpose |
|---|---|
| `src/lib/ads/business/__tests__/resolveBenchmarks.test.js` | EXTEND with L1/L2 cascade tests (see Section 6 below). The 3 pre-existing failures (`industry_external` vs `industry_objective` source label) — Phase E **owns** these per the wire map (this file is the EXTEND target). Build session evaluates them in scope: either fix to match the master Section 6 layer naming (`L5: industry_objective`, `L6: industry_pooled`, `L7: cross_industry`) or document why they stay broken. **Do not silently widen "expected count" to mask them**; the resolution lives in source-label normalization. |
| `src/lib/ads/business/__tests__/pastCampaignBlending.test.js` (CREATE if missing) | New tests for `blendPastMetric` per-metric dampening. |
| `src/lib/ads/plan/v5/__tests__/buildExpectedFunnelBands.test.js` | EXTEND with real-spread tests — replace any Phase B-era `SPREAD = 0.2` assertions with assertions that p25/p75 flow through from `resolvedBenchmarks`. Per-ad-set variant tests added. |
| `src/hooks/plan/__tests__/useResolvedBenchmarks.test.js` (CREATE if missing) | Hook-level test asserting L1/L2 surfaces correctly via mocked `fetch`. |

---

## 3. Files to create

All paths absolute from repo root. Each new module ≤ 80 LOC per `CLAUDE.md`.

### L1 / L2 resolvers (new modules under `src/lib/ads/business/`)

| Path | Purpose | Approx LOC budget |
|---|---|---|
| `src/lib/ads/business/resolveL1Benchmarks.js` | Pure function. Inputs: `({ supabase, userId, productId, objective })`. Reads `products.calibrated_metrics` filtered to `productId` + `product_learnings` filtered to the same. Applies the recency × volume gate from `pastCampaignBlending.js` matrix (≥1 campaign within 90d AND event count ≥ ±10% CI floor per metric). On gate pass, returns `{ source: "this_product_history", confidence: "high", metrics: { cpaCents, ctrPct, cpmCents, cvrPct, hookRatePct, lpvRatePct, atcPerLpvPct, purchasePerAtcPct }, perMetric: { <each>: { point, p25, p75, dataVolume, ciClass } }, attributionText: "Based on your N past campaigns for this product", evidenceLink: <plan_url_pattern> }`. On gate fail, returns `null` (caller falls through to L2). | ~80 |
| `src/lib/ads/business/resolveL2Benchmarks.js` | Pure function. Inputs: `({ supabase, userId, brandId, objective })`. Reads `product_learnings` aggregate filtered to `brandId` (across all products). **Filters returned metrics to brand-driven only**: `ctrPct`, `cpmCents`, `hookRatePct`. Drops `cvrPct`, `atcPerLpvPct`, `purchasePerAtcPct` (per master Section 6 — these are product-driven). Same gate logic as L1. On pass, returns `{ source: "this_brand_history", confidence: "high", metrics: { ... brand-driven only ... }, perMetric: { ... }, attributionText: "Based on N past campaigns across your brand" }`. On fail, returns `null`. | ~80 |
| `src/lib/ads/business/sampleSizeGates.js` | Pure constants + helper. Exports the CI floor table from master Section 6 verbatim, plus `passesCiFloor({ metric, denomCount, tier })` returning `boolean`. Source comment per anti-pattern: `// Source: master §6 binomial CI math | confidence: HIGH`. | ~50 |
| `src/lib/ads/business/marginTierBracket.js` | Pure function. Input: `marginPercent`. Returns `"HIGH" \| "MID" \| "LOW"` per master Section 7 thresholds (≥50% / 25-50% / <25%). Source comment per anti-pattern. | ~30 |
| `src/lib/ads/business/computeFunnelBandSpread.js` | Pure function. Input: a single waterfall layer's per-metric payload `{ point, p25, p75 }`. Output: `{ low_pct, high_pct }` for the band. The function exists so the spread logic is testable in isolation — `buildExpectedFunnelBands` becomes a formatter and never owns spread arithmetic directly. **Behavior:** if `p25` and `p75` both present, return them; if only `point` is present, return `{ low_pct: point * 0.85, high_pct: point * 1.15 }` and tag the result with `synthetic: true` so the caller can downgrade confidence one tier. Source comment per anti-pattern. | ~50 |

### Backfill helper (master Section 19)

| Path | Purpose | Approx LOC budget |
|---|---|---|
| `src/services/benchmarks/backfillBrandLearningSignals.js` | One-shot helper invoked manually (not a cron). For each brand, computes the L2-shape rollup from `product_learnings` and writes it into `branding.learning_signals` so v4 read sites continue to work during the transition. **Not a hot path** — this exists for v4 readers that haven't migrated. Phase F's analyzer never calls it. **Idempotent**: re-running overwrites. | ~70 |
| `src/services/benchmarks/__tests__/backfillBrandLearningSignals.test.js` | Unit tests with mocked supabase admin client. | — |

### Tests

| Path | Purpose |
|---|---|
| `src/lib/ads/business/__tests__/resolveL1Benchmarks.test.js` | New unit tests. See Section 6 below. |
| `src/lib/ads/business/__tests__/resolveL2Benchmarks.test.js` | New unit tests. See Section 6 below. |
| `src/lib/ads/business/__tests__/sampleSizeGates.test.js` | Unit tests on each metric × tier combination. |
| `src/lib/ads/business/__tests__/marginTierBracket.test.js` | Boundary tests (49.99 → MID, 50 → HIGH, 24.99 → LOW, 25 → MID). |
| `src/lib/ads/business/__tests__/computeFunnelBandSpread.test.js` | Unit tests: real p25/p75 pass-through; synthetic spread; null inputs. |

---

## 4. Files to deprecate

**No file deletions in Phase E.** Per master Section 26: "Don't drop columns in v5 migrations." `branding.learning_signals` and `branding.calibrated_metrics` columns stay through v5; removal is v5.1.

**`@deprecated since 5.0` JSDoc markers added at:**

| Path | Marker target |
|---|---|
| `src/lib/brand/buildBrandKit.js` ~line 40 (select clause) | The `learning_signals` field selection — JSDoc above the select. |
| `src/lib/brand/buildBrandKit.js` ~line 123 (read in returned object) | The `learning_signals: branding.learning_signals \|\| null` line — JSDoc above. |
| `src/lib/brand/schema.js` ~line 111 | The `learning_signals: z.any().nullable().optional()` field — JSDoc above. |

**Files NOT deprecated in Phase E (despite tempting):**
- `pastCampaignBlending.js` — original `blendPastCPA` export stays; `computeBudgetImpact` and `budgetPacingPlaybook` still call it. Generalization is **additive** via new `blendPastMetric`.
- `rollupMetricsFromCampaigns.js` — kept per wire map.
- The three playbook files (`benchmarks.js`, `industryBenchmarks.js`, `industryObjectiveBenchmarks.js`) — kept per wire map.

---

## 5. Schema migrations needed

**None.** Phase A's migration `20260429_v5_platform_benchmarks_funnel_rates.sql` landed every column Phase E reads or writes:

- `platform_benchmarks.audience_role TEXT DEFAULT 'all'`
- `platform_benchmarks.margin_tier TEXT DEFAULT NULL`
- `platform_benchmarks.median_lpv_rate_pct NUMERIC` and `p25/p75` siblings
- Same trio for `atc_per_lpv` and `purchase_per_atc`

If during build the session feels a new column is needed, **stop and confirm**. Per master Section 26: same rule as prior phases — additive only, and Phase E adds nothing schema-wise.

The `branding.learning_signals` deprecation is **JSDoc + helper only**. No `DROP COLUMN`, no `ALTER`, no migration file in Phase E.

---

## 6. Test surface

### New unit tests under `src/lib/ads/business/__tests__/`

- **`resolveL1Benchmarks.test.js`**
  - Product with 0 past campaigns → returns `null` (gate fail).
  - Product with 1 campaign within 90d, event count below CI floor → returns `null`.
  - Product with 1 campaign within 90d, event count ≥ ±10% CI floor → returns L1 payload with `confidence: "high"`.
  - Returned `attributionText` matches the master Section 6 wording shape.
  - All 8 metric keys present (or set to `null` per metric when its individual gate fails).
  - `evidenceLink` populated as a deterministic plan reference URL.
- **`resolveL2Benchmarks.test.js`**
  - Brand with 0 product_learnings rows → returns `null`.
  - Brand with N product_learnings rows clearing the gate → returns L2 payload with brand-driven metrics only.
  - **Negative test (binding)**: returned `metrics` object MUST NOT contain `cvrPct`, `atcPerLpvPct`, or `purchasePerAtcPct` keys, regardless of input data.
  - `confidence: "high"` per master Section 6 confidence labels.
- **`sampleSizeGates.test.js`** — every entry of the master Section 6 CI floor table verified, both ±10% and ±3% tiers.
- **`marginTierBracket.test.js`** — boundaries: 49.99→MID, 50→HIGH, 24.99→LOW, 25→MID, null→null, negative→null.
- **`computeFunnelBandSpread.test.js`** — real p25/p75; synthetic ±15% spread when only `point`; `synthetic: true` flag asserted.
- **`pastCampaignBlending.test.js`** (extend or create) — `blendPastMetric` for each metric. Cost metrics (CPA, CPM) dampen when past > industry. Rate metrics (CTR, CVR, hook_rate) dampen when past < industry. `blendPastCPA` call signature unchanged (regression coverage).

### Extended existing tests

- **`resolveBenchmarks.test.js`** — full-cascade tests: L1 hit → returned. L1 fail + L2 hit + brand-driven metric → L2 returned. L1 fail + L2 hit + product-driven metric → L3 returned (L2 explicitly skipped). L1+L2 fail + L3 platform-exact match → L3 returned. Progressive relaxation L3→L4 covered. **The 3 pre-existing `industry_external` vs `industry_objective` failures are evaluated in scope** — fix to match master Section 6 layer naming. If the build session decides the test expectation is right and the source label in code is wrong, fix the code; if the code is right per current behavior, update the test expectation. Do **not** mask via `.toContain` widening.
- **`buildExpectedFunnelBands.test.js`** — Phase B's wireframe-spread assertions replaced with real-spread assertions. Per-ad-set variant tested with `audienceRole: "prospecting"` vs `"retention"`. Static vs video stage selection unchanged.
- **`useResolvedBenchmarks.test.js`** (extend or create) — SWR hook returns `meta.layer` correctly when fetcher resolves L1/L2 vs L3-L7.

### Aggregator integration smoke

- **`aggregate-benchmarks/__tests__/route.test.js`** (create if missing) — fixture campaigns spanning two `audience_role` values + three `margin_tier` values. Assert resulting `platform_benchmarks` rows write the correct grouping keys and the new median/p25/p75 funnel-stage columns. **One test must verify the 5-campaign threshold still applies** to the new groupings (a 4-campaign bucket is not published).

### Pre-existing failing tests

Per Phase A + B + C + D Change Logs: `resolveBenchmarks.test.js` has 3 pre-existing failures. **Phase E owns this file** per Section 25. Build session must address them in scope — either fix the source-label discrepancy in `resolveBenchmarks.js` so the test passes, or fix the test expectation if the master Section 6 layer naming is the new source of truth. After Phase E, the suite count of pre-existing failures must be **0** for this file (the resolveBenchmarks failures are the ones Phase E inherits).

### Run discipline

`npm test` after every commit. Single-file run with `npx vitest run path/to/file.test.js` while iterating. `npm run lint` clean (warnings allowed at Phase A baseline of 16; no new errors).

---

## 7. Explicit non-goals

The following are **out of scope for Phase E**. Build session must not do these even if tempting.

1. **Severity classification.** `severity.js` shipped in Phase C with full tier-boundary logic, currently passing `observed_pct: null`. Phase E does **not** touch `severity.js` or wire observed metrics into it. That's Phase F.
2. **Live observed-vs-band rendering in FunnelChart.** Phase C scaffolded `FunnelBandRow` to display bands; Phase E enriches the bands themselves but does not change the rendering surface. Live observed data flows from Phase F's analyzer.
3. **The `unmeasured` dispatch from EMQ.** Phase E's `requires` declaration on each band is informational. The runtime check that flips a stage to `unmeasured` when EMQ for Purchase drops below threshold reads `pixel_health_snapshots` (Phase D wrote it; Phase F reads it). Phase E does not consult that table.
4. **Per-angle / per-hook bands.** Master Section 18 + Section 23: per-angle rollups computed at read time in Phase F. Phase E ships **per-ad-set** bands (`audience_role` dimension) only. Per-angle is not in Phase E.
5. **Wiring `computeSpendShare` or `computePerAngleRollup`.** Both shipped orphaned in Phase D. Phase F imports them. Phase E does not.
6. **Analyzer changes.** `evaluateCheckpoints.js`, `processUser.js`, `recordOutcome.js`, `lifecycleUpsert.js` are **all Phase F territory**. Phase E does not modify any of them.
7. **Diagnostic tree branches.** All 11 branches from master Section 10 are Phase F.
8. **LLM call sites.** Phase E adds zero LLM calls. The 8 sites locked in master Section 16 are unaffected. (The `attribution_text` strings Phase E generates are deterministic templates, not LLM output.)
9. **`folklore_validation_log` writes.** Phase F.
10. **Plan checkpoints recompute.** Phase F.
11. **UI redesign of FunnelChart, PlanInputDriftBanner, PlanRegenerationReview.** Phase F (analyzer) + later UX phases. Phase E flows richer band data through the existing PlanBriefV5 sub-tree; Phase C already accepts it via props.
12. **Lookalike experimentation, advanced retargeting band math.** Master Section 23 deferred to v1.1.
13. **Removing `branding.learning_signals` column.** v5.1 per master Section 19. Phase E adds the deprecation marker + backfill helper only.
14. **Removing `branding.calibrated_metrics` column.** Master Section 19: "kept but enforce L2 filter rule in code." Phase E enforces the filter; column stays.
15. **New context providers, new SWR hooks beyond the existing extension, new playbook files, new tables.** Master Section 26 anti-patterns.
16. **Backfilling historical `platform_benchmarks` rows with the new dimensions.** The existing aggregator already overwrites monthly. The first run after Phase E ships writes the new columns; older rows keep `audience_role: 'all'` and `margin_tier: NULL` (defaults). No retroactive backfill cron.
17. **Pushing to remote.** Local commits only per build hygiene.

---

## 8. Deliverable checklist

Founder verifies against this. Build session is done when **every** box is checkable.

### L1/L2 resolution (per master Section 6)

- [ ] `src/lib/ads/business/resolveL1Benchmarks.js` exists, ≤80 LOC, returns the documented payload shape with all 8 metric keys (or `null` per metric when individual gate fails).
- [ ] L1 gate enforced: ≥1 campaign within 90d AND event count ≥ ±10% CI floor per master Section 6 sample-size table.
- [ ] L1 returns `confidence: "high"` and `attributionText: "Based on your N past campaigns for this product"` (N is real).
- [ ] `src/lib/ads/business/resolveL2Benchmarks.js` exists, ≤80 LOC, returns brand-driven metrics only (`ctrPct`, `cpmCents`, `hookRatePct`).
- [ ] L2 negative-test passes: returned `metrics` object never contains `cvrPct`, `atcPerLpvPct`, or `purchasePerAtcPct` keys, regardless of input.
- [ ] L2 returns `confidence: "high"` and `attributionText: "Based on N past campaigns across your brand"`.
- [ ] `sampleSizeGates.js` exists, exports the master Section 6 CI floor table verbatim with source comment.

### Waterfall dispatcher (per master Section 25)

- [ ] `resolveBenchmarks.js` extended to prepend L1 → L2 cascade ahead of the existing L3 → L7. Existing return shape stays superset-compatible.
- [ ] L2 explicitly skipped for `cvrPct`, `atcPerLpvPct`, `purchasePerAtcPct` per master Section 6.
- [ ] `platform_benchmarks` lookup keys at L3 include `audience_role` and `margin_tier`.
- [ ] `platform_benchmarks` lookup at L3/L4 reads `median/p25/p75` for `lpv_rate_pct`, `atc_per_lpv_pct`, `purchase_per_atc_pct` columns.
- [ ] Return shape includes `dataVolume: { campaigns, events }` per metric where the answering layer can produce it.
- [ ] Confidence labels match master Section 6 verbatim (HIGH for L1/L2/L3; MODERATE for L4/L5; MODERATE for L6; LOW for L7).
- [ ] No cross-industry "Meta says X" attribution strings — every `attribution_text` is L1-L7-shaped.

### Multi-metric blending (per master Section 25)

- [ ] `pastCampaignBlending.js` exports a new `blendPastMetric` function with the documented signature.
- [ ] Cost metrics (CPA, CPM) dampen when past > industry; rate metrics (CTR, CVR, hook_rate) dampen when past < industry.
- [ ] Existing `blendPastCPA` export and behavior unchanged (regression test passes).
- [ ] Both functions reuse `WEIGHT_MATRIX` and `OBJECTIVE_WEIGHT_CAP`.

### Per-stage band computation (per master Section 7)

- [ ] `buildExpectedFunnelBands.js` no longer uses the Phase B `SPREAD = 0.2` envelope (removed).
- [ ] Bands carry real p25/p75 from the answering layer when available; synthetic ±15% spread used only when the layer offers a point estimate, with `synthetic: true` flag and confidence downgraded one tier.
- [ ] `computeFunnelBandSpread.js` exists, isolated and tested.
- [ ] Per-ad-set variant: when caller passes `audienceRole`, the function returns bands sliced against the matching `audience_role` from the waterfall.
- [ ] `requires` declaration unchanged from Phase B (already wired via `STAGE_REQUIRES`).
- [ ] Static-vs-video stage filter unchanged from Phase B (`stagesForCreativeMix`).
- [ ] `source` object on each band has `{ layer, layer_name, attribution_text, evidence_link }` populated for all 7 layers.

### Aggregator (per master Section 7 + Phase D non-goal #7)

- [ ] `aggregate-benchmarks/route.js` extended to compute `audience_role` per campaign group (or `all` if not derivable).
- [ ] `aggregate-benchmarks/route.js` extended to compute `margin_tier` per campaign group.
- [ ] `aggregate-benchmarks/route.js` extended to compute median/p25/p75 for `lpv_rate_pct`, `atc_per_lpv_pct`, `purchase_per_atc_pct`.
- [ ] Existing 5-campaign threshold continues to apply to the new groupings.
- [ ] Idempotent re-run on the same period overwrites the same rows (verified manually post-build).

### API + hook (per master Section 25)

- [ ] `src/app/api/benchmarks/resolve/route.js` calls the extended `resolveBenchmarks` and serializes `dataVolume` correctly.
- [ ] Existing query-param contract (`objective`, `dailyBudgetCents`, `aovCents`) continues to work unchanged.
- [ ] Optional new params (`productId`, `audienceRole`, `marginTier`) accepted but defaulted safely.
- [ ] `useResolvedBenchmarks.js` returns L1/L2 in `meta.source` when matched.

### Brand kit deprecation (per master Section 19)

- [ ] `@deprecated since 5.0` JSDoc added at the three documented sites in `buildBrandKit.js` and `schema.js`.
- [ ] `branding.learning_signals` column NOT dropped, NOT removed from select clauses.
- [ ] `branding.calibrated_metrics` reads guarded by code-level filter — only `cpmCents`, `ctrPct`, `hookRatePct` allowed; product-driven keys explicitly skipped.
- [ ] `backfillBrandLearningSignals.js` exists, ≤80 LOC, idempotent, has a green unit test.

### Plan generation integration (per Phase B carry-over)

- [ ] `prefillPlanFields.js` unchanged structurally — `buildV5Fields` continues to call `buildExpectedFunnelBands(resolvedBenchmarks)`, but `resolvedBenchmarks` now carries the richer payload from the extended `resolveBenchmarks.js`.
- [ ] A fresh plan generated against a representative test user populates `hypothesis.expected_funnel_bands` with non-skeleton attribution text (verified by SQL).
- [ ] When `ad_set_count > 1`, `audience.ad_sets[i].expected_funnel_bands` carries audience-role-specific bands (prospecting bands for prospecting ad set; retention for retention).

### Pre-existing test failures

- [ ] `resolveBenchmarks.test.js` 3 pre-existing failures resolved (either source-label fix in code or test-expectation update — whichever matches master Section 6).
- [ ] No new failing tests introduced anywhere else.

### Code & process

- [ ] Every new file ≤ 80 LOC (per `CLAUDE.md`).
- [ ] No new tables, no new columns, no migration files.
- [ ] No new context providers, no new SWR hooks beyond the documented `useResolvedBenchmarks` extension, no new playbook files.
- [ ] Every new threshold or constant has `// Source: ... | confidence: HIGH/MEDIUM/LOW` per master Section 26.
- [ ] `npm run lint` passes (warnings allowed at Phase A baseline; no new errors).
- [ ] `npm test` passes — new tests green; existing v4 tests still green; `resolveBenchmarks.test.js` 3 pre-existing failures resolved (count → 0).
- [ ] Commits are small (8-12 commits, each scoped to one resolver / one extension / one test file).
- [ ] Master doc Change Log appended with a Phase E landing entry (date, deviations, files touched).
- [ ] Nothing pushed to remote.

---

## 9. Risk callouts (from master Section 24)

Phase E is medium risk. Two risks from the master's open-architectural-risks list bind directly; one is a derived risk from the multi-layer cascade design.

### Risk #3 — Multi-metric Bayesian blending generalization

> *"Existing `pastCampaignBlending.js` handles CPA only. Extending to CTR/CPM/CVR with directional dampening is precise generalization work."*

**Phase E relevance: HIGH — this is the central risk of the phase.** Mitigation:
- Keep `blendPastCPA` untouched; add `blendPastMetric` as a separate export. Existing callers unaffected.
- Per-metric dampening direction is **opposite** for cost vs rate metrics. Cost metrics (CPA, CPM): dampen when past > industry (past being worse pulls weight down). Rate metrics (CTR, CVR, hook_rate): dampen when past < industry (past being worse pulls weight down). Build session must encode this asymmetry explicitly with an inline comment per anti-pattern.
- Test coverage: every metric × every direction × at least one boundary case. The test surface for this single function is large; do not skimp.

### Risk #5 — EMQ-aware band computation

> *"When EMQ for Purchase event drops below threshold, downstream stages become `unmeasured`. Band sourcing must honor this dynamically per campaign tick."*

**Phase E relevance: LOW (Phase E does not flip stages to `unmeasured`).** Mitigation:
- Phase E ships the `requires` declaration on each band (already wired in Phase B). The `unmeasured` *dispatch* — flipping `state` to `insufficient_signal` based on observed EMQ from `pixel_health_snapshots` — is Phase F.
- The Phase E test surface MUST include an explicit case asserting that `requires` is populated for every stage so Phase F can read it. (Phase B already does this; do not regress it.)

### Risk #7 — Folklore-grade thresholds in v1

> *"~30% of v1 thresholds are LOW confidence. UI must surface this honestly without making the product feel uncertain."*

**Phase E relevance: MEDIUM.** Mitigation:
- Confidence labels propagated per master Section 6 are HIGH/MODERATE/LOW. The L7 "cross-industry baseline — limited confidence" case must surface as `confidence: "low"` and the band UI (already wired in Phase C via `ConfidenceLabel`) handles the rest.
- The `attribution_text` strings must be specific (`"Based on N past campaigns"`), not vague (`"Based on past data"`). Build session generates them deterministically from the answering layer's `dataVolume`.

### Cross-phase risk — pre-existing `resolveBenchmarks.test.js` failures

3 failures inherited from before Phase A. Master Section 25 marks `resolveBenchmarks.js` as Phase E's EXTEND target — Phase E owns these failures. Mitigation:
- Build session reads the failing assertions before writing code, identifies whether the test expectation or the code is the source of truth per master Section 6 layer naming, and resolves accordingly.
- If the resolution is non-obvious (e.g., test was written against an older Section 6 version that has since shifted), pause and confirm with founder — don't guess.

### Cross-phase risk — aggregator behavior change on first post-Phase-E run

The first monthly cron run after Phase E ships writes the new `audience_role` and `margin_tier` columns. If the cron is configured to run on the 1st of the month and the spec lands mid-month, founder may want to **manually trigger** the cron once after build to populate the new columns immediately, rather than wait. Mitigation:
- Phase E's deliverable checklist includes manual smoke (founder runs cron once to verify). The cron route already supports `Bearer ${CRON_SECRET}` invocation; no new auth path needed.

### Cross-phase risk — `branding.learning_signals` deprecation race

V4 read sites (`buildBrandKit.js`, `schema.js`) continue to read `learning_signals` after Phase E ships. The backfill helper exists for sites that need fresh values during the v4→v5 transition. Mitigation:
- The backfill is **manual, one-shot** — not a cron. Founder invokes when needed. v5.1 removes the column, at which point v4 read sites must already have migrated. Phase E does not enforce that migration.
- Build session must NOT call the backfill from a runtime path. It is offline-only.

### Cross-phase risk — wire-map filename consistency

Master Section 25 lists `useResolvedBenchmarks.js` and `resolveBenchmarks.js` correctly. No filename discrepancy expected for Phase E (unlike Phase D's `fetchCampaignHealthData.js`). If the build session nonetheless feels a name mismatch, **stop and confirm** before editing.

---

## 10. Build hygiene reminders (from master Section 22 + 26)

The build session must:

- Open with the pre-flight verification step. List the files-to-touch (Section 2 + 3 above) to founder before writing code.
- Read master Section 25 (wire map) before grepping for files.
- Make 8-12 small commits, each scoped to one resolver / one extension / one test file:
  1. `sampleSizeGates.js` + tests
  2. `marginTierBracket.js` + tests
  3. `computeFunnelBandSpread.js` + tests
  4. `resolveL1Benchmarks.js` + tests
  5. `resolveL2Benchmarks.js` + tests
  6. `pastCampaignBlending.js` extension (`blendPastMetric`) + tests
  7. `resolveBenchmarks.js` extension (L1/L2 prepend, audience_role/margin_tier dimensions, funnel-stage rate reads) + tests (including pre-existing-failure resolution)
  8. `buildExpectedFunnelBands.js` rewrite (real spread, per-ad-set variant) + test updates
  9. `aggregate-benchmarks/route.js` extension + tests
  10. `benchmarks/resolve/route.js` extension + `useResolvedBenchmarks.js` extension + tests
  11. `backfillBrandLearningSignals.js` + tests + `@deprecated` JSDoc markers on `buildBrandKit.js` and `schema.js`
  12. Master doc Change Log entry
- Every new constant gets a `// Source: ... | confidence: HIGH/MEDIUM/LOW` comment.
- Every new module ≤ 80 LOC per `CLAUDE.md`.
- Hand v4 unchanged. Hand the analyzer unchanged. Hand the diagnostic tree unchanged (Phase F territory).
- Stop and confirm if a new table feels needed (zero in Phase E).
- Stop and confirm if a new column feels needed (zero in Phase E).
- Stop and confirm if `evaluateCheckpoints.js` or any analyzer file feels relevant (Phase F territory).
- Stop and confirm if any LLM call site feels needed (Phase E ships zero).
- After the build, append a Change Log entry to `BLOT-V5-ARCHITECTURE.md` describing the Phase E landing date, any deviations, and explicit confirmation that Phase B's wireframe spread has been replaced.
- Not push to remote.

---

## End of Phase E spec.
