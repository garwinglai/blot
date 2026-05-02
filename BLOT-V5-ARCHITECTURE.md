# Blot v5 Architecture — Living Source of Truth

**Status:** v1 design locked, build not started
**Last major update:** 2026-04-29 (initial doc, capturing full design conversation)
**Owner:** Garwing (founder)

---

## How to use this document

This is the source of truth for the v5 architecture. Every claim here is locked unless changed via the Change Log below. Sessions building or amending v5 must follow this protocol:

1. **Read this doc fully before acting.** No assumptions. No filling in gaps from training data.
2. **Treat locked decisions as binding.** Deviations require explicit Change Log entry + user approval.
3. **The doc body shows CURRENT state only.** History lives in the Change Log section.
4. **Confidence labels are inline.** Where a decision is LOW or MEDIUM confidence, the doc says so.
5. **Phase specs derive from this doc.** Phase specs are smaller, scope-limited; this is the architecture they implement.
6. **Read `CLAUDE.md` at repo root for project-wide rules** (file size limits, component folder structure, no business logic in client components, plain language, design philosophy). This doc does not duplicate those — they're binding alongside this doc.

When you (Claude session) finish a phase or make architectural changes, update the doc body to reflect the new state AND append to the Change Log explaining what changed and why. Never silently rewrite a section.

---

## Session start checklist

Every session that opens to build or amend v5 follows this pre-flight before any work:

1. Read `MEMORY.md` for project pointers
2. Read this doc (`BLOT-V5-ARCHITECTURE.md`) in full
3. Read the relevant phase spec if working on a phase build
4. Read the Change Log section of this doc to understand what's current
5. Read recent git commits for any work since the doc was last updated
6. Confirm understanding back to the user before taking architectural actions

Skip this and the build drifts. Non-negotiable.

---

## Change Log

| Date | Change | Reason | Section affected |
|---|---|---|---|
| 2026-04-29 | Initial doc captured from full design conversation. v5 design locked, build not started. | First version. | All sections |
| 2026-04-29 | Added Section 25 (existing-file wire map) and Section 26 (anti-patterns to avoid). Added CLAUDE.md reference at top. Updated build session prompt with pre-flight verification step + stop signals. | Prevent build sessions from creating parallel pipelines instead of extending existing wiring. | Sections 25, 26, How-to-use, build-prompt template |
| 2026-04-29 | Clarified "no new tables" anti-pattern wording — explicitly names the 2 allowed new tables (`pixel_health_snapshots`, `folklore_validation_log`) and clarifies that beyond those, new tables are anti-pattern. | Original wording was ambiguous and contradicted Section 19's two locked new tables. | Section 26 |
| 2026-04-29 | Phase A landed: all v5 schema substrate migrations applied. 9 migration files in `supabase/migrations/` (prefix `20260429_v5_*`); spec at `BLOT-V5-PHASE-A-SPEC.md`. No spec deviations. Verified live: all column adds, CHECK extensions (lifecycle_actions 30-type, diagnosis_results 8-status, plan_checkpoints 5-status), `campaign_health_scores` UNIQUE drop, both new tables (`pixel_health_snapshots`, `folklore_validation_log`) created with RLS. Zero JS changes; lint clean (16 pre-existing warnings, 0 errors); test suite has 3 pre-existing failures in `resolveBenchmarks.test.js` (`industry_external` vs `industry_objective` source label) — confirmed pre-existing on `a3e866c`, not Phase A regression. | Phase A complete per spec deliverable checklist. | Section 19 (status), Section 22 (build phasing) |
| 2026-04-30 | Phase B landed: skeleton v5 plan generation. Spec at `BLOT-V5-PHASE-B-SPEC.md`. New v5 builders under `src/lib/ads/plan/v5/` (8 builders + 2 constants modules), wired into existing `prefillPlanFields.js` (additive — v4 path untouched). LLM tool `proposePlanDocument` narrowed for v5: only `hypothesis_bet` + optional `restraint_reasons[]`; numeric-leak Zod guard hard-fails any LLM attempt to smuggle CPA/$/% values. v5 fields persist into `plan_data` JSONB plus the 5 top-level columns landed in Phase A. Pre-push angle backfill (master Section 8 step 3) wired into `app/api/plans/[id]/push/route.js` for v5 plans (freezes `angles_under_test` + `hooks_under_test`, increments `plan_data.version`, appends `angle_backfill_pre_push` audit log entry). 56 new unit tests for the v5 builders + 9 new integration tests for v5 prefill shape; 866/870 total tests green (3 pre-existing `resolveBenchmarks` failures unchanged). Lint: 0 errors, 16 warnings (same baseline). **Spec deviations:** (1) pre-push backfill landed in `app/api/plans/[id]/push/route.js` (the actual orchestrator) instead of `src/services/meta/campaigns/write.js` (which is a dumb executor) — flagged at pre-flight, founder confirmed "go". (2) v5 field assembly composed at the `prefillPlanFields.js` orchestrator level via a `buildV5Fields` helper rather than inside `buildSalesPlan.js` — `buildSalesPlan.js` stays focused on the v4 `{campaign, ad_sets, economics, audit}` fragment it already produces; v5 fields (hypothesis, test_structure, audience.ad_sets, branch_points, ownership, restraint, etc.) span concerns outside `buildSalesPlan` and would have either bloated it past the 80-LOC cap or duplicated prefill logic. The wire-map intent ("compose, don't parallel-pipeline") is satisfied. | Phase B complete per spec deliverable checklist. | Sections 3, 8, 16, 22 (build phasing) |
| 2026-04-30 | Phase D addendum: Risk #8 field-validity fix. Local cron run revealed Meta API rejects two of the field names master §18 originally listed: `video_3_sec_watched_actions` is **not** a top-level insight field (3-sec views live inside `actions[]` as `action_type=video_view`); `video_p95_watched_actions` is not exposed by Meta at all (only p25/p50/p75/p100). Defensive handling per master §24 Risk #8: removed both from `INSIGHTS_FIELDS` / `AD_INSIGHTS_FIELDS` / `VIDEO_METRICS`, dropped the matching raw-array exposure from `transformInsightsData`. `transformMetrics.v5FunnelColumns` now sources `video_3_sec_watched` from `extractActionValue(actions, ACTION_TYPES.VIDEO_VIEW)` and locks `video_p95_watched` at 0 (Phase F's `unmeasured` logic per master §17 takes over). 43/43 Phase D tests green after fix; cron succeeded end-to-end against real Meta accounts (act_536859234663026, act_1100910305500762). **Master §18 schema-additions list is technically still accurate** (the columns exist per Phase A migration, just one stays at 0 for v1) — no source-of-truth edit needed beyond this Change Log entry. | Meta API field availability discrepancy with master §18 wording. | Section 18 (field source clarified), Section 24 Risk #8 (mitigation in action) |
| 2026-04-30 | Phase D landed: Meta API + sync extensions. Spec at `BLOT-V5-PHASE-D-SPEC.md`. Three Meta insight field lists extended (`campaigns/fields.js` `INSIGHTS_FIELDS`, `ads/fields.js` `AD_INSIGHTS_FIELDS`, `insights.js` `VIDEO_METRICS` + `LINK_METRICS`) to request 7 new fields each (`video_3_sec_watched_actions`, `video_thruplay_watched_actions`, `video_p25/50/75/95_watched_actions`, `unique_outbound_clicks`); `outbound_clicks` already pulled. `transformInsightsData()` flattens 5 new raw arrays. `transformCampaign` exposes `video3SecWatched`, `videoThruplayWatched`, `videoP95Watched`, `uniqueOutboundClicks`. `transformMetrics.js` adds `v5FunnelColumns()` helper that sums Meta arrays into the 8 v5 columns landed in Phase A; spread into both `transformCoreRow` and `transformFunnelRow` outputs so daily cron now populates `campaign_metrics_daily` + `campaign_funnel_daily` v5 columns on every tick. Static creatives + missing video signals → 0 (matches Phase A `INTEGER DEFAULT 0` contract; never null). New `pixelHealth/fetchSnapshot.js` (67 LOC) pulls per-pixel `last_fired_time` + per-event counts via existing `getPixelEventStats`; EMQ + CAPI fields written as `null` per event (Section 17/23 deferral — real Meta pixel diagnostic API is v1.1+). New `syncPixelHealth.js` (68 LOC) lists active pixels per user, fetches snapshots, upserts to `pixel_health_snapshots` keyed `(user_id, pixel_id, snapshot_date)`. New `app/api/cron/sync-pixel-health/route.js` (52 LOC) mirrors `sync-metrics` cron shape. `vercel.json` gets a 4th cron entry: `0 5 * * 1` (Mondays 05:00 UTC, 1h before daily sync-metrics). Two pure read-time helpers ship orphaned for Phase F: `computeSpendShare.js` (3-day rolling Meta-starvation pct per `kill_signal` branch — master §10/§18) and `computePerAngleRollup.js` (read-time JOIN of `campaign_funnel_daily` ⋈ `creative_experiments` by `ad_id` → `byAngle` Map summing all 8 v5 funnel metrics). Both verified unimported in v1 production code (`grep` clean). 36 new tests across 5 new test files; 16 existing transforms tests extended to cover v5 columns + static + missing fields. 930/934 tests green (3 pre-existing `resolveBenchmarks` failures unchanged + 1 skipped). Lint: 0 errors, 16 warnings (same baseline). `fetchCampaignData.js` got a JSDoc-only documentary edit clarifying the master §25 wire-map filename discrepancy (`fetchCampaignHealthData.js` exists separately and reads aggregated tables, not v5 columns). **Spec deviations:** (1) `computePerAngleRollup` ships angle-only with empty `byHook` Map. `creative_experiments` has `angle_id` but no stable `hook_id` — hooks live as JSONB array on the row + per-ad `generated_ads.hookText` strings. Hook bucketing requires a different join path that the analyzer (Phase F) will own when it knows the hook source-of-truth; founder confirmed pre-flight. (2) Wire-map names `fetchCampaignHealthData.js` for the metrics reader; the actual metrics reader is `fetchCampaignData.js` and both files coexist with different roles. Edited `fetchCampaignData.js` (JSDoc only) since `select("*")` already picks up the new columns; `fetchCampaignHealthData.js` reads aggregated tables and was untouched. Founder confirmed pre-flight. | Phase D complete per spec deliverable checklist. | Sections 18, 19, 22 (build phasing), 25 (wire map) |
| 2026-04-30 | Phase C landed: UI scaffolding rendering skeleton plan. Spec at `BLOT-V5-PHASE-C-SPEC.md`. View-model layer extended (`buildV5ViewModel` + `isV5Plan` in `planViewModel.js`; `dashboard.v5` + `dashboard.isV5` exposed by `usePlanDashboardData.js`). 14 new presentational sub-components under `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/` (PlanBriefV5, V5DetailsTab, V5FunnelTable, FunnelBandRow, BandSourceDrillIn, ConfidenceLabel, BetLine, TestStructureSummary, AudienceAdSetCard, BranchPointsList, OwnershipCard, RestraintList, PlaybookVersionsList, SourceInputsSnapshotCard, FindingsQueueEmpty) all under the 80-LOC budget. v4 components (PlanBrief, FunnelChart, VerdictCard, StatsPanels, StrategyParagraph, AudienceGroups, AdvancedDetails) gained optional `v5` / `v5Bands` / `v5AdSets` / `bet` props branching on `dashboard.isV5`; v4 path runs unchanged when v5 prop absent. PlanBrief grew by 1 LOC (195→196); FunnelChart by 7 LOC (111→118); AdvancedDetails by 8 LOC (546→554). `severity.js` pure stage classifier with full tier-boundary tests written but unwired (FunnelBandRow always passes `observed_pct: null` per spec — Phase D-F wires real observed metrics). `@deprecated since 5.0` JSDoc added to `Timeline.jsx`, `MonitoringSection.jsx`, and the `SAMPLE_HISTORY` stub in `AdvancedDetails.jsx` (no behavior change; Phase F rewires). 18 severity tests + 12 v5 view-model tests + 3 v4/v5 co-presence tests added; 898/902 tests green (3 pre-existing `resolveBenchmarks` failures unchanged + 1 skipped). Lint: 0 errors, 16 warnings (same baseline). No spec deviations. | Phase C complete per spec deliverable checklist. | Sections 20 (UI surfaces), 22 (build phasing), 25 (wire map) |
| 2026-05-01 | Phase F landed (in-progress): analyzer + diagnostic tree + per-ad findings + diagnostic services + LLM call sites + checkpoint recompute + folklore cron + UI components. Spec at `BLOT-V5-PHASE-F-SPEC.md`. Tracer-bullet sequence shipped first (`hook_failure` end-to-end: branch → analyzer wiring → finding persistence → recommendation row → re-evaluation cadence → UI severity → folklore log eligibility), validated via opt-in synthetic probe (`v5f_3cb8dd7079fdf644` fired with correct Meta-safe-zone recommendations). Then breadth: all 11 branches + findConflicts + applyLikelyConsequence + per-ad findings (fatigue, meta_starvation, quality_ranking) + 8 diagnostic services (D1 pixelHealthDerived, D2 urlAvailability, D3 pageSpeed, D4 mobileDesktopSplit, pdpAvailability, checkoutAvailability, inventoryCheck, diagnosticCache) + 6 LLM call sites (sites 3-8 with sharedGuards + cannedFallbacks + runLlmDiagnostic helper). recordV5Outcome rewrites the legacy 72h hardcoded constant to read action-type-table windows + funnel-stage-aware verdict + previousOutcomes feedback into the analyzer's next tick. recomputePlanCheckpoints handles Class A timeline reshapes (Class B/C deferred — additional trigger plumbing not yet wired). folkloreValidator + weekly cron route ship; vercel.json gets the 5th cron entry. UI: FindingsQueue + FindingCard + PerAdFindingsPanel + ConflictCard + PlanInputDriftBanner + manual analyzer API route + useV5Analyzer hook + 3 synthetic injection modes (hook_failure, per_ad_signals, conflict_demo) for deterministic UI testing without a live campaign. **Spec deviations:** (1) Stable-ID dedup uses existing `rule_key TEXT` column with `v5f_…` prefix instead of new columns — Option A chosen at the spec stop-signal point to avoid a schema migration; regression_of + rule_confidence_at_fire stash in `signal_data` JSONB. Existing `idx_dr_pending UNIQUE(user_id, campaign_id, rule_key) WHERE status='pending'` provides dedup natively. (2) Folklore cron slot is `0 8 * * 1` instead of master spec's `0 6 * * 1` — sync-metrics owns `0 6 * * *` daily, would have collided. (3) scaleSignal branch uses `evaluateScaleReadiness` from playbook with corrected param names (`hasDeliveryIssues`, `lastScaledAt`) and result key (`canScale` not `ready`) — bug found during test wiring, fixed in the same commit. (4) buildDiagnosticServices factory exists in src/services/diagnostics/index.js but isn't used by runForPlan — analyzer is sync, so prefetchDiagnostics resolves D1-D4 to values before invoking the analyzer (factory still useful for future sync-LLM call sites). (5) Class B (auto-resolved finding regime change) and Class C (pixel reconnect / plan regen / optimization-event change) checkpoint recomputes deferred — Class A covers the highest-volume case and additional trigger plumbing not yet wired. (6) Per master §16, LLM site validation `assertCitationPresent` checks for citation tokens (observed/band/input/etc.) or `[N]` markdown citations — substring match accepted as a v1 heuristic; stricter parse deferred. **Still TODO in Phase F before full spec satisfaction:** PlanRegenerationReview UI + analyzer-pause-during-confirmation, V5FunnelTable live observed_pct wiring (Phase C ships unwired), MonitoringSection timeline live wiring against plan_checkpoints, AdvancedDetails audit_log live read (vs SAMPLE_HISTORY stub), usePlanDashboardData v5 extension (analyzerSnapshot + findings[] + recommendations[] + conflicts[] surfacing), end-to-end v5 + v4 cron-tick integration tests, detected_user_action flag for Meta-detected manual edits. Tests: 416/416 green across analysis/v5 + diagnostics + lib/ai/diagnostics/v5; lint 0 errors / 16 warnings (Phase A baseline). | Phase F build session ongoing — major locked sections complete, remaining items isolated to UI live-wiring + cron-tick integration tests. | Sections 4, 10, 11, 12, 13, 14, 15, 16, 17, 18, 21, 22 (build phasing) |
| 2026-05-01 | Phase F follow-up: TODO list from the in-progress entry above is now closed. **PlanRegenerationReview UI** ships as inline expansion from `PlanInputDriftBanner` with diff view + Confirm/Revert buttons (analyzer-pause-during-confirmation deferred — banner suppression on `regenerate_plan` action gates re-firing without analyzer-side flag). **V5FunnelTable live observed_pct** now consumes `campaign_funnel_states` from the analyzer snapshot via a new `funnelStates` prop threaded `FunnelChart → V5FunnelTable → FunnelBandRow`; severity drives row border color (warn=apricot, critical=plum); `useV5AnalyzerSnapshot` reshapes diagnosis_results rows + computes funnel states cheaply on the GET path. **MonitoringSection live timeline**: new `V5Timeline.jsx` component reads `plan_checkpoints` (past/scheduled/superseded) via `usePlanCheckpoints`; `MonitoringSection` branches on `isV5 + metaCampaignId` between V5Timeline and the legacy hardcoded Timeline. **AdvancedDetails audit_log live read** replaces SAMPLE_HISTORY stub: new ACTOR_OF_TYPE map + relativeTime + describeEntry helpers render real `plan.audit_log` entries with proper actor (Blot vs You) labeling; falls back to single "plan_generated" entry when log is empty. **usePlanDashboardData v5 extension** lands as `useV5AnalyzerSnapshot` SWR hook (analyzerSnapshot + findings[] + per_ad_findings[] + recommendations[] + conflicts[] + campaignFunnelStates) reused by FindingsQueue and PlanBriefV5 via SWR dedup (no double fetch). **End-to-end cron-tick integration tests**: `cronTickRouting.test.js` (5 cases) locks in v5 → `runV5AnalyzerForPlan` and v4 → legacy `evaluateContingencies` routing under master §11/§23, including launch_date-less variants for both. **detected_user_action flag**: new `recordDetectedUserAction` helper writes a lifecycle_actions row when Meta sync detects a manual status flip; borrows the cadence + suppress_findings_on of the inferred action equivalent (live→paused = pause_campaign terminal, paused→live = unpause_campaign 1/3 days), falls back to catch-all 3/7 cadence for unknown transitions; wired into `processUser.js` next to the existing notification creation, soft-failing per cron-loop convention; pre-existing analyzer suppression gate (analyzer.js:36) consumes the row shape unchanged. Tests: 431/431 green across analysis + diagnostics + lib/ai/diagnostics; lint 0 errors / 16 warnings (Phase A baseline). | Phase F now feature-complete per master spec §11/§13/§14/§15 except for the documented Class B/C checkpoint recompute deferrals. | Sections 4, 11, 14, 15, 20 (UI surfaces), 22 (build phasing), 25 (wire map) |
| 2026-05-01 | **`margin_tier` dimension removed from `platform_benchmarks`** (post-Phase F audit). Phase A added `margin_tier` as an L3/L4 bucket dim on the assumption that more dimensions = better matching. The 2026 funnel-benchmarks research established that **none** of the metrics this table aggregates depend on the seller's margin: CPM/CTR/CVR/LPV/ATC/Purchase rates are buyer-behavior + Meta-delivery driven. Margin is a decision-input (verdict math, learning floor scaling) — not a benchmark dimension. Including it pointlessly partitioned data 3-way per industry × other-dims, starving L3 sample sizes and pushing more plans to lower-confidence waterfall layers. Migration `20260501_v5_remove_margin_tier_dim.sql` drops the 11-col unique constraint and the column; new 10-col `platform_benchmarks_v5_bucket_key` covers (ad_platform, industry, product_type, aov_bracket, daily_budget_bracket, objective, optimization_event, geo_region, audience_role, period). All 5 callsites updated: `aggregate-benchmarks/route.js`, `resolveBenchmarks.js`, `/api/benchmarks/resolve` route, `useResolvedBenchmarks` hook, `marginTierBracket.js` helper deleted (no remaining consumers). Tests in 3 files updated. | Mis-specified bucket dimension. Margin doesn't affect Meta delivery — only the seller's economics. Surfacing via verdict math + learning-floor scaling already covers the legitimate use cases. | Sections 6, 7, 19, 25 |
| 2026-04-30 | Phase E landed: 7-layer waterfall + per-stage bands computation. Spec at `BLOT-V5-PHASE-E-SPEC.md`. Five new pure modules under `src/lib/ads/business/` (`sampleSizeGates.js` — master §6 CI floor table verbatim; `marginTierBracket.js` — HIGH/MID/LOW per §7; `computeFunnelBandSpread.js` — p25/p75 → band with synthetic ±15% fallback; `resolveL1Benchmarks.js` — this product, this account; `resolveL2Benchmarks.js` — this brand, brand-driven metrics only). `pastCampaignBlending.js` extended with `blendPastMetric` for multi-metric Bayesian blending (cost vs rate metrics dampen in opposite directions per §6); legacy `blendPastCPA` signature unchanged. `resolveBenchmarks.js` rewritten as 7-layer dispatcher prepending L1→L2 ahead of legacy L3-L7; adds `audience_role` + `margin_tier` dims to platform_benchmarks lookups; surfaces structured `layer`, `layerName`, `perMetric { point, p25, p75 }`, `dataVolume`, `attributionText` per §6 verbatim wording; legacy return shape stays superset-compatible. `buildExpectedFunnelBands.js` rewritten — Phase B's wireframe `SPREAD = 0.2` envelope replaced with real per-metric payload from waterfall; per-ad-set variant via optional `audienceRole` arg; LPV/ATC fall through to L7 funnel playbook only when waterfall lacks rate data. `aggregate-benchmarks/route.js` extended to derive + write `audience_role` (from `plan_data.audience.ad_sets[0].role`, default `'all'`) and `margin_tier` (from `business_profiles.profit_margin_percent`); v5 funnel-stage rate columns ship NULL pending Phase F's stage-level count surfacing. `/api/benchmarks/resolve` route + `useResolvedBenchmarks` hook accept optional `productId`/`audienceRole`/`marginTier` params and surface v5 layer/dataVolume/attribution in `meta`. `branding.learning_signals` deprecated via `@deprecated since 5.0` JSDoc at three sites (`buildBrandKit.js` x2, `schema.js`); column kept per master §19 (removal in v5.1). New `src/services/benchmarks/backfillBrandLearningSignals.js` one-shot helper for v4→v5 transition (manual invocation only). 122 new tests across 9 new test files; 3 pre-existing `resolveBenchmarks.test.js` failures resolved (test expectations were stale; code already returned the §6-correct `industry_objective` source label). 1045/1046 tests green (1 skipped, 0 failures, 0 pre-existing unresolved). Lint: 0 errors, 16 warnings (same baseline). **Spec deviations:** (1) Pre-existing schema/code mismatch in `aggregate-benchmarks/route.js` discovered at pre-flight: `platform_benchmarks.business_type NOT NULL` was never written by the aggregator, and the existing 9-col `onConflict` string didn't match any unique constraint, meaning the aggregator likely never wrote rows successfully. Founder approved Option A (smallest fix): added migration `20260430_v5_platform_benchmarks_unique_constraint.sql` that drops `NOT NULL` on `business_type` (column unread by all application code, verified via grep), drops the original 10-col unique, adds new 11-col `platform_benchmarks_v5_bucket_key` including `audience_role` + `margin_tier`. Phase E spec §5 ("no schema migrations") deviated; deviation bounded to this constraint repair only. (2) v5 funnel-stage rate columns (`median_lpv_rate_pct` etc.) ship NULL from the aggregator. `campaign_metrics_daily` does not store LPV/ATC scalar counts — they live in Meta `actions` arrays. Schema columns themselves are in place from Phase A; aggregator-side population deferred to Phase F when the analyzer pipeline surfaces stage-level counts at campaign-day grain. Spec §6 aggregator integration smoke updated accordingly. (3) `useResolvedBenchmarks.test.js` (originally jsdom-rendered hook test) replaced with `/api/benchmarks/resolve` route test — adding `jsdom` + `@testing-library/react` would have violated the no-new-libraries rule. The hook is a thin SWR pass-through; route test exercises the v5 surface end-to-end. (4) Two extended files (`pastCampaignBlending.js` 94→157 LOC; `resolveBenchmarks.js` 336→434 LOC) grew past CLAUDE.md's 80-LOC soft cap. Master §25 wire map "extend, don't parallel" rule wins — splitting tightly-coupled matrix/dispatcher logic would create the parallel-pipeline anti-pattern §26 forbids. New modules created in this phase all stay ≤80 LOC. | Phase E complete per spec deliverable checklist (with deviations 1-4 documented above). | Sections 6, 7, 19 (deprecation), 22 (build phasing), 25 (wire map) |

---

## Table of contents

1. Vision and scope
2. Core architecture: case-vs-law split
3. Plan schema (v5 plan_data)
4. Source inputs snapshot + drift detection
5. Funnel taxonomy (SALES + ecom_dtc)
6. 7-layer benchmark waterfall
7. Per-stage funnel-band computation
8. Test structure and multi-angle
9. Audience structure
10. Branch points and diagnostic tree
11. Analyzer contract
12. Findings, recommendations, and lifecycle
13. Conflict findings
14. Plan checkpoints (dynamic timeline)
15. User actions and re-evaluation cadence
16. LLM judgment surface
17. Diagnostic services
18. Meta API integration
19. Schema additions and migrations
20. UI surfaces
21. Telemetry and folklore validation
22. Build phasing
23. Locked vs deferred scope
24. Open architectural risks
25. Existing-file wire map (READ BEFORE BUILDING)
26. Anti-patterns to avoid

---

## 1. Vision and scope

**What v5 is:** the unification of plan generation, campaign monitoring, and recommendation surfaces into one living-document system. The plan is a frozen contract approved by the user; playbooks are versioned global law; the analyzer reads both to produce findings, recommendations, and conflict surfacing.

**v1 scope:**
- Objective: SALES (only)
- Business model: ecom_dtc (only)
- Funnel taxonomy: ecom_dtc_v1 (impression → hook → click → LPV → ATC → purchase for video; impression → click → LPV → ATC → purchase for static)
- Multi-angle structure default Option A; Option B unlock at 3× learning floor budget
- LEADS, APP, TRAFFIC, AWARENESS, ENGAGEMENT objectives stay `coming_soon`
- Other business models (creator, saas, service, nonprofit) deferred to v2

**Non-negotiable principles:**
- Human-in-the-loop. Blot never executes autonomously. Every action requires user approval.
- Honest UI. Confidence labels visible everywhere. Folklore-grade thresholds disclosed.
- Plain language over jargon (per Blot CLAUDE.md design philosophy).
- Extend existing patterns over inventing new ones.
- No new libraries without approval.
- Deterministic over AI: math, structure, and decisions deterministic; LLM only for cosmetic copy and structured judgment under guardrails.

---

## 2. Core architecture: case-vs-law split

**The plan is the case** (specific to this campaign, frozen at approval, versioned per plan).
**The playbooks are the law** (general, evolves over time, versioned globally).
**The analyzer is the judge** (applies law to case, produces findings).

What's frozen on the plan:
- Hypothesis (target CPA band, expected funnel bands, profitability verdict)
- Test structure (ad set count, ad count, angles, hooks, significance thresholds)
- Audience structure
- Branch points (named playbook references)
- Ownership declarations
- Restraint declarations
- Source inputs snapshot
- Pinned playbook versions

What lives in playbooks (versioned globally, evolves):
- Funnel taxonomy definitions
- Benchmark resolution logic
- Diagnostic tree branch logic
- Kill/scale thresholds
- Fix-lever escalation orders
- Action-type re-evaluation cadences

**Playbook version pinning:** every plan stores `playbook_versions` snapshot at approval. Analyzer loads playbooks at the pinned version, never the latest. Strategy A: keep all playbook versions indefinitely (no sunsetting in v1).

User-initiated re-issue (regenerate plan) is the only way a plan adopts new playbook versions. Never auto-applied.

---

## 3. Plan schema (v5 plan_data)

**plan_data is JSONB on `campaign_plans` row, additive to v4 (not replacement).** v4 fields stay for backward compat.

**v5 top-level columns on `campaign_plans` (promoted from JSONB for queryability):**
- `playbook_versions` JSONB
- `funnel_taxonomy_id` text
- `source_industry` text
- `source_sub_niche` text
- `source_business_model` text

**v5 fields inside plan_data JSONB:**

```jsonc
{
  "plan_version": "5.0",
  "version": 1,
  "objective": "OUTCOME_SALES",
  "business_model": "ecom_dtc",
  "funnel_taxonomy_id": "ecom_dtc_v1",
  "constraint_regime": "STANDARD" | "SPECIAL_AD_CATEGORY",

  "playbook_versions": {
    "funnelTaxonomy": "v1",
    "diagnosticTree": "v1",
    "killScale": "v1",
    "fatigue": "v1",
    "profitability": "v3",
    "benchmarks_data": "2026-04-29"
  },

  "source_inputs_snapshot": {
    "industry": "...",
    "sub_niche": null,
    "business_model": "ecom_dtc",
    "aov_cents": 0,
    "margin_percent": 0,
    "pixel_id": "...",
    "geo": { "countries": [], "states": [] },
    "snapshot_at": "ISO timestamp"
  },

  "hypothesis": {
    "bet": "<LLM-generated one-liner>",
    "target_cpa_band": {
      "low_cents": 0, "high_cents": 0, "point_estimate_cents": 0,
      "source": { "layer": "L1", "layer_name": "this_product_history", "attribution_text": "...", "evidence_link": "..." },
      "confidence": "high" | "moderate" | "low",
      "data_volume": { "campaigns": 0, "events": 0 }
    },
    "expected_funnel_bands": [
      {
        "stage": "hook" | "click" | "lpv" | "atc" | "purchase",
        "low_pct": 0, "high_pct": 0,
        "source": { "layer": "...", "layer_name": "...", "attribution_text": "...", "evidence_link": "..." },
        "confidence": "high" | "moderate" | "low",
        "data_volume": {},
        "requires": ["pixel_installed", "pixel_emq_purchase_>=6", ...]
      }
    ],
    "profitability_verdict": {
      "state": "strong" | "tight" | "weak",
      "expected_roas": 0, "break_even_roas": 0, "gap_pct": 0,
      "reasoning": "...",
      "alternatives": [
        { "lever": "raise_price" | "raise_margin" | "improve_ctr", ... }
      ]
    },
    "expected_unit_economics": {
      "aov_cents": 0, "margin_percent": 0, "gross_per_sale_cents": 0,
      "target_cpa_cents": 0, "expected_profit_per_sale_cents": 0,
      "ltv_cents": null, "ltv_to_cac_ratio": null,
      "cohort_data_available": false
    }
  },

  "test_structure": {
    "structure_option": "A_multi_ad_single_adset" | "B_multi_adset_within_asc",
    "campaign_count": 1,
    "ad_set_count": 1 | 2,
    "ad_count": 0,
    "angles_planned": 0,
    "angles_under_test": [
      { "angle_id": "...", "ads_assigned": 0, "hypothesis": "...", "source": "...", "confidence": "..." }
    ],
    "hooks_under_test": [
      { "hook_id": "...", "attached_to_angle": "...", "creative_id": "..." }
    ],
    "significance_thresholds": { "p_value_max": 0.05, "min_outperformance_pct": 15, "min_impressions_per_variant": 500, "min_conversions_per_variant": 25 },
    "minimum_data_window": { "min_days_before_evaluation": 3, "force_decision_at_day": 5, "min_events_for_winner_call": 25 }
  },

  "audience": {
    "ad_sets": [
      {
        "ad_set_id_local": "...",
        "role": "prospecting" | "retention",
        "budget_split_pct": 100,
        "expected_funnel_bands": [...],
        "targeting": {
          "geo": {}, "age_range": { "min": 18, "max": 65 },
          "advantage_plus_audience": true,
          "lookalike_signal": { "enabled": true, "from": "past_customers", "size_pct": 1 },
          "exclusions": ["past_customers"]
        },
        "optimization_event": "PURCHASE",
        "optimization_event_source": "computeOptimizationEventCascade"
      }
    ]
  },

  "branch_points": [
    { "branch_id": "...", "trigger_rule": "...", "playbook_ref": "...", "alternatives": [], "deterministic_diagnostics": [], "user_action": "..." }
  ],

  "ownership": {
    "blot_recommends_proactively": ["budget_scale_within_20pct", "add_creative_to_existing_adset", "pause_underperforming_ad", "regenerate_plan_on_input_drift"],
    "user_initiates_only": ["change_offer", "edit_audience", "change_landing_page", "raise_price", "raise_margin", "budget_change_over_20pct"]
  },

  "restraint": [
    { "not_doing": "...", "reason": "...", "revisit_at": {} }
  ],

  // v4 backward-compat fields (unchanged)
  "campaign": {}, "ad_sets_v4": [], "economics": {}, "cohort": {}, "product": {}, "audit": {}
}
```

**Notes:**
- `predictions` field deprecated. Single source of truth in `hypothesis.profitability_verdict`.
- `expected_funnel_bands` source field is structured object (layer, layer_name, attribution_text, evidence_link).
- Per-ad-set `expected_funnel_bands` exist when ad_set_count > 1 (prospecting + retention have different bands).

---

## 4. Source inputs snapshot + drift detection

**`source_inputs_snapshot` is frozen at plan approval.** Captures: industry, sub_niche, business_model, aov_cents, margin_percent, pixel_id, geo, snapshot timestamp.

**Drift detection:** every analyzer tick compares `source_inputs_snapshot` against current brandKit / product / pixel. If any field has changed, emit `input_drift` finding.

**Same architecture covers:** industry change, sub-niche change, AOV/margin override change, pixel reconnection. Differentiated by `rule_id` and `affected_dimensions`.

**v1 covers user-initiated changes only.** Blot-detected industry mismatch (from observed performance signals) deferred to v1.1.

**Regeneration flow:**
1. User clicks "Re-analyze with [new value]" in PlanInputDriftBanner
2. Server snapshots current plan_data into `audit_log[].prior_snapshot`
3. Re-runs prefillPlanFields with new inputs
4. version counter increments (N → N+1)
5. plan marked `awaiting_user_confirmation: true`
6. **Analyzer pauses during confirmation window**
7. User confirms → audit entry, awaiting_user_confirmation cleared, analyzer resumes against new bands
8. User reverts → plan_data restored from prior_snapshot, version increments to N+2 (revert is forward)

**PlanRegenerationReview UI** shows structural diff (target CPA shift, band shifts, audience changes, constraint regime changes, audit trail).

---

## 5. Funnel taxonomy (SALES + ecom_dtc)

**Video creatives — 6 stages:**
Impression → Hook (3-sec view) → Click (outbound) → LPV → ATC → Purchase

**Static creatives — 5 stages:**
Impression → Click (outbound) → LPV → ATC → Purchase

(Hook stage skipped for static in v1. No static-equivalent attention metric is research-backed.)

**Per-stage observability prerequisites (the `requires` declaration):**

| Stage | Prereqs |
|---|---|
| Impression | none |
| Hook (video only) | none (Meta-native delivery metric) |
| Click | none (outbound_click is Meta-native) |
| LPV | pixel installed + EMQ ≥ 4 on PageView |
| ATC | pixel + Shopify/Woo connected + EMQ ≥ 5 |
| Purchase | pixel + (ideally CAPI) + EMQ ≥ 6 |

**Three states per stage:** `pass` / `fail` / `insufficient_signal` (when prereqs fail).

**Mixed creative ad sets:** hook stage rolls up at ad-level only across video subset. When ad set is mixed, ad-set-level hook is `unmeasured` for the static portion.

---

## 6. 7-layer benchmark waterfall

Top = highest confidence. Falls through on insufficient data per gates below.

**L1: this product, this account.** Reads `products.calibrated_metrics` filtered to this product + `product_learnings` filtered to this product. Recency × volume gate from existing `pastCampaignBlending.js` matrix (≥1 campaign within 90d AND event count ≥ ±10% CI floor).

**L2: this brand, all products.** Brand-level fallback. Computed at read-time from `product_learnings` aggregate (no longer from `branding.learning_signals` — that column deprecated).
- **L2 only applies to brand-driven metrics: hook rate, CTR, CPM.**
- **Skip L2 entirely for product-driven metrics: CVR, ATC/LPV, Purchase/ATC.**

**L3: Blot platform exact bucket.** `platform_benchmarks` keyed on `industry × product_type × AOV_bracket × budget_bracket × objective × optimization_event × geo × audience_role` (10-col bucket key). Existing 10-campaign threshold. _Note: `margin_tier` was removed 2026-05-01 — every metric this table aggregates (CPM/CTR/CVR/LPV/ATC/Purchase rates) is buyer-behavior or Meta-delivery driven and is independent of the seller's margin. Including it pointlessly partitioned data and starved L3 sample sizes._

**L4: Blot platform relaxed bucket.** Progressive relaxation: drop geo → drop budget → drop AOV → drop optimization_event. Existing 5-campaign threshold.

**L5: Industry × objective curated 2025/26.** From `industryObjectiveBenchmarks.js`.

**L6: Industry pooled.** From `industryBenchmarks.js`.

**L7: Cross-industry medians.** From `benchmarks.js`.

**Sample-size requirements per metric (binomial CI math):**

| Metric | ±10% CI floor (SMB) | ±3% CI floor |
|---|---|---|
| Hook rate | 300 imp | 3000 imp |
| CTR | 500 imp | 5000 imp |
| LPV/click | 100 clicks | 1000 clicks |
| ATC/LPV | 50 LPVs | 500 LPVs |
| Purchase/ATC | 25 events | 200 events |

**Confidence labels propagated to plan:**
- L1/L2 → "Based on your 3 past campaigns for this product" (HIGH)
- L3 → "Based on 47 similar Blot campaigns" (HIGH)
- L4 → "Based on 12 similar Blot campaigns (relaxed match)" (MODERATE)
- L5 → "Based on industry-objective data (Triple Whale 2025)" (MODERATE)
- L7 → "Cross-industry baseline — limited confidence" (LOW)

---

## 7. Per-stage funnel-band computation

Each stage's band (low_pct, high_pct) computed from waterfall p25/p75 spread for that metric. Source attribution structured object includes layer + layer_name + attribution_text + evidence_link.

**Per-ad-set bands when ad_set_count > 1:**
- Prospecting bands: cold-audience values (higher CTR, lower CVR baseline)
- Retention bands: warm-audience values (lower CTR, higher CVR baseline)
- Waterfall extended with `audience_role` dimension

**`platform_benchmarks` schema additions for v5:**
- Funnel-stage rate columns: `median_lpv_rate_pct`, `p25/p75_lpv_rate_pct`, plus same for atc_per_lpv, purchase_per_atc
- `audience_role` text column (prospecting | retention | all)
- ~~`margin_tier` text column~~ — added Phase A, removed 2026-05-01 (see §6 note)

---

## 8. Test structure and multi-angle

**Option A — multi-ad single ad set (v1 default).** One ASC, one ad set, N ads each tagged with `angle_id`. Meta allocates spend across ads. Per-angle rollups computed at read-time by joining `campaign_funnel_daily` with `creative_experiments`.

**Option B — multi-ad-set within ASC.** Unlocked when daily budget ≥ 3× learning floor (`3 × target_cpa × 50 / 7`). Each ad set carries one angle. Higher control over angle budget allocation.

**Option C — multi-campaign.** Never. Don't build.

**Multi-ad-set unlock behavior:** automatic Option A default. Option B surfaced in `restraint[]` as "we're not doing parallel ad-set angle testing because [reason]; revisit at $X/day or override here." User overrides via explicit choice.

**Angle assembly flow:**
1. Plan declares `angles_planned: N` count at initial approval (no specific angles yet)
2. Creative generation phase picks specific angles based on full creative-batch context
3. **Before campaign push**, backfill: read committed angles + hooks from `creative_experiments`, write into `plan_data.test_structure.angles_under_test` and `hooks_under_test`, increment plan version
4. User reviews plan with actual creatives + angles, approves push
5. Analyzer reads finalized angles for per-angle attribution

Plan lifecycle: `draft → approved → images_pending → ready (creative-committed) → pushed`.

---

## 9. Audience structure

**`audience.ad_sets[]` array on plan. Frozen at approval, locked at push.**

**Prospecting ad set targeting:**
- Geo from intake
- Advantage+ Audience ON
- 1% lookalike of past customers as positive signal in `custom_audiences`
- Past customers in `excluded_custom_audiences`
- Age 18-65 default
- No interest targeting (committed to Advantage+ in 2026)

**Retention ad set targeting (only when cohort gates pass):**
- Direct-target past customers (custom audience)
- No exclusions
- Advantage+ Audience OFF (don't expand outside cohort)

**Cohort gates for retention ad set (existing `computeAdSetCount.js` logic):** cohort exists, ≥1000 customers, ≥25% repeat rate, ≥40% match rate when known, both ad sets independently clear 50-events/week threshold.

**Lookalikes:** keep current behavior (signal in custom_audiences, not as audience). Defer experimentation to v1.1.

**Constraint regime:** SPECIAL_AD_CATEGORY for industries triggering Meta's SAC. Strips lookalikes, forces Advantage+ Audience ON, clamps age 18-65. STANDARD regime is no-op.

---

## 10. Branch points and diagnostic tree

**11 branches (locked in v1):**

1. `input_drift` — source_inputs_snapshot diverged from current
2. `observability_failure` — pixel broken, EMQ collapsed, CAPI degraded
3. `delivery_failure` — no impressions, no spend, high CPM, ad rejected
4. `hook_failure` — impression → hook stage drop-off
5. `click_failure` — hook → click stage drop-off
6. `lp_failure` — click → LPV stage drop-off
7. `atc_failure` — LPV → ATC stage drop-off
8. `checkout_friction` — ATC → purchase stage drop-off
9. `scale_signal` — campaign profitable for N days, scale lever available
10. `kill_signal` — campaign unprofitable AND Meta has stopped investing
11. `conflict` — multiple branches firing with competing recommendations

**Branch evaluation order:**
- Branches 1-3 evaluated sequentially first (input drift > observability > delivery)
- **Branches 4-8 evaluated in PARALLEL.** Funnel chart always shows all stages. No upstream-suppresses-downstream behavior.
- Branches 9-10 evaluated last
- Branch 11 (conflict) detected when multiple of 9-10 + 4-8 fire

**Per-branch structure:**
- Trigger (deterministic)
- Deterministic diagnostics (specific to branch — see Diagnostic Services section)
- LLM-judgment surface (when needed)
- Recommended fix levers (deterministic mapping)
- Branch reference fields (branch_id, fired_at, trigger_rule, affected_stage, next_evaluation_in_hours, resolution_state)

**Kill_signal (revised from existing scalingDecisionPlaybook):**
- CPA > 2.0× target for 5+ days
- AND Meta starvation: ad's spend share < 5% of campaign over 3 days
- AND 1000+ impressions

The Meta-starvation requirement is the philosophical alignment with Advantage+ ("don't kill what Meta is investing in").

**Scale_signal (locked from existing playbook):**
- ROAS ≥ 1.5× break-even
- 3+ consecutive days
- Learning phase exited
- Frequency below 3.0
- 48h since last scale

**Likely_consequence_of:** when stage N is below band AND stage N-1 (upstream) is also below band, mark stage N's finding with `likely_consequence_of: [N-1]`. Deterministic logic.

---

## 11. Analyzer contract

**Pure function. Side effects (notifications, DB writes) happen in caller.**

```
analyze(input: {
  plan,
  observed: {
    window: { start_date, end_date, days_elapsed },
    aggregates: { spend, impressions, link_clicks, outbound_clicks, lpv, atc, ic, purchases, conversion_value },
    rates: { hook_rate, ctr, lpv_per_click, atc_per_lpv, ic_per_atc, purchase_per_ic, cpa_cents, roas },
    delivery: { effective_status, frequency, reach, days_with_spend },
    per_ad: [{ ad_id, spend_share, impressions, ... }],
    breakdowns: { mobile_vs_desktop, placement_category }
  },
  playbooks_at_version: { profitability, funnelBenchmarks, diagnosticTree, killScale, fatigue },
  diagnosticServices: { pixelHealth, pageSpeed, urlAvailability }
}) → AnalyzerResult
```

**AnalyzerResult shape:**

```
{
  campaign_id,
  plan_version,
  analyzed_at,
  data_window,

  campaign_funnel_states: [...],            // 5/6 stages aggregated across whole campaign
  ad_set_funnel_states: [...],              // per ad set when ad_set_count > 1
  ad_funnel_states: [...],                  // per ad with creative_type tagging

  health_state: {
    overall: "green" | "amber" | "red" | "insufficient_signal",
    funnel_states: [{ stage, state, expected_band, observed, source, confidence, severity, likely_consequence_of }],
    profitability_state: { state, expected_cpa_band, observed_cpa, gap_pct }
  },

  findings: [...],                          // primary actionable findings
  per_ad_findings: [...],                   // per-ad fatigue, Meta starvation, quality ranking
  cluster_findings: [...],                  // multi-stage holistic recommendations

  observability: {
    pixel_health, capi_status, emq_scores, stages_unmeasured, data_sufficiency
  }
}
```

**Analyzer = unified extension of existing `evaluateCheckpoints.js`. NOT a parallel new service.**

The existing 5 hardcoded contingency triggers (`cpa_above_150pct`, etc.) get replaced with the diagnostic tree.

**Full snapshot every tick** (state + findings + observability). Not deltas.

---

## 12. Findings, recommendations, and lifecycle

**Wired to existing tables (no parallel architecture):**
- `diagnosis_results` table = findings surface
- `lifecycle_actions` table = recommendation queue + user action audit
- `decision_log` table = closed-loop measurement
- `campaign_plans.audit_log` JSONB = plan structural history only
- `test_evaluations` = winner detection (informational in Option A)
- `campaign_health_scores` = top-line dashboard cache (converted to append-only with date)

**Schema extensions:**
- `diagnosis_results` status enum extended: `auto_resolved`, `auto_resolved_after_action`, `auto_resolved_with_new_reasoning`, `regressed`
- `lifecycle_actions` action_type enum extended from 8 → 22 types (see Action Types section below)
- `lifecycle_actions` adds 3 columns: `re_evaluation_schedule` JSONB, `suppression_until` timestamptz, `meta_learning_impact` text

**Finding lifecycle states:**
- `open` — analyzer fired, user has not actioned
- `user_actioned` — user took an action targeting this finding
- `auto_resolved` — band recovered, no user action
- `auto_resolved_after_action` — user actioned + band recovered
- `auto_resolved_with_new_reasoning` — band recovered with different reasoning than original; re-surface to user
- `regressed` — previously resolved, now firing again (new finding ID, linked via `regression_of`)
- `user_dismissed` — user explicitly dismissed; don't re-fire 30 days unless severity escalates

**Auto-resolve rule:** band recovers regardless of user action. Recovery attribution surfaced when ambiguous ("Hook stage recovered. You changed the angle 4 days ago, plausibly the cause. Meta's allocation also shifted — Blot can't fully separate the two.").

**Stable IDs for dedup across ticks** — every finding has a stable ID; re-firing same trigger reuses same ID until user_actioned or auto_resolved.

**Tracking health is separate output surface (`observability`), not a finding.**

**Recommendations (lifecycle_actions rows):**
- Action queue with status: pending → approved → executed | dismissed | expired
- Generated by analyzer when findings need user action
- Carries re_evaluation_schedule from action-type table
- Decision_log measurement window comes from action-type table, NOT hardcoded 72h
- Decision_log outcome is funnel-stage-aware (targeted stage recovery), not just ROAS
- Decision_log is a node, not a leaf — outcomes feed back into next-step findings

**Hybrid per-ad findings:**
- Stage drop-offs roll up at campaign level with `contributing_ads` array
- Per-ad-only signals (fatigue, Meta starvation, quality ranking) live in separate `per_ad_findings` array

---

## 13. Conflict findings

**When detected:** multiple branches fire with non-independent recommendations.

**v1 covers all four conflict types:**
1. `scale_signal` + any funnel-stage failure
2. `kill_signal` + recent user_actioned finding (suppression-aware)
3. `input_drift` + active scale_signal
4. Multiple primary funnel-stage failures (no `likely_consequence_of` chain)

**Behavior locked: Blot stays neutral.** Surfaces both options with reasoning per option. **No Blot recommendation between them.** User picks.

```
conflict_finding: {
  type: "recommendation_conflict",
  competing_recommendations: [
    {
      action: "...",
      pro: "...",
      con: "...",
      expected_outcome_if_taken: "...",
      confidence: "..."
    },
    {...}
  ],
  user_decision_required: true
}
```

UI: stack-vertical layout (conflict cards). Side-by-side rejected for consistency.

---

## 14. Plan checkpoints (dynamic timeline)

**Checkpoints are mutable forward-looking timeline. Past checkpoints immutable.**

**Three classes of recompute events:**
- **Class A — User actioned change.** Future checkpoints downstream of action are stale. Recompute timeline anchored to action's re-evaluation schedule.
- **Class B — Auto-resolved finding indicates regime change.** Recovery shifts forward projections; future checkpoints adjust.
- **Class C — Major external event.** Pixel reconnect, plan regeneration, optimization-event change.

**Recompute logic:**
1. Read current checkpoint array
2. Mark all future checkpoints (date > today) as `superseded`
3. Compute new array anchored to event + re-evaluation schedule
4. Each new checkpoint carries: `anchored_to_action_id`, `supersedes`, `projected_state`, `status`
5. Append timeline-reshape event to plan audit_log

**Past checkpoints (date ≤ today) never rewritten.** Captured actual state at that moment.

**Schema additions:**
- `plan_checkpoints` table adds: `anchored_to_action_id` FK, `supersedes` text array, `projected_state` JSONB, `status` enum

**Latest event wins** when multiple class-A events occur in succession.

**MonitoringSection Timeline UI:**
- Past checkpoints: filled circles with status colors (green/amber/red based on outcome)
- User_action events: distinct icon with action_type label
- Future checkpoints: hollow circles with projected dates and what will be evaluated
- Hover/click surfaces audit log entry for that timeline event

---

## 15. User actions and re-evaluation cadence

**22 action types with deterministic re-evaluation schedules.**

Each row carries `meta_learning_impact`, `suppress_findings_on`, `re_evaluate_at_days`, `source`, `confidence`.

| Action type | Meta learning impact | Confidence | Suppress findings on | Re-evaluate days |
|---|---|---|---|---|
| `creative_rotation` (replace) | partial reset on new ads | HIGH | hook, click | +3, +5, +7 |
| `creative_kill` (pause specific ad) | none on remaining (2026 ASC) | HIGH | none | +3 |
| `add_creative_to_existing_adset` | none (2026 ASC) | HIGH | none | +3 |
| `audience_edit` | full reset | HIGH | all | +3, +7, +10 |
| `budget_change_under_20pct` | none | LOW (folklore) | none | +1, +3 |
| `budget_change_over_20pct` | full reset | LOW (folklore) | all | +3, +7, +10 |
| `offer_change` | none on Meta, full on funnel | MEDIUM | atc, purchase | +3, +5, +7 |
| `lp_change` | none on Meta, full post-click | MEDIUM | lpv, atc, purchase | +3, +5, +7 |
| `link_landing_page_change` | resets pixel signal | MEDIUM | lpv, atc, purchase | +3, +5, +7 |
| `pause_campaign` | terminal | HIGH | all | n/a |
| `unpause_campaign` (<72h pause) | none | MEDIUM | none | +1, +3 |
| `unpause_campaign` (>72h pause) | full reset | MEDIUM | all | +3, +7, +10 |
| `optimization_event_change` | full reset | HIGH | all | +3, +7, +10 |
| `placement_edit` | full reset | UNVERIFIED | all | +3, +7, +10 |
| `bid_strategy_change` | full reset | MEDIUM | all | +3, +7, +10 |
| `schedule_change` | partial reset | UNVERIFIED | none on funnel | +1, +3 |
| `geo_edit` | full reset on new geos | HIGH | all | +3, +7, +10 |
| `age_or_gender_edit` | full reset | HIGH | all | +3, +7, +10 |
| `product_swap` | functionally new campaign | HIGH | all | +3, +7, +14 (or trigger plan regen) |
| `pixel_reconnect` | none on delivery; observability changes | HIGH | observability | +1, +3 |
| `regenerate_plan` | resets entire frame | HIGH | all | +3, +7, +14 |
| `remove_winning_ad` | partial reset on remaining mix | MEDIUM | hook, click | +3, +5 |

**Plus `detected_user_action` flag** for unrecognized changes detected via Meta sync.

**Important constraints:**
- Detected user actions (manual edits in Ads Manager) recorded same as Blot-mediated.
- Suppression schedules — analyzer subtracts from "can fire finding" each tick.
- Blot proactive recommendations stay in Meta-safe-zone only. Reset-triggering actions surface as user choices in conflict findings, never proactive.

---

## 16. LLM judgment surface

**8 LLM call sites in v1:**

| # | Call site | Tier | Purpose |
|---|---|---|---|
| 1 | `hypothesis.bet` | Cosmetic | One-line plan summary |
| 2 | `restraint[].reason` | Cosmetic | Plain-language not-doing explanation |
| 3 | Conflict-finding option text | Cosmetic | Per-option reasoning (Blot stays neutral) |
| 4 | `hook_failure` diagnosis | Diagnostic (text) | Root-cause hypothesis + 3 hook variants |
| 5 | `click_failure` diagnosis | Diagnostic (text) | Body/offer judgment (LOW confidence per research) |
| 6 | `lp_failure` LLM (post D1-D4) | Diagnostic (vision) | LP ↔ creative message-match analysis |
| 7 | `atc_failure` / `checkout_friction` LLM | Diagnostic (vision) | PDP/checkout mismatch or friction analysis |
| 8 | `holistic_cluster` | Cluster narrative | Stitch deterministic cluster into prioritized action sequence |

**Standard LLM call structure:**
```
{
  call_site, context: { structured_inputs, constraints, confidence_disclosure },
  output_schema (Zod / JSON Schema),
  guardrails: {
    no_invent_metrics, no_invent_thresholds, no_override_deterministic,
    must_cite_evidence, max_recommendations: 3, required_uncertainty_language: true
  },
  validation: { schema_check, citation_check (HARD-FAIL with retry then canned), no_override_check },
  fallback: { on_validation_fail: "retry_once_then_use_canned_text", canned_text: {} }
}
```

**Hard never-allowed list:**
1. Output numerical thresholds, bands, or budgets
2. Override or suggest changing deterministic plan fields
3. Recommend actions outside deterministic fix-lever list
4. Generate confident claims when input confidence is LOW
5. Skip citation when making a diagnostic claim
6. Decide on user-approval-required actions autonomously
7. Modify audit_log directly
8. Cross call-site context bleed

**Model choice per call site (uses existing `modelRegistry.js`):**
- Tier 1 (cosmetic): cheap fast model
- Tier 2 (diagnostic, text-only): mid-tier model
- Tier 2 (diagnostic, vision-required): vision model
- Cluster (#8): stronger model (Sonnet-tier or above)

**Caching:**
- Cosmetic: hash of inputs, infinite TTL until inputs change
- Diagnostic: (finding_id, observed_window, plan_version), 24h TTL
- Vision: (creative_url, lp_url, finding_id), 7-day TTL

**Telemetry on every LLM call:** call_site, model_used, input_size, output_size, validation_result, latency, cost. Plus correlation: when user actions an LLM-recommended fix and 5-7d outcome is measured, log "did the LLM-diagnosed root cause match the actual fix that worked."

---

## 17. Diagnostic services

**Injected as dependencies (analyzer stays pure / testable).**

**lp_failure waterfall (D1-D4 deterministic, then LLM):**
- D1 — Pixel health (derived heuristic v1: LPV/outbound_click ratio. <50% = "may not be firing reliably," <30% = "likely broken/blocked." Real Meta diagnostic API integration deferred to v1.1+)
- D2 — URL availability (HEAD request + redirect chain + 4xx/5xx check)
- D3 — Page speed via PSI API (mobile LCP, Speed Index, TTFB)
- D4 — Mobile/desktop split from `campaign_metrics_breakdowns`
- D5 — LLM (only when D1-D4 pass)

**atc_failure stack:**
- PDP availability check (HEAD)
- PDP page speed (often different from LP)
- Inventory check via Shopify API if connected
- LLM PDP-mismatch judgment

**checkout_friction stack:**
- Checkout availability check
- Checkout page speed
- LLM checkout-friction judgment

**Caching layer:** 24h cache on all diagnostic results.

**Run discipline:** D1-D4 prophylactically when funnel-failure trigger fires (so user sees deterministic root cause immediately). Vision LLM lazy-loaded on user drill-in (cost optimization).

---

## 18. Meta API integration

**New fields pulled from Meta insights API:**
- Video metrics: `video_3_sec_watched_actions`, `video_thruplay_watched_actions`, `video_p25/p50/p75/p95_watched_actions`, `video_avg_time_watched_actions`
- Click fields: `outbound_clicks`, `unique_outbound_clicks`
- Existing pulled fields stay unchanged

**Schema additions to `campaign_metrics_daily` and `campaign_funnel_daily`:**
- `video_3_sec_watched`, `video_thruplay_watched`, `video_p25_watched`, `video_p50_watched`, `video_p75_watched`, `video_p95_watched`, `outbound_clicks`, `unique_outbound_clicks`

**EMQ + CAPI tracking — new table `pixel_health_snapshots`:**
- Columns: `(user_id, pixel_id, snapshot_date, emq_scores JSONB, capi_coverage JSONB, last_fired_per_event JSONB, computed_at)`
- Weekly cron sync (EMQ doesn't change daily)

**Spend share / Meta starvation:** computed on read (3-day rolling window) for kill_signal trigger. Not stored.

**Per-angle / per-hook rollups:** computed on read by JOINing `campaign_funnel_daily` with `creative_experiments`. Denormalized tables deferred to v1.1 if read latency hurts.

---

## 19. Schema additions and migrations

**Comprehensive list for v5 (ship together — no users yet):**

**`campaign_plans`:**
- ADD `playbook_versions` JSONB
- ADD `funnel_taxonomy_id` text
- ADD `source_industry` text
- ADD `source_sub_niche` text
- ADD `source_business_model` text

**`lifecycle_actions`:**
- EXTEND action_type enum: 8 → 22 types
- ADD `re_evaluation_schedule` JSONB
- ADD `suppression_until` timestamptz
- ADD `meta_learning_impact` text

**`diagnosis_results`:**
- EXTEND status enum: add `auto_resolved`, `auto_resolved_after_action`, `auto_resolved_with_new_reasoning`, `regressed`

**`platform_benchmarks`:**
- ADD `audience_role` text (prospecting | retention | all)
- ~~ADD `margin_tier` text (HIGH | MID | LOW)~~ — added Phase A, REMOVED 2026-05-01 (mis-specified dimension; see §6 note + migration `20260501_v5_remove_margin_tier_dim.sql`)
- ADD funnel-stage rate columns: `median_lpv_rate_pct`, `p25_lpv_rate_pct`, `p75_lpv_rate_pct` (and same for atc_per_lpv, purchase_per_atc)

**`campaign_health_scores`:**
- DROP `UNIQUE(user_id, campaign_id)` constraint
- ADD `date` DATE NOT NULL
- ADD `change_from_previous` JSONB
- ADD index `(user_id, campaign_id, computed_at DESC)`

**`plan_checkpoints`:**
- ADD `anchored_to_action_id` UUID FK to lifecycle_actions
- ADD `supersedes` text array
- ADD `projected_state` JSONB
- ADD `status` enum (scheduled | completed | superseded | cancelled)

**`campaign_metrics_daily` and `campaign_funnel_daily`:**
- ADD 8 columns each (video metrics + outbound clicks)

**New tables:**
- `pixel_health_snapshots`
- `folklore_validation_log` (append-only)

**Deprecated:**
- `branding.learning_signals` column (compute from `product_learnings` aggregate at read time). Backfill function populates remaining stored values from product_learnings. Remove column in v5.1.
- `branding.calibrated_metrics` column kept but enforce L2 filter rule in code (CTR/CPM only, never CVR/ATC/Purchase).

---

## 20. UI surfaces

**Three primary surfaces inside CampaignDetailPage:**

**FunnelChart (redesign):**
- Live primary monitoring surface
- Per-stage row with projected band + observed + severity indicator + drill-in
- Severity coloring (locked from threshold work):
  - ok: neutral
  - watch: amber (0.9-1.0× band low)
  - warn: orange (0.7-0.9× band low)
  - critical: red (<0.7× band low)
  - info above-band: green (1.0-1.3× band high)
  - unmeasured: grey with prereq disclosure
- Drill-in opens panel with band source attribution, likely_consequence_of indicator, per-ad-set breakdown, per-ad breakdown, cluster finding for stage
- Static creatives: hook row hidden
- Mixed creatives: row shows "video subset only"
- Per-ad-set view toggle when ad_set_count > 1

**Findings + recommendations queue:**
- Lives inside PlanTab as section above FunnelChart
- Cluster finding cards: severity icon + stage + confidence label + narrative + per-step approve/skip action sequence
- Conflict cards: stack-vertical layout, both options visible, no Blot recommendation between them
- Suppression-aware rendering: "Watching — not enough time has passed. Re-checking Day X."
- Lifecycle states surfaced (open / user_actioned / auto_resolved / regressed / user_dismissed)
- Customize flow: checkbox-style step picker (approve some skip some)

**PlanTab structural additions:**
- PlanInputDriftBanner — yellow banner at top when source_inputs_snapshot diverges
- PlanRegenerationReview — replaces FunnelChart during pending-confirmation, shows structural diff with confirm/revert
- MonitoringSection unified Timeline — past immutable + user_action events + future scheduled checkpoints

**Cross-cutting:**
- Confidence labels visible inline (not in tooltip), plain text per Blot design philosophy
- "Unseen" indicators ("new" badge for findings since last visit, tracked per-user `viewed_at` timestamp)
- Empty states with honest copy ("Data populates after 24h" / "Connect Shopify to track add-to-cart")

**Design philosophy (per Blot CLAUDE.md):**
- No purposeless gradients, no decorative icons, no AI shimmer
- Severity uses semantic color, not visual flair
- Confidence labels plain text, not badges with icons
- Drill-in panels prefer dense intentional layout
- Cosmetic text one short line, never multi-paragraph
- Default to removing rather than adding

---

## 21. Telemetry and folklore validation

**New table: `folklore_validation_log` (append-only).**

Schema:
```
folklore_validation_log
  id, rule_id, plan_id, campaign_id,
  fired_at, observed_value, threshold, deviation_pct,
  pre_state JSONB, post_state_5d JSONB, post_state_7d JSONB, post_state_14d JSONB,
  user_action_id (FK lifecycle_actions),
  outcome_classification ENUM,
  resolution_state ENUM
```

**Weekly cron populates the table** (locked vs real-time). Reads diagnosis_results rows where rule_confidence_at_fire = LOW or MEDIUM, joins with metrics + user_action + outcome.

**Outcome classifications per rule type** (defined in playbook code, locked v1 with revision allowed):
- "Rule was right" / "Rule was wrong" / "Ambiguous"
- Effect-size measurements where applicable

**Quarterly review process: manual SQL queries by founder.** Automation deferred to later.

**Promotion pipeline:** when a folklore rule shows correlation (e.g., 75%+ predictive accuracy) with N+ firings (e.g., 100), human review promotes it from LOW → MEDIUM. Documented promotion ships as new playbook version. Existing plans pinned to old version stay on old confidence label (Strategy A).

**LLM telemetry separate from folklore log:** logged on every LLM call (call_site, model, input/output sizes, validation result, latency, cost). Correlated with decision_log outcomes to evaluate LLM diagnostic quality.

---

## 22. Build phasing

**6 phases, demo-first ordering:**

| Phase | Name | Estimated days |
|---|---|---|
| A | Database substrate (all migrations) | 3-4 |
| B | Skeleton v5 plan generation (wireframe data) | 4-6 |
| C | UI scaffolding rendering skeleton plan | 5-7 |
| D | Meta API + sync extensions | 2-3 |
| E | 7-layer waterfall + bands computation | 4-6 |
| F | Analyzer + diagnostic tree + cluster (one phase) | 8-12 |

**Total estimate: 26-38 days.**

**Tracer-bullet recommendation:** for Phases D-F, build hook_failure end-to-end first across all backend phases before adding other branches. Validates architecture cheaply on one slice. Other branches follow as breadth additions on the same skeleton.

**Build hygiene per phase:**
- Fresh Claude Code session per phase
- Phase spec doc derived from this master at phase start
- Spec is the contract; deviations require Change Log update
- Small commits (5-10 per phase)
- Verify deliverable before next phase
- After each phase: diff doc against built code; reconcile drift

---

## 23. Locked vs deferred scope

**Locked in v1:**
- All sections of this doc

**Deferred to v1.1+:**
- LEADS / APP / TRAFFIC / AWARENESS / ENGAGEMENT objectives
- Creator / SaaS / service / nonprofit business models
- Blot-detected industry mismatch (vs user-initiated only)
- Real Meta pixel diagnostic API integration (vs derived heuristic)
- Denormalized per-angle / per-hook tables
- Real-time validation dashboards
- Automated confidence-upgrade pipeline
- v4 plan migration (v4 plans become read-only legacy; user must regenerate to opt into v5)
- Lookalike experimentation (kill vs keep)

**Out of scope entirely:**
- Multi-campaign Option C (never)
- Autonomous Blot execution (HITL non-negotiable)

---

## 24. Open architectural risks

Honest accounting of where this design might fail in build:

1. **LLM tool narrowing** — narrowing `proposePlanDocument` from dozens of fields to 2-3 requires real prompt-engineering work. LLM may try to "help" by suggesting target CPAs.

2. **Diagnostic tree branch interactions** — 11 branches × deterministic + LLM logic each = test surface grows multiplicatively. Branches interact (suppression, conflict, regression) in non-obvious ways.

3. **Multi-metric Bayesian blending generalization** — existing `pastCampaignBlending.js` handles CPA only. Extending to CTR/CPM/CVR with directional dampening is precise generalization work.

4. **Plan_checkpoints dynamic recompute** — class-A/B/C events triggering timeline reshape is mathematically clean but engineering-complex (concurrency, race conditions, deletion-vs-supersede).

5. **EMQ-aware band computation** — when EMQ for Purchase event drops below threshold, downstream stages become `unmeasured`. Band sourcing must honor this dynamically per campaign tick.

6. **Static creative funnel handling** — taxonomy is dynamic-length (5 vs 6 stages). UI rendering, analyzer aggregation, plan storage all need to handle the variable shape.

7. **Folklore-grade thresholds in v1** — ~30% of v1 thresholds are LOW confidence. UI must surface this honestly without making the product feel uncertain.

8. **Meta API field availability variance** — some fields (video_thruplay) may have different shapes across Meta's API versions. Sync code needs defensive handling.

These are not blockers — they're warnings. Each is solvable in its phase with care.

---

## 25. Existing-file wire map (READ BEFORE BUILDING)

**Critical rule: extend these files, do not create parallel ones.** Every section below names the existing file, what it does today, and what role it plays in v5.

### Plan generation pipeline

| File | Today's role | v5 extension |
|---|---|---|
| `src/lib/ads/business/prefillPlanFields.js` | Orchestrator that builds plan_data fields from intake before LLM tool call | EXTEND with v5 contract fields (hypothesis, expected_funnel_bands, source_inputs_snapshot, branch_points, restraint, ownership) |
| `src/lib/ai/tools/proposePlanDocument.js` | LLM tool that writes plan_data to campaign_plans | NARROW to 2-3 LLM-generated fields only (`hypothesis.bet`, `restraint[].reason`); rest is deterministic |
| `src/lib/ads/plan/planDataSchema.js` | Zod validation for plan_data shape | EXTEND with v5 fields, mark v4 fields as legacy |
| `src/lib/ads/plan/routeObjective.js` | Dispatches to per-objective plan builder | KEEP — already objective-pluggable |
| `src/lib/ads/plan/buildSalesPlan.js` | Sales-objective plan builder | EXTEND for v5 fields |
| `src/lib/ads/plan/applyConstraintRegime.js` | SAC compliance | KEEP unchanged |
| `src/lib/ads/business/computeTargetCpa.js` | Target CPA math | KEEP unchanged |
| `src/lib/ads/business/computeAdSetCount.js` | Cohort-gated retention ad set decision | KEEP — used by audience.ad_sets construction |
| `src/lib/ads/business/computeAdsPerAdSet.js` | Ads-per-ad-set tier math | KEEP unchanged |
| `src/lib/ads/business/creativeCapacity.js` | Creative count + variants per angle | KEEP — feeds test_structure |
| `src/lib/ads/business/applyProductLearnings.js` | Past-product winners for angle pick | KEEP — feeds angles_under_test |

### Benchmark waterfall

| File | Today's role | v5 extension |
|---|---|---|
| `src/lib/ads/business/resolveBenchmarks.js` | L3-L7 layers of benchmark resolution | EXTEND with L1 (this product) + L2 (this brand, filtered for brand-driven only) |
| `src/lib/ads/business/pastCampaignBlending.js` | Bayesian past-CPA blending matrix | GENERALIZE from CPA-only to multi-metric (CTR/CPM/CVR with directional dampening per metric) |
| `src/lib/ads/business/rollupMetricsFromCampaigns.js` | Past-campaign rollup with strict objective matching | KEEP — feeds L1 |
| `src/lib/ads/business/resolveCohortMetrics.js` | Shopify cohort math | KEEP unchanged |
| `playbooks/benchmarks.js` | Cross-industry medians (L7) | KEEP unchanged |
| `playbooks/industryBenchmarks.js` | Industry-pooled benchmarks (L6) | KEEP unchanged |
| `playbooks/industryObjectiveBenchmarks.js` | Industry × objective curated (L5) | KEEP unchanged |

### Analyzer

| File | Today's role | v5 extension |
|---|---|---|
| `src/services/analysis/evaluateCheckpoints.js` | Daily cron checkpoint evaluator with 5 hardcoded contingency triggers | EXTEND into the unified analyzer. Replace contingency triggers with diagnostic tree branches. Compute funnel state at 3 granularities. |
| `src/services/analysis/processUser.js` | Daily cron entry point per user | EXTEND to call new analyzer outputs |
| `src/services/analysis/recordOutcome.js` | 72h-after outcome measurement (single-metric) | REWRITE: outcome window from action-type table, funnel-stage-aware verdict, feeds back into analyzer |
| `src/services/analysis/lifecycleUpsert.js` | Persist analyzer outputs to lifecycle_actions / test_evaluations | EXTEND with new finding states + meta_learning_impact + re_evaluation_schedule |
| `src/services/analysis/fetchCampaignHealthData.js` | Pull metrics for analyzer | EXTEND with new column reads (video metrics, outbound) |
| `src/services/analysis/transformMetrics.js` | Metrics shape transformation | EXTEND with new fields |
| `src/lib/ai/tools/analyzeAdPerformance.js` | Per-ad LLM analysis chat tool | EXTEND or wrap to feed cluster findings |

### Findings + recommendations + lifecycle

| File | Today's role | v5 extension |
|---|---|---|
| `src/lib/ads/business/buildBlotRecommendations.js` | Budget intake options (misnamed — not runtime recommendations) | KEEP for budget intake; runtime recommendations come from analyzer + lifecycle_actions |
| `src/lib/ads/business/buildScalePauseRules.js` | Scale/pause rules from playbook | KEEP — feeds branch_points |
| `src/lib/ads/business/shouldSurfaceRecommendation.js` | Notification dedup + snooze | KEEP unchanged — works for v5 finding lifecycle |
| `src/lib/ads/business/detectPhaseTransition.js` | learning → optimizing → scaling → paused | KEEP — feeds campaign_health_scores |
| `src/lib/ads/business/profitabilityCheck.js` | Pre-launch profitability + alternatives | EXTEND for live recompute against actuals |

### Meta API

| File | Today's role | v5 extension |
|---|---|---|
| `src/services/meta/campaigns/read.js` | Insights pull | EXTEND fields list (video metrics, outbound clicks) |
| `src/services/meta/campaigns/transform.js` | Meta response → Blot shape | EXTEND with new fields |
| `src/services/meta/campaigns/write.js` | Push campaigns to Meta | KEEP unchanged |

### Hooks (data fetching)

| File | Today's role | v5 extension |
|---|---|---|
| `src/hooks/plan/usePlanDashboardData.js` | Builds dashboard view model from plan + brandKit | EXTEND for v5 fields (funnel_states at 3 granularities, findings, cluster recommendations) |
| `src/hooks/plan/useResolvedBenchmarks.js` | Read resolved benchmarks for plan | EXTEND for L1/L2 |
| `src/hooks/campaign/useCampaignBenchmarks.js` | Per-campaign benchmark fetching | KEEP unchanged |
| `src/hooks/campaign/useCampaignPlan.js` | Read campaign's plan | KEEP unchanged |
| `src/hooks/campaign/useMarkViewed.js` | "Unseen" indicator backing | KEEP, possibly extend for finding-level viewed_at |

### UI components

| File | Today's role | v5 extension |
|---|---|---|
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/` | Plan brief surfaces (v4 design) | EXTEND for v5 (live monitoring, cluster cards, drift banner, regen review) |
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/FunnelChart.jsx` | Static projected funnel | REDESIGN as live monitoring with severity per stage |
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/MonitoringSection.jsx` | Renders Timeline + JournalHint | EXTEND with unified timeline (past + user actions + future scheduled) |
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/Timeline.jsx` | Hardcoded checkpoint timeline | EXTEND to read dynamic plan_checkpoints with anchored_to_action_id |
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/AdvancedDetails.jsx` | Stub change history (SAMPLE_HISTORY) | REWIRE to read campaign_plans.audit_log |
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanTab/` | Inferred plan view | EXTEND with PlanInputDriftBanner + PlanRegenerationReview |
| `src/components/features/ads/AdCampaign/CampaignDetailPage/CampaignTab/Editorial/RecommendationsTable.jsx` | Recommendations rendering (current) | EVALUATE: extend for cluster cards or replace with new component |

### Database

| Table | Today's role | v5 changes |
|---|---|---|
| `campaign_plans` | Plan storage | ADD top-level columns (playbook_versions, funnel_taxonomy_id, source_*) |
| `campaign_metrics_daily` | Daily metrics snapshots | ADD video metrics + outbound clicks columns |
| `campaign_funnel_daily` | Per-ad daily funnel | SAME columns as above |
| `campaign_metrics_breakdowns` | Mobile/desktop/placement breakdowns | KEEP |
| `platform_benchmarks` | Aggregated user benchmarks | ADD audience_role + funnel-stage rate columns (margin_tier added Phase A, removed 2026-05-01 per §6) |
| `campaign_health_scores` | Top-line dashboard health | CONVERT to append-only with date |
| `plan_checkpoints` | Time-anchored milestones | ADD anchored_to_action_id, supersedes, projected_state, status |
| `lifecycle_actions` | Recommendation queue | EXTEND action_type enum + 3 new columns |
| `diagnosis_results` | Findings | EXTEND status enum |
| `decision_log` | 72h outcome | REWORK: configurable window from action-type table |
| `test_evaluations` | Statistical winner detection | KEEP (informational in Option A) |
| `product_learnings` | Per-product, per-plan learnings | KEEP |
| `branding` | Brand identity | DEPRECATE `learning_signals` column (compute from product_learnings); KEEP `calibrated_metrics` with L2 filter rule in code |
| `products` | Product data | KEEP `calibrated_metrics` |
| `pixel_health_snapshots` | NEW | EMQ + CAPI tracking, weekly cadence |
| `folklore_validation_log` | NEW | Append-only validation tracking |

### How to use this section

When a build session opens, it should:
1. Read this section before grepping for files
2. For any v5 work, identify which existing files in this map will be touched
3. List those files explicitly to the user before writing code
4. If the build needs to touch a file NOT in this map, that's a flag — pause and confirm

This section is the wire diagram. Treat it as binding.

---

## 26. Anti-patterns to avoid

Concrete failure modes flagged so build sessions don't drift into them.

### Architectural anti-patterns

- **Don't create a new analyzer service.** Extend `evaluateCheckpoints.js`. The unified analyzer = `evaluateCheckpoints.js` + diagnostic tree.
- **Don't create new tables when columns suffice.** v5 adds exactly 2 new tables, both explicitly listed in Section 19: `pixel_health_snapshots` (genuinely new concern — weekly EMQ + CAPI snapshots) and `folklore_validation_log` (append-only validation tracking, must not mix with operational queues). Beyond those two, new tables are anti-pattern; everything else extends existing tables. If a build session feels the need for a third new table, stop and confirm with user.
- **Don't create new context providers.** v5 reads from existing `WorkspaceContext`. New panel-level state is a v1.1 concern at most.
- **Don't create new SWR hooks for plan data.** Extend `usePlanDashboardData.js`. New hooks fragment the read pattern.
- **Don't create parallel "v5 plan generator" alongside `prefillPlanFields.js`.** Extend `prefillPlanFields.js`. v4 fields stay; v5 fields are additive.
- **Don't create new playbook files for kill/scale rules.** Extend existing `scalingDecisionPlaybook.js`, `creativeFatiguePlaybook.js`. The diagnostic tree branches reference existing playbook constants.
- **Don't write a new pixel health diagnostic from scratch.** Use the derived heuristic (LPV/outbound_click ratio) per Section 17. Real Meta API integration deferred to v1.1+.

### Schema anti-patterns

- **Don't drop columns in v5 migrations.** `branding.learning_signals` is deprecated but stays for v5; removed in v5.1.
- **Don't change existing column types.** Additive only.
- **Don't add `NOT NULL` without DEFAULT for existing-table column additions.** Production safety even though no users yet.
- **Don't add unique constraints on existing tables without verifying current data satisfies them.**
- **Don't write migrations without `IF NOT EXISTS` / `IF EXISTS` clauses.** Idempotent migrations only.

### LLM call anti-patterns

- **Don't let the LLM output numerical thresholds, bands, or budgets.** Hard-fail validation if it does.
- **Don't expand LLM tool args beyond Section 16's call sites.** The 8 call sites are exhaustive for v1.
- **Don't write LLM prompts that ask for "your recommendation" without structured output schema.** Every LLM call has a Zod schema.
- **Don't skip the citation-required validation.** A diagnostic claim without context-field citation fails validation.

### Confidence + threshold anti-patterns

- **Don't ship threshold values without source comments.** `// Source: ... | confidence: HIGH/MEDIUM/LOW` on every constant.
- **Don't claim HIGH confidence on practitioner-folklore thresholds.** The research pass identified what's HIGH vs LOW; honor those tags.
- **Don't surface bands as "Meta says X."** Use the L1-L7 source attribution, not Meta-attribution.

### UI anti-patterns

- **Don't use gradients, AI shimmer, decorative icons.** Per Blot CLAUDE.md design philosophy.
- **Don't bury confidence labels in tooltips.** Inline plain text only.
- **Don't write multi-paragraph empty states.** One short line.
- **Don't side-by-side conflict cards.** Stack-vertical for consistency.

### Build-session anti-patterns

- **Don't grep for "what does Blot have today" instead of reading section 25.** The wire map is faster + accurate.
- **Don't write code before listing files-to-modify to the user.** Pre-flight verification step in build prompt.
- **Don't make one giant commit per phase.** 5-10 small commits per phase.
- **Don't ship a phase without verifying the deliverable checklist.** Spec is the contract.

### Process anti-patterns

- **Don't update master doc body without appending Change Log entry.** History first, then state.
- **Don't override locked decisions in a build session without user approval.** Stop and confirm.
- **Don't carry context from one phase into the next without writing it down.** Memory + doc updates only.

---

## End of master doc.
