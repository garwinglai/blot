# Blot v5 — Phase F Spec: Analyzer + Diagnostic Tree + Cluster Findings (single phase)

**Phase:** F — unified analyzer (extension of `evaluateCheckpoints.js`), 11-branch diagnostic tree, conflict detection, re-evaluation cadence, dynamic plan-checkpoint recompute, diagnostic services, 5 diagnostic LLM call sites + 1 cluster LLM call site, folklore validation log writer, live observed-vs-band wiring into Phase C UI.
**Estimated days:** 8-12 (per master doc Section 22 — the longest phase).
**Status:** spec drafted, awaiting founder approval before build session.
**Derived from:** `BLOT-V5-ARCHITECTURE.md` (locked source of truth).
**Precedence:** if this spec contradicts the master doc, the master wins. Stop and reconcile via Change Log.
**Depends on:**
- Phase A complete — every schema column the analyzer reads or writes already exists (`diagnosis_results.status` extended enum, `lifecycle_actions` action-type CHECK + 3 new columns + `pixel_health_snapshots`, `folklore_validation_log`, `plan_checkpoints` extensions, `campaign_health_scores` append-only).
- Phase B complete — v5 plans carry `hypothesis.expected_funnel_bands`, `audience.ad_sets[]`, `branch_points[]`, `ownership`, `restraint`, `source_inputs_snapshot`, `playbook_versions`. Analyzer reads these as the case.
- Phase C complete — `severity.js` ships unwired with full tier-boundary classification logic; `FunnelBandRow` accepts `observed_pct` and renders severity. Phase F wires the `observed_pct` value through (no new components).
- Phase D complete — all 8 v5 funnel columns populate every cron tick (`video_3_sec_watched`, `outbound_clicks`, etc.); `pixel_health_snapshots` row exists per active pixel weekly; `computeSpendShare.js` and `computePerAngleRollup.js` ship orphaned and Phase F imports them.
- Phase E complete — bands carry real p25/p75 + structured `source.layer` per the 7-layer waterfall. Analyzer compares observed against these bands.

---

## 0. Phase intent

Phase F ships the **judge** in the master's case-vs-law architecture. It is the largest, most interaction-heavy phase. After Phase F:

1. Every cron tick produces an `AnalyzerResult` for each pushed v5 plan, with funnel state at three granularities (campaign / ad set / ad), per-branch findings, conflict findings, per-ad findings, observability state, and cluster findings.
2. The 5 hardcoded contingency triggers in `evaluateCheckpoints.js` are replaced by the 11-branch diagnostic tree from master Section 10. The legacy 10 `DIAGNOSIS_RULES` continue to fire **only for v4 plans** (gated behind `isV5Plan`); for v5 plans they are off.
3. Findings persist to `diagnosis_results` with the 4 new lifecycle states (`auto_resolved`, `auto_resolved_after_action`, `auto_resolved_with_new_reasoning`, `regressed`) and stable IDs for dedup across ticks.
4. Recommendations persist to `lifecycle_actions` carrying `re_evaluation_schedule`, `suppression_until`, and `meta_learning_impact` from the action-type table; `recordOutcome.js` is rewritten to read its measurement window from that table (not the hardcoded 72h) and to produce funnel-stage-aware verdicts.
5. Plan checkpoints recompute dynamically per master Section 14: Class A (user actioned change), Class B (auto-resolved regime change), Class C (major external event) all reshape the forward-looking timeline; past checkpoints are immutable.
6. Diagnostic services D1-D4 (pixel health derived heuristic, URL availability, page speed via PSI, mobile/desktop split) run prophylactically when funnel-failure branches fire; vision LLM (D5, ATC PDP, checkout) lazy-loads on user drill-in.
7. Source inputs snapshot drift detection runs every tick; `input_drift` branch fires when `source_inputs_snapshot` diverges from current brandKit / product / pixel; PlanInputDriftBanner surfaces and analyzer pauses during pending-confirmation per master Section 4.
8. Conflict detection covers the 4 conflict types from master Section 13; Blot stays neutral; both options surface side-by-side as `conflict_finding` rows; UI is stack-vertical.
9. Folklore validation log is populated by a new weekly cron that joins `diagnosis_results` (LOW/MEDIUM confidence at fire) with `lifecycle_actions` + post-state metrics at 5/7/14 days.
10. The Phase C v5 surfaces (`PlanBriefV5`, `V5FunnelTable`, `FunnelBandRow`, `BandSourceDrillIn`, `FindingsQueueEmpty`) receive live observed metrics, severity flips, the `unmeasured` dispatch from EMQ thresholds, and the findings queue from the analyzer.

Phase F does **not** redesign the FunnelChart component or build new context providers — it wires the existing Phase C v5 component tree to live data through `usePlanDashboardData.js` (extended).

The deliverable is verified by SQL + integration tests: a fresh v5 plan against a representative test user runs through one cron tick and produces `diagnosis_results` rows tagged with branch IDs from master Section 10 (not the legacy `DIAGNOSIS_RULES` keys), `lifecycle_actions` rows carrying `re_evaluation_schedule`, plan checkpoints reshape after a simulated user action, the FunnelChart UI shows live observed values colored per `severity.js`, and the folklore log writes a row when a LOW/MEDIUM rule fires.

---

## 1. Locked decisions from the master doc that affect this phase

These are verbatim references. Build session must read each in the master doc before writing code.

### From Section 4 — source inputs snapshot + drift detection (verbatim, binding)

> **`source_inputs_snapshot` is frozen at plan approval.** Captures: industry, sub_niche, business_model, aov_cents, margin_percent, pixel_id, geo, snapshot timestamp.

> **Drift detection:** every analyzer tick compares `source_inputs_snapshot` against current brandKit / product / pixel. If any field has changed, emit `input_drift` finding.

> **Same architecture covers:** industry change, sub-niche change, AOV/margin override change, pixel reconnection. Differentiated by `rule_id` and `affected_dimensions`.

> **v1 covers user-initiated changes only.** Blot-detected industry mismatch (from observed performance signals) deferred to v1.1.

> **Regeneration flow:** [...] **Analyzer pauses during confirmation window** [...]

Phase F implements the every-tick comparison, the `input_drift` finding, and the analyzer-pause-during-confirmation gate. Phase F does **not** implement Blot-detected industry mismatch (deferred to v1.1).

### From Section 10 — branch points and diagnostic tree (verbatim, binding)

> **11 branches (locked in v1):**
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

> **Branch evaluation order:**
> - Branches 1-3 evaluated sequentially first (input drift > observability > delivery)
> - **Branches 4-8 evaluated in PARALLEL.** Funnel chart always shows all stages. No upstream-suppresses-downstream behavior.
> - Branches 9-10 evaluated last
> - Branch 11 (conflict) detected when multiple of 9-10 + 4-8 fire

> **Per-branch structure:**
> - Trigger (deterministic)
> - Deterministic diagnostics (specific to branch — see Diagnostic Services section)
> - LLM-judgment surface (when needed)
> - Recommended fix levers (deterministic mapping)
> - Branch reference fields (branch_id, fired_at, trigger_rule, affected_stage, next_evaluation_in_hours, resolution_state)

> **Kill_signal (revised from existing scalingDecisionPlaybook):**
> - CPA > 2.0× target for 5+ days
> - AND Meta starvation: ad's spend share < 5% of campaign over 3 days
> - AND 1000+ impressions

> **Scale_signal (locked from existing playbook):**
> - ROAS ≥ 1.5× break-even
> - 3+ consecutive days
> - Learning phase exited
> - Frequency below 3.0
> - 48h since last scale

> **Likely_consequence_of:** when stage N is below band AND stage N-1 (upstream) is also below band, mark stage N's finding with `likely_consequence_of: [N-1]`. Deterministic logic.

Phase F implements all 11 branches with this exact ordering. The `kill_signal` Meta-starvation check uses Phase D's `computeSpendShare.js` (already shipped orphaned). The `scale_signal` reuses `scalingDecisionPlaybook.evaluateScaleReadiness` (already used by `evaluateCheckpoints.js`). The `likely_consequence_of` annotation is deterministic, set by the analyzer post-branch-evaluation walk.

### From Section 11 — analyzer contract (verbatim, binding)

> **Pure function. Side effects (notifications, DB writes) happen in caller.**

> ```
> analyze(input: {
>   plan,
>   observed: { window, aggregates, rates, delivery, per_ad, breakdowns },
>   playbooks_at_version: { profitability, funnelBenchmarks, diagnosticTree, killScale, fatigue },
>   diagnosticServices: { pixelHealth, pageSpeed, urlAvailability }
> }) → AnalyzerResult
> ```

> **AnalyzerResult shape:** [campaign_funnel_states, ad_set_funnel_states, ad_funnel_states, health_state, findings, per_ad_findings, cluster_findings, observability]

> **Analyzer = unified extension of existing `evaluateCheckpoints.js`. NOT a parallel new service.**
> The existing 5 hardcoded contingency triggers (`cpa_above_150pct`, etc.) get replaced with the diagnostic tree.

> **Full snapshot every tick** (state + findings + observability). Not deltas.

Phase F's analyzer is a pure function in a new module under `src/services/analysis/v5/` that `evaluateCheckpoints.js` imports and orchestrates. Side effects (DB writes, notifications, checkpoint recompute, folklore log writes) all happen in the existing cron orchestrator path (`processUser.js` + `evaluateCheckpoints.js` + `lifecycleUpsert.js`), not inside the analyzer module. Master Section 25 + 26 anti-pattern: **do not create a new analyzer service** — extend `evaluateCheckpoints.js`. The analyzer module is a **helper imported by** `evaluateCheckpoints.js`, which remains the entry point invoked from `processUser.js`.

### From Section 12 — findings, recommendations, and lifecycle (verbatim, binding)

> **Wired to existing tables (no parallel architecture):**
> - `diagnosis_results` table = findings surface
> - `lifecycle_actions` table = recommendation queue + user action audit
> - `decision_log` table = closed-loop measurement
> - `campaign_plans.audit_log` JSONB = plan structural history only
> - `test_evaluations` = winner detection (informational in Option A)
> - `campaign_health_scores` = top-line dashboard cache (converted to append-only with date)

> **Schema extensions:** [shipped in Phase A — no migrations in Phase F]

> **Finding lifecycle states:** open, user_actioned, auto_resolved, auto_resolved_after_action, auto_resolved_with_new_reasoning, regressed, user_dismissed.

> **Auto-resolve rule:** band recovers regardless of user action. Recovery attribution surfaced when ambiguous [...].

> **Stable IDs for dedup across ticks** — every finding has a stable ID; re-firing same trigger reuses same ID until user_actioned or auto_resolved.

> **Tracking health is separate output surface (`observability`), not a finding.**

> **Recommendations (lifecycle_actions rows):**
> - Action queue with status: pending → approved → executed | dismissed | expired
> - Generated by analyzer when findings need user action
> - Carries re_evaluation_schedule from action-type table
> - Decision_log measurement window comes from action-type table, NOT hardcoded 72h
> - Decision_log outcome is funnel-stage-aware (targeted stage recovery), not just ROAS
> - Decision_log is a node, not a leaf — outcomes feed back into next-step findings

> **Hybrid per-ad findings:**
> - Stage drop-offs roll up at campaign level with `contributing_ads` array
> - Per-ad-only signals (fatigue, Meta starvation, quality ranking) live in separate `per_ad_findings` array

Phase F implements every clause. Stable IDs are deterministic hashes of `(plan_id, branch_id, affected_stage_or_target_entity, plan_version)` — the same trigger across ticks produces the same ID. The hash function is documented inline with a source comment. `recordOutcome.js` is **rewritten** (not extended) per the wire map — its hardcoded 72h becomes a per-action-type lookup against the action-type table.

### From Section 13 — conflict findings (verbatim, binding)

> **When detected:** multiple branches fire with non-independent recommendations.

> **v1 covers all four conflict types:**
> 1. `scale_signal` + any funnel-stage failure
> 2. `kill_signal` + recent user_actioned finding (suppression-aware)
> 3. `input_drift` + active scale_signal
> 4. Multiple primary funnel-stage failures (no `likely_consequence_of` chain)

> **Behavior locked: Blot stays neutral.** Surfaces both options with reasoning per option. **No Blot recommendation between them.** User picks.

> UI: stack-vertical layout (conflict cards). Side-by-side rejected for consistency.

Phase F builds `findConflicts({ findings, recentActions })` as a pure function in the analyzer module. Returns `conflict_finding` rows of the documented shape. UI rendering uses the existing Phase C component tree — Phase F adds a `ConflictCard.jsx` sub-component under `PlanBriefView/v5/` that consumes a single conflict-finding row. Stack-vertical layout per master.

### From Section 14 — plan checkpoints (verbatim, binding)

> **Checkpoints are mutable forward-looking timeline. Past checkpoints immutable.**

> **Three classes of recompute events:**
> - **Class A — User actioned change.** Future checkpoints downstream of action are stale. Recompute timeline anchored to action's re-evaluation schedule.
> - **Class B — Auto-resolved finding indicates regime change.** Recovery shifts forward projections; future checkpoints adjust.
> - **Class C — Major external event.** Pixel reconnect, plan regeneration, optimization-event change.

> **Recompute logic:**
> 1. Read current checkpoint array
> 2. Mark all future checkpoints (date > today) as `superseded`
> 3. Compute new array anchored to event + re-evaluation schedule
> 4. Each new checkpoint carries: `anchored_to_action_id`, `supersedes`, `projected_state`, `status`
> 5. Append timeline-reshape event to plan audit_log

> **Past checkpoints (date ≤ today) never rewritten.** Captured actual state at that moment.
> **Latest event wins** when multiple class-A events occur in succession.

Phase F implements `recomputePlanCheckpoints({ planId, triggerEvent, now, supabase })` as the orchestrator side-effect (not inside the analyzer). It reuses Phase A's `plan_checkpoints.anchored_to_action_id`, `supersedes`, `projected_state`, `status` columns directly. The function is idempotent on the same trigger event (re-running the same Class A event for the same action ID does not duplicate).

### From Section 15 — user actions and re-evaluation cadence (verbatim, binding)

> **22 action types with deterministic re-evaluation schedules.** Each row carries `meta_learning_impact`, `suppress_findings_on`, `re_evaluate_at_days`, `source`, `confidence`.

> [Full table of 22 actions with cadences — master Section 15.]

> **Plus `detected_user_action` flag** for unrecognized changes detected via Meta sync.

> **Important constraints:**
> - Detected user actions (manual edits in Ads Manager) recorded same as Blot-mediated.
> - Suppression schedules — analyzer subtracts from "can fire finding" each tick.
> - Blot proactive recommendations stay in Meta-safe-zone only. Reset-triggering actions surface as user choices in conflict findings, never proactive.

Phase F lands the 23-row action-type table as a constants module (`src/lib/ads/business/actionTypeTable.js`). Every row encodes the master Section 15 cadence verbatim. Source comment per master Section 26 anti-pattern: each row tagged with its master citation + confidence (HIGH / MEDIUM / LOW / UNVERIFIED) per the master table. `lifecycleUpsert.js` writes `re_evaluation_schedule` and `meta_learning_impact` from this table. `recordOutcome.js` reads its measurement window from the same table (not 72h hardcoded). The Meta-safe-zone constraint is enforced at the recommendation-builder layer: any branch attempting to recommend a `meta_learning_impact === "full reset"` action proactively is downgraded to a conflict-card surface, not a direct recommendation.

### From Section 16 — LLM judgment surface (verbatim, binding)

> **8 LLM call sites in v1:**
> 1. `hypothesis.bet` — Cosmetic [shipped in Phase B]
> 2. `restraint[].reason` — Cosmetic [shipped in Phase B]
> 3. Conflict-finding option text — Cosmetic
> 4. `hook_failure` diagnosis — Diagnostic (text)
> 5. `click_failure` diagnosis — Diagnostic (text, LOW confidence per research)
> 6. `lp_failure` LLM (post D1-D4) — Diagnostic (vision)
> 7. `atc_failure` / `checkout_friction` LLM — Diagnostic (vision)
> 8. `holistic_cluster` — Cluster narrative

> **Standard LLM call structure:** [structured inputs, Zod output schema, guardrails: no_invent_metrics, no_invent_thresholds, no_override_deterministic, must_cite_evidence, max_recommendations: 3, required_uncertainty_language: true; validation: schema + citation HARD-FAIL with retry then canned; fallback: canned text].

> **Hard never-allowed list:** [8 rules — must enforce in every Phase F LLM call site].

> **Caching:**
> - Cosmetic: hash of inputs, infinite TTL until inputs change
> - Diagnostic: (finding_id, observed_window, plan_version), 24h TTL
> - Vision: (creative_url, lp_url, finding_id), 7-day TTL

> **Telemetry on every LLM call:** call_site, model_used, input_size, output_size, validation_result, latency, cost. Plus correlation: when user actions an LLM-recommended fix and 5-7d outcome is measured, log "did the LLM-diagnosed root cause match the actual fix that worked."

Phase F implements call sites 3, 4, 5, 6, 7, 8 (six new sites). Sites 1 + 2 already ship in Phase B. Each new site is its own module under `src/lib/ai/diagnostics/v5/` with a Zod schema, a canned-text fallback, and a unit test asserting the hard never-allowed list. Vision sites (6, 7) are lazy-loaded on user drill-in (cost optimization per master Section 17). Site 8 (cluster) runs once per analyzer tick when ≥2 funnel-stage findings fire, using a stronger model (Sonnet-tier) per master Section 16.

### From Section 17 — diagnostic services (verbatim, binding)

> **Injected as dependencies (analyzer stays pure / testable).**

> **lp_failure waterfall (D1-D4 deterministic, then LLM):**
> - D1 — Pixel health (derived heuristic v1: LPV/outbound_click ratio. <50% = "may not be firing reliably," <30% = "likely broken/blocked." Real Meta diagnostic API integration deferred to v1.1+)
> - D2 — URL availability (HEAD request + redirect chain + 4xx/5xx check)
> - D3 — Page speed via PSI API (mobile LCP, Speed Index, TTFB)
> - D4 — Mobile/desktop split from `campaign_metrics_breakdowns`
> - D5 — LLM (only when D1-D4 pass)

> **atc_failure stack:** PDP availability, PDP page speed, inventory check via Shopify API, LLM PDP-mismatch judgment.

> **checkout_friction stack:** Checkout availability, checkout page speed, LLM checkout-friction judgment.

> **Caching layer:** 24h cache on all diagnostic results.

> **Run discipline:** D1-D4 prophylactically when funnel-failure trigger fires (so user sees deterministic root cause immediately). Vision LLM lazy-loaded on user drill-in.

Phase F implements **all** D1-D4 deterministic services + the three diagnostic LLM stacks. Each diagnostic service is a separate module under `src/services/diagnostics/`, dependency-injected into the analyzer per master Section 11. The 24h cache is in-memory per cron run + persisted to `diagnosis_results.signal_data.diagnostic_cache` keyed by URL/pixel — no new table per Section 26.

### From Section 21 — telemetry and folklore validation (verbatim, binding)

> **New table: `folklore_validation_log` (append-only).** [shipped in Phase A]

> **Weekly cron populates the table** (locked vs real-time). Reads diagnosis_results rows where rule_confidence_at_fire = LOW or MEDIUM, joins with metrics + user_action + outcome.

> **Outcome classifications per rule type** (defined in playbook code, locked v1 with revision allowed): "Rule was right" / "Rule was wrong" / "Ambiguous". Effect-size measurements where applicable.

> **Quarterly review process: manual SQL queries by founder.** Automation deferred to later.

> **LLM telemetry separate from folklore log:** logged on every LLM call (call_site, model, input/output sizes, validation result, latency, cost). Correlated with decision_log outcomes to evaluate LLM diagnostic quality.

Phase F lands the weekly folklore cron + the LLM telemetry table writes. The table itself shipped in Phase A. Folklore cron schedule: `0 6 * * 1` (Mondays 06:00 UTC, 1h after the existing pixel-health cron added in Phase D). LLM telemetry rides on a new lightweight log table — **wait** — per anti-pattern Section 26 ("Don't create new tables"), LLM telemetry writes to a JSONB column on existing rows: each `lifecycle_actions` row carrying an LLM-generated recommendation gets `llm_telemetry` appended to `signal_data` JSONB. No new table.

### From Section 23 — locked vs deferred (verbatim, binding)

> **Deferred to v1.1+:**
> - Real Meta pixel diagnostic API integration (vs derived heuristic)
> - Denormalized per-angle / per-hook tables
> - Real-time validation dashboards
> - Automated confidence-upgrade pipeline
> - v4 plan migration (v4 plans become read-only legacy; user must regenerate to opt into v5)
> - Blot-detected industry mismatch (vs user-initiated only)

Phase F honors every deferral. v4 plans continue running through the legacy `DIAGNOSIS_RULES` + `evaluateContingencies` path; v5 plans run through the diagnostic tree. The branch is `isV5Plan(plan.plan_data)` (already shipped in Phase C `planViewModel.js`).

### From Section 25 — wire map (verbatim, binding)

> **Critical rule: extend these files, do not create parallel ones.**

| `src/services/analysis/evaluateCheckpoints.js` | EXTEND into the unified analyzer. Replace contingency triggers with diagnostic tree branches. Compute funnel state at 3 granularities. |
| `src/services/analysis/processUser.js` | EXTEND to call new analyzer outputs |
| `src/services/analysis/recordOutcome.js` | REWRITE: outcome window from action-type table, funnel-stage-aware verdict, feeds back into analyzer |
| `src/services/analysis/lifecycleUpsert.js` | EXTEND with new finding states + meta_learning_impact + re_evaluation_schedule |
| `src/services/analysis/fetchCampaignHealthData.js` | EXTEND with new column reads (already done in Phase D for transformMetrics; this file may need similar treatment) |
| `src/services/analysis/transformMetrics.js` | EXTEND with new fields [done in Phase D] |
| `src/lib/ai/tools/analyzeAdPerformance.js` | EXTEND or wrap to feed cluster findings |
| `src/lib/ads/business/buildScalePauseRules.js` | KEEP — feeds branch_points |
| `src/lib/ads/business/shouldSurfaceRecommendation.js` | KEEP unchanged — works for v5 finding lifecycle |
| `src/lib/ads/business/profitabilityCheck.js` | EXTEND for live recompute against actuals |
| `src/hooks/plan/usePlanDashboardData.js` | EXTEND for v5 fields (funnel_states at 3 granularities, findings, cluster recommendations) |
| `src/components/.../PlanBriefView/FunnelChart.jsx` | REDESIGN as live monitoring with severity per stage [Phase C scaffolded; F wires] |
| `src/components/.../PlanBriefView/MonitoringSection.jsx` | EXTEND with unified timeline (past + user actions + future scheduled) |
| `src/components/.../PlanBriefView/Timeline.jsx` | EXTEND to read dynamic plan_checkpoints with anchored_to_action_id |
| `src/components/.../PlanBriefView/AdvancedDetails.jsx` | REWIRE to read campaign_plans.audit_log |
| `src/components/.../PlanTab/` | EXTEND with PlanInputDriftBanner + PlanRegenerationReview |

Phase F touches every row marked EXTEND / REWRITE / REDESIGN / REWIRE and **does not modify** rows marked KEEP. The three diagnosis files (`diagnosis/rules.js`, `diagnosis/runDiagnosis.js`, `diagnosis/safetyGates.js`) are **gated** in Phase F — they continue to run for v4 plans only.

### From Section 26 — anti-patterns (verbatim, binding)

> - **Don't create a new analyzer service.** Extend `evaluateCheckpoints.js`. The unified analyzer = `evaluateCheckpoints.js` + diagnostic tree.
> - **Don't create new tables when columns suffice.** v5 adds exactly 2 new tables [shipped in Phase A]; beyond those, new tables are anti-pattern.
> - **Don't create new context providers.** v5 reads from existing `WorkspaceContext`.
> - **Don't create new SWR hooks for plan data.** Extend `usePlanDashboardData.js`.
> - **Don't create new playbook files for kill/scale rules.** Extend existing `scalingDecisionPlaybook.js`, `creativeFatiguePlaybook.js`.
> - **Don't write a new pixel health diagnostic from scratch.** Use the derived heuristic (LPV/outbound_click ratio) per Section 17.
> - **Don't ship threshold values without source comments.** `// Source: ... | confidence: HIGH/MEDIUM/LOW` on every constant.
> - **Don't let the LLM output numerical thresholds, bands, or budgets.** Hard-fail validation if it does.
> - **Don't expand LLM tool args beyond Section 16's call sites.** The 8 call sites are exhaustive for v1.
> - **Don't surface bands as "Meta says X."** Use the L1-L7 source attribution, not Meta-attribution.
> - **Don't side-by-side conflict cards.** Stack-vertical for consistency.

Phase F adds **zero** new tables, **zero** new context providers, **zero** new SWR hooks for plan data (extends `usePlanDashboardData.js`), **zero** new playbook files (extends `scalingDecisionPlaybook.js` if needed via additive exports). Every new constant in this phase is source-tagged. Every LLM call site enforces the hard never-allowed list via Zod + post-validation. Conflict UI is stack-vertical.

### From Section 22 — build phasing (verbatim)

> **Tracer-bullet recommendation:** for Phases D-F, build hook_failure end-to-end first across all backend phases before adding other branches. Validates architecture cheaply on one slice. Other branches follow as breadth additions on the same skeleton.

Phase F follows this discipline strictly. The build session implements `hook_failure` end-to-end first (branch trigger → analyzer wiring → finding persistence → recommendation row → re-evaluation cadence → UI severity → folklore log → LLM call site #4). Once that vertical slice is green, the other 10 branches land as breadth on the same skeleton.

---

## 2. Files to extend

All paths absolute from repo root. Each row lists the extension purpose.

### Analyzer core (master Section 11 + Section 25)

| Path | LOC today | Extension purpose |
|---|---|---|
| `src/services/analysis/evaluateCheckpoints.js` | 992 | EXTEND into the unified analyzer entry point. For v5 plans (`isV5Plan(plan.plan_data)`), import + invoke `runV5Analyzer()` (the new pure function in `src/services/analysis/v5/analyzer.js`); persist its outputs (findings, per-ad findings, conflict findings, observability state) via the extended `lifecycleUpsert.js`; trigger checkpoint recompute when applicable; trigger drift-detection notifications. For v4 plans, the existing `evaluateContingencies` + `evaluateScheduledCheckpoints` path runs unchanged. The 5 hardcoded contingency triggers (`cpa_above_150pct`, etc.) stay alive for v4 plans only; v5 plans never hit them. **Net file growth budget: +200 LOC max** (most logic lives in the `v5/` modules; this file orchestrates). |
| `src/services/analysis/processUser.js` | 323 | EXTEND to thread Phase D's `pixel_health_snapshots` reads, the Phase E `resolveBenchmarks` output, and the Phase B v5 plan record into the per-campaign loop and onward to the analyzer. Add a v5-vs-v4 branch in the per-campaign block: v5 plans skip the legacy `runDiagnosis` call (the diagnostic tree replaces it) but keep the existing health scoring + lifecycle persistence + notification creation. |
| `src/services/analysis/recordOutcome.js` | 63 | **REWRITE** per master Section 25. New behavior: (1) measurement window per `decision_log` row reads from `actionTypeTable` keyed by `lifecycle_actions.action_type` (replaces hardcoded 72h); (2) outcome verdict is funnel-stage-aware — for an action targeting a specific stage (e.g., `creative_rotation` targeting hook stage), the verdict measures the targeted stage's recovery vs band, not just ROAS; (3) outcomes feed back into the analyzer via a new `previousOutcomes` payload threaded into `runV5Analyzer` so that `auto_resolved_after_action` finding states can be detected. Existing `decision_log` columns suffice — no schema change. |
| `src/services/analysis/lifecycleUpsert.js` | 96 | EXTEND with: (a) write `re_evaluation_schedule`, `suppression_until`, `meta_learning_impact` columns from the action-type table per recommendation; (b) accept v5 finding lifecycle states (`auto_resolved`, `auto_resolved_after_action`, `auto_resolved_with_new_reasoning`, `regressed`) and write them to `diagnosis_results.status`; (c) stable-ID dedup — when a finding with the same stable ID exists in `open` state, update it in place; do not insert a duplicate row. (d) `regression_of` linkage when re-firing after an `auto_resolved`. |
| `src/services/analysis/fetchCampaignHealthData.js` | 38 | EXTEND with reads of `pixel_health_snapshots` (latest snapshot per pixel) and `lifecycle_actions` (recent rows for suppression-aware analysis) — both fed into the analyzer's `playbooks_at_version` + `diagnosticServices` payload. Existing reads stay. |
| `src/services/analysis/buildDiagnosisMetrics.js` | (verify LOC) | EXTEND to expose v5 funnel-stage observed rates (`hook_rate_pct`, `ctr_pct`, `lpv_per_click_pct`, `atc_per_lpv_pct`, `purchase_per_atc_pct`) computed from the Phase D v5 columns. v4 fields stay. |
| `src/lib/ads/business/profitabilityCheck.js` | 215 | EXTEND with `recomputeProfitabilityFromActuals({ plan, observed })` → returns updated profitability verdict for live monitoring. Existing pre-launch function stays. New function reuses the same alternatives logic. |
| `src/lib/ai/tools/analyzeAdPerformance.js` | (verify LOC) | EXTEND or wrap so the cluster LLM call site (#8) can pull per-ad context when stitching a holistic narrative. The chat tool surface stays unchanged. |

### Findings + recommendations + lifecycle (master Section 12)

| Path | Extension purpose |
|---|---|
| `src/lib/ads/business/shouldSurfaceRecommendation.js` (140 LOC) | KEEP per wire map. Verify v5 finding lifecycle states (open / user_actioned / auto_resolved / regressed / user_dismissed) interact correctly with the existing snooze + dedup logic; add tests confirming this. No behavior change required. |
| `src/lib/ads/business/buildScalePauseRules.js` (128 LOC) | KEEP per wire map. v5 `scale_signal` and `kill_signal` branches reference the constants exported from this file. If a constant needs adding for the kill_signal Meta-starvation 5% threshold (per master Section 10), add as additive export with source comment; do not modify existing constants. |
| `src/lib/ads/business/detectPhaseTransition.js` (48 LOC) | KEEP per wire map — feeds `campaign_health_scores` independently of the analyzer. |

### Hooks + UI (Phase C scaffolding → live wiring)

| Path | Extension purpose |
|---|---|
| `src/hooks/plan/usePlanDashboardData.js` | EXTEND `dashboard.v5` (already added in Phase C) with: (a) `analyzerSnapshot` (latest `AnalyzerResult` for the campaign — fetched via SWR from a new API route below); (b) `findings[]` from `diagnosis_results` filtered to this plan + `open|user_actioned|regressed` states; (c) `recommendations[]` from `lifecycle_actions` filtered to this campaign + `pending` status; (d) `conflicts[]` derived from findings. v4 path runs unchanged when `dashboard.isV5` is false. |
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/V5FunnelTable.jsx` | EXTEND each `FunnelBandRow` row to receive real `observedPct`, real `severityClass` from `severity.js` (Phase C shipped this unwired), and the `unmeasured` dispatch when the stage's `requires` declaration fails per `pixel_health_snapshots` EMQ scores. Phase C rendering is preserved; only the inputs change. |
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/FunnelBandRow.jsx` | EXTEND props to accept `observedPct` (currently always `null` per Phase C) and `unmeasuredReason` (string explaining which prereq failed). Color/severity rendering already shipped in Phase C. |
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/BandSourceDrillIn.jsx` | EXTEND drill-in to surface `likely_consequence_of` chain when present, per-ad-set breakdown when `ad_set_count > 1`, per-ad breakdown rolled up from `per_ad_findings`, and the cluster finding for the stage if one exists. |
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/FindingsQueueEmpty.jsx` | EXTEND or replace with a `FindingsQueue.jsx` (new — see Section 3) when findings are present. The empty-state stays for the empty case. |
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/MonitoringSection.jsx` | EXTEND per wire map to render the unified Timeline (past immutable + user_action events + future scheduled checkpoints from `plan_checkpoints` with the Phase A `anchored_to_action_id` and `status` columns). The `@deprecated since 5.0` JSDoc shipped in Phase C is removed for v5 plans (the component now serves v5 too); v4 plans continue rendering the legacy timeline. |
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/Timeline.jsx` | EXTEND per wire map to read dynamic `plan_checkpoints` with `anchored_to_action_id`. v4 hardcoded checkpoint timeline path stays for v4 plans. |
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/AdvancedDetails.jsx` | REWIRE per wire map to read `campaign_plans.audit_log` JSONB instead of `SAMPLE_HISTORY`. The Phase C `@deprecated` JSDoc on `SAMPLE_HISTORY` is now actionable — replace it with the real read. |
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanTab/` | EXTEND per wire map with two new sub-components (`PlanInputDriftBanner.jsx`, `PlanRegenerationReview.jsx`) detailed in Section 3 below. |

### Cron orchestrators (master Section 21)

| Path | Extension purpose |
|---|---|
| `src/app/api/cron/sync-metrics/route.js` | EXTEND only if needed for the analyzer's data-availability gate. The existing route already calls `processUserPipeline` per user; no orchestration change expected. Verify pre-flight that `evaluateCheckpoints` is still called per the existing path. |
| `vercel.json` | ADD a 5th cron entry for the folklore validation log writer: `{ "path": "/api/cron/sync-folklore-validation", "schedule": "0 6 * * 1" }` (Mondays 06:00 UTC, 1h after the Phase D pixel-health cron at 05:00 UTC). |

---

## 3. Files to create

All paths absolute from repo root. Each new module ≤ 80 LOC per `CLAUDE.md` unless noted with explicit deviation rationale.

### Analyzer module (master Section 11 — pure function)

| Path | Purpose | Approx LOC budget |
|---|---|---|
| `src/services/analysis/v5/analyzer.js` | Top-level pure function `runV5Analyzer({ plan, observed, playbooksAtVersion, diagnosticServices, previousOutcomes, recentActions, pixelHealth })` returning the `AnalyzerResult` shape from master Section 11. Orchestrates the 11 branches in the locked order (1-3 sequential, 4-8 parallel, 9-10, then 11), computes funnel state at 3 granularities, attaches `likely_consequence_of`, packages observability. Side-effect free. | ≤ 120 (justified deviation: orchestrator, must stay one file; sub-logic delegated to branch modules below) |
| `src/services/analysis/v5/computeFunnelStates.js` | Pure function. Aggregates observed metrics into per-stage funnel states at campaign, ad-set, and ad granularity. Uses Phase E `buildExpectedFunnelBands` for expected; Phase D v5 columns for observed; Phase C `severity.js` for the severity flag. | ≤ 80 |
| `src/services/analysis/v5/dispatchUnmeasured.js` | Pure function. For each stage's `requires` declaration (Phase B), checks `pixelHealth` (latest `pixel_health_snapshots` row) against EMQ thresholds from master Section 5. Returns `state: "unmeasured"` + reason when prereqs fail. | ≤ 60 |
| `src/services/analysis/v5/findStableId.js` | Pure function. Deterministic hash producing a stable finding ID from `(plan_id, branch_id, affected_target, plan_version)`. Same inputs → same ID across ticks. | ≤ 40 |
| `src/services/analysis/v5/findConflicts.js` | Pure function implementing the 4 conflict types from master Section 13. Returns `conflict_finding[]` rows. Suppression-aware: reads `recentActions` (lifecycle_actions with `suppression_until > now()`) and skips conflicts whose recommended action is currently suppressed. | ≤ 80 |
| `src/services/analysis/v5/applyLikelyConsequence.js` | Pure function. After branches 4-8 evaluate, walks the funnel chain and annotates downstream findings with `likely_consequence_of: [upstream_branch_id]` per master Section 10. | ≤ 50 |

### Diagnostic tree branches (11 modules — master Section 10)

Each branch module exports `{ branchId, evaluate({ plan, observed, services, recentActions }) → branchResult | null }`. Branch result shape is uniform: `{ branch_id, fired_at, trigger_rule, affected_stage, severity, finding, recommendations[], next_evaluation_in_hours, resolution_state, signal_data }`.

| Path | Branch | Approx LOC |
|---|---|---|
| `src/services/analysis/v5/branches/inputDrift.js` | 1. `input_drift` | ≤ 80 |
| `src/services/analysis/v5/branches/observabilityFailure.js` | 2. `observability_failure` (reads `pixel_health_snapshots` EMQ scores) | ≤ 80 |
| `src/services/analysis/v5/branches/deliveryFailure.js` | 3. `delivery_failure` | ≤ 80 |
| `src/services/analysis/v5/branches/hookFailure.js` | 4. `hook_failure` (tracer-bullet) | ≤ 80 |
| `src/services/analysis/v5/branches/clickFailure.js` | 5. `click_failure` | ≤ 80 |
| `src/services/analysis/v5/branches/lpFailure.js` | 6. `lp_failure` (calls D1-D4 deterministic services + lazy LLM #6) | ≤ 80 |
| `src/services/analysis/v5/branches/atcFailure.js` | 7. `atc_failure` (PDP availability/speed + lazy LLM #7) | ≤ 80 |
| `src/services/analysis/v5/branches/checkoutFriction.js` | 8. `checkout_friction` (checkout availability/speed + lazy LLM #7) | ≤ 80 |
| `src/services/analysis/v5/branches/scaleSignal.js` | 9. `scale_signal` (reuses `scalingDecisionPlaybook.evaluateScaleReadiness`) | ≤ 80 |
| `src/services/analysis/v5/branches/killSignal.js` | 10. `kill_signal` (CPA > 2× target 5d + Phase D `computeSpendShare` < 5% + 1000+ imp) | ≤ 80 |
| `src/services/analysis/v5/branches/index.js` | Barrel export + ordered branch list per master Section 10 | ≤ 30 |

### Per-ad findings (master Section 12 — hybrid per-ad)

| Path | Purpose | Approx LOC |
|---|---|---|
| `src/services/analysis/v5/perAdFindings/fatigue.js` | Fatigue per ad — reuses `creativeFatiguePlaybook` thresholds | ≤ 60 |
| `src/services/analysis/v5/perAdFindings/metaStarvation.js` | Per-ad spend share < 5% over 3d (Phase D `computeSpendShare`) | ≤ 50 |
| `src/services/analysis/v5/perAdFindings/qualityRanking.js` | Quality / engagement / conversion ranking from Meta insights | ≤ 60 |

### Diagnostic services (master Section 17 — D1-D4 + caches)

| Path | Purpose | Approx LOC |
|---|---|---|
| `src/services/diagnostics/pixelHealthDerived.js` | D1. Reads observed `landing_page_views` and `outbound_clicks` for the campaign window; computes LPV/click ratio; returns `{ status: "ok" \| "may_not_fire_reliably" \| "likely_broken" }` per master Section 17 thresholds (50% / 30%). | ≤ 60 |
| `src/services/diagnostics/urlAvailability.js` | D2. HEAD request + redirect chain + 4xx/5xx check on the destination URL. Returns structured result. 24h in-memory cache keyed by URL. | ≤ 70 |
| `src/services/diagnostics/pageSpeed.js` | D3. Calls Google PSI API for mobile LCP / Speed Index / TTFB. Caches per URL 24h. Requires `PSI_API_KEY` env var; if missing, returns `{ status: "skipped", reason: "missing_api_key" }`. | ≤ 80 |
| `src/services/diagnostics/mobileDesktopSplit.js` | D4. Reads `campaign_metrics_breakdowns` for the window; returns CTR/CVR per device. | ≤ 60 |
| `src/services/diagnostics/pdpAvailability.js` | atc_failure stack — HEAD on PDP URL. | ≤ 50 |
| `src/services/diagnostics/checkoutAvailability.js` | checkout_friction stack — HEAD on checkout URL when known. | ≤ 50 |
| `src/services/diagnostics/inventoryCheck.js` | atc_failure stack — Shopify inventory check when Shopify integration connected. Returns `{ status: "in_stock" \| "out_of_stock" \| "low_stock" \| "skipped" }`. | ≤ 70 |
| `src/services/diagnostics/diagnosticCache.js` | In-memory 24h cache shared by all diagnostic services. Per master Section 17. | ≤ 50 |
| `src/services/diagnostics/index.js` | Barrel export + `buildDiagnosticServices()` factory used by `evaluateCheckpoints.js` to inject into the analyzer. | ≤ 40 |

### LLM call sites (master Section 16 — sites 3-8)

| Path | Site | Approx LOC |
|---|---|---|
| `src/lib/ai/diagnostics/v5/conflictOptionText.js` | Site 3 — cosmetic per-option reasoning | ≤ 60 |
| `src/lib/ai/diagnostics/v5/hookFailureLlm.js` | Site 4 — root-cause hypothesis + 3 hook variants | ≤ 80 |
| `src/lib/ai/diagnostics/v5/clickFailureLlm.js` | Site 5 — body/offer judgment (LOW confidence per research) | ≤ 80 |
| `src/lib/ai/diagnostics/v5/lpMessageMatchLlm.js` | Site 6 — vision LP ↔ creative message-match (lazy) | ≤ 80 |
| `src/lib/ai/diagnostics/v5/pdpCheckoutLlm.js` | Site 7 — vision PDP/checkout mismatch (lazy) | ≤ 80 |
| `src/lib/ai/diagnostics/v5/holisticClusterLlm.js` | Site 8 — cluster narrative (Sonnet-tier) | ≤ 80 |
| `src/lib/ai/diagnostics/v5/sharedGuards.js` | Hard never-allowed list enforcement: `assertNoNumericLeak`, `assertCitationPresent`, `assertWithinFixLeverList`. Used by every site above. | ≤ 80 |
| `src/lib/ai/diagnostics/v5/cannedFallbacks.js` | Per-site canned text used when LLM call fails validation twice. | ≤ 80 |

### Action-type table + plan-checkpoint recompute (master Sections 14-15)

| Path | Purpose | Approx LOC |
|---|---|---|
| `src/lib/ads/business/actionTypeTable.js` | The 23-row table from master Section 15 verbatim. Each row: `{ actionType, metaLearningImpact, confidence, suppressFindingsOn[], reEvaluateAtDays[], source: "BLOT-V5-ARCHITECTURE.md §15" }`. Source comment per anti-pattern. | ≤ 80 |
| `src/services/analysis/v5/recomputePlanCheckpoints.js` | Class A/B/C event recompute per master Section 14. Reads current `plan_checkpoints`; marks future rows `superseded`; computes new array anchored to event; writes new rows; appends `timeline_reshape` entry to `campaign_plans.audit_log`. Idempotent on the same trigger. | ≤ 80 |

### Source-inputs drift detection (master Section 4)

| Path | Purpose | Approx LOC |
|---|---|---|
| `src/services/analysis/v5/detectInputDrift.js` | Compares `plan_data.source_inputs_snapshot` against current brandKit + product + pixel; returns `{ drifted: boolean, affectedDimensions: string[] }`. Drives the `input_drift` branch + the PlanInputDriftBanner. | ≤ 70 |

### Folklore validation log writer (master Section 21)

| Path | Purpose | Approx LOC |
|---|---|---|
| `src/services/analysis/v5/folkloreValidator.js` | Pure function. For each diagnosis_results row with `rule_confidence_at_fire IN ("low","medium")` fired ≥5d / ≥7d / ≥14d ago without complete post-state, computes the post-state metrics window, classifies `outcome_classification`, returns `folklore_validation_log` insert payload. | ≤ 80 |
| `src/app/api/cron/sync-folklore-validation/route.js` | Vercel cron route (mirrors `sync-pixel-health` shape). Iterates active users; calls `folkloreValidator` for each; upserts into `folklore_validation_log`. | ≤ 60 |

### API route + UI sub-components (Phase C extensions)

| Path | Purpose | Approx LOC |
|---|---|---|
| `src/app/api/campaigns/[id]/analyzer/route.js` | GET endpoint serving the latest `AnalyzerResult` for a campaign. Reads from `diagnosis_results` + `lifecycle_actions` + `pixel_health_snapshots` + `campaign_health_scores`; assembles the AnalyzerResult shape; returns JSON for the SWR fetcher in `usePlanDashboardData.js`. | ≤ 80 |
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/FindingsQueue.jsx` | Renders the findings queue (live counterpart to `FindingsQueueEmpty.jsx`). Per master Section 20: cluster finding cards with severity icon + stage + confidence label + narrative + per-step approve/skip action sequence. | ≤ 80 |
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/ConflictCard.jsx` | Stack-vertical conflict card per master Section 13. Shows both options with reasoning per option. No Blot recommendation between them. | ≤ 80 |
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/PerAdFindings.jsx` | Renders the `per_ad_findings` array (fatigue, Meta starvation, quality ranking). | ≤ 60 |
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanTab/PlanInputDriftBanner.jsx` | Yellow banner when `source_inputs_snapshot` diverges. Renders the affected dimensions + "Re-analyze with [new value]" button. Per master Section 4 + Section 20. | ≤ 60 |
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanTab/PlanRegenerationReview.jsx` | Replaces FunnelChart during pending-confirmation. Shows structural diff (target CPA shift, band shifts, audience changes, constraint regime changes, audit trail). Confirm / revert buttons. Per master Section 4 + Section 20. | ≤ 80 |

### Tests (this list is non-exhaustive; full coverage in Section 6)

| Path | Purpose |
|---|---|
| `src/services/analysis/v5/__tests__/analyzer.test.js` | Top-level analyzer contract tests |
| `src/services/analysis/v5/branches/__tests__/*.test.js` | One test file per branch (11 files) |
| `src/services/analysis/v5/__tests__/findConflicts.test.js` | All 4 conflict types covered |
| `src/services/analysis/v5/__tests__/recomputePlanCheckpoints.test.js` | Class A/B/C events |
| `src/services/analysis/v5/__tests__/detectInputDrift.test.js` | All 4 dimensions of drift |
| `src/services/analysis/v5/__tests__/folkloreValidator.test.js` | LOW/MEDIUM filter + 5/7/14d windows + 3 outcome classifications |
| `src/lib/ai/diagnostics/v5/__tests__/*.test.js` | One per call site — assert hard never-allowed list, schema validation, canned fallback |
| `src/services/diagnostics/__tests__/*.test.js` | One per service |

---

## 4. Files to deprecate

**No file deletions in Phase F.** v4 plans continue to flow through the legacy paths.

### `@deprecated since 5.0` JSDoc markers added at:

| Path | Marker target |
|---|---|
| `src/services/analysis/diagnosis/rules.js` (10 `DIAGNOSIS_RULES`) | JSDoc above the array: "Legacy v4 diagnosis rules. v5 plans use the diagnostic tree under `src/services/analysis/v5/branches/`. This array continues to fire for v4 plans only via `runDiagnosis` gated behind `!isV5Plan(plan.plan_data)`. Removed in v5.1 once v4 plans are migrated or sunset." |
| `src/services/analysis/diagnosis/runDiagnosis.js` | JSDoc on `runDiagnosis` export: "Legacy v4 diagnosis orchestrator. v5 plans skip this path; see `src/services/analysis/v5/analyzer.js`." |
| `src/services/analysis/evaluateCheckpoints.js` `evaluateContingencies` (the 5 hardcoded triggers) | JSDoc on the function: "Legacy v4 contingency triggers. v5 plans skip these and run the diagnostic tree instead." |

### Legacy `recordOutcome.js` 72h hardcoded constant

The `OUTCOME_DELAY_MS` constant is rewritten — not deprecated. The replacement is a per-action-type lookup against `actionTypeTable.js`. Source comment on the new path: "v5: outcome window comes from action-type table per master §15. The legacy 72h was a v4 simplification."

### Files NOT deprecated in Phase F (despite tempting)

- `shouldSurfaceRecommendation.js` — KEEP per wire map. v5 lifecycle states reuse the existing snooze + dedup logic.
- `buildScalePauseRules.js` — KEEP per wire map. Additive constant adds only if needed for kill_signal Meta-starvation 5% threshold.
- `detectPhaseTransition.js` — KEEP per wire map. Feeds `campaign_health_scores` independently of analyzer.
- `pastCampaignBlending.js` — KEEP. Phase E generalized it; Phase F doesn't touch it.
- `resolveBenchmarks.js` — KEEP. Phase E built it; Phase F consumes it via `usePlanDashboardData.js` extension.
- The v4 `Timeline.jsx` / `MonitoringSection.jsx` / `AdvancedDetails.jsx` paths — KEEP for v4 plans. v5 paths added alongside (the EXTEND in Section 2).
- `branding.learning_signals` / `branding.calibrated_metrics` columns — Phase E owns these deprecation markers; Phase F does not touch.

---

## 5. Schema migrations needed

**None.** Phase A landed every column the analyzer reads or writes:

- `diagnosis_results.status` — extended CHECK admits the 4 new lifecycle states.
- `lifecycle_actions.action_type` — extended CHECK admits the 22 v5 action types + `detected_user_action` legacy.
- `lifecycle_actions.re_evaluation_schedule`, `suppression_until`, `meta_learning_impact` — present.
- `plan_checkpoints.anchored_to_action_id`, `supersedes`, `projected_state`, `status` — present.
- `pixel_health_snapshots` — present (Phase D writes weekly).
- `folklore_validation_log` — present.
- `campaign_health_scores` — append-only with `date` column.
- All v5 funnel columns on `campaign_metrics_daily` + `campaign_funnel_daily` — present (Phase D writes).
- `campaign_plans` v5 top-level columns + JSONB fields — present (Phase B writes).

If during build the session feels a new column is needed, **stop and confirm**. Per master Section 26: additive only. Phase E established a precedent for one-column repair migrations when a defect is discovered (the unique-constraint repair in `20260430_v5_platform_benchmarks_unique_constraint.sql`); the same precedent applies here only if a Phase A column is genuinely insufficient. The default expectation: zero migrations.

---

## 6. Test surface

### New unit tests under `src/services/analysis/v5/__tests__/`

- **`analyzer.test.js`** — top-level contract:
  - Pure function: identical inputs produce identical outputs across runs.
  - `AnalyzerResult` shape contains all keys from master Section 11.
  - Branches 1-3 evaluated sequentially; branch 1 firing skips 2-3.
  - Branches 4-8 evaluated in parallel; multiple firing simultaneously is the norm.
  - `likely_consequence_of` annotation set when stage N + N-1 both fail.
  - Stable IDs are deterministic and match across two analyzer calls with same inputs.
  - `previousOutcomes` payload threading correctly drives `auto_resolved_after_action` detection.
  - v4 plan input → analyzer returns a `{ skipped: true, reason: "v4_plan" }` sentinel and does no work.
- **`computeFunnelStates.test.js`** — three granularities (campaign, ad-set, ad); stages-for-static skips hook; mixed creatives shows hook as `unmeasured` for static portion per master Section 5.
- **`dispatchUnmeasured.test.js`** — every `requires` declaration vs every EMQ failure mode; `pixelHealth` null → all stages `unmeasured`.
- **`findConflicts.test.js`** — all 4 conflict types from master Section 13; suppression-aware (active suppression → conflict skipped); empty findings → empty conflicts.
- **`applyLikelyConsequence.test.js`** — N-1/N chain; multiple chained failures (N-2 → N-1 → N); no chain when only one stage fails.
- **`detectInputDrift.test.js`** — all 4 dimensions: industry change, sub-niche change, AOV/margin override, pixel reconnect; no-drift case; partial drift (one dimension only).
- **`recomputePlanCheckpoints.test.js`** — Class A: user actioned change shifts only future checkpoints; past stays. Class B: auto-resolved finding triggers regime shift. Class C: pixel reconnect triggers full reshape. Idempotent re-run on same trigger.
- **`folkloreValidator.test.js`** — LOW + MEDIUM rules included; HIGH excluded; 5d / 7d / 14d windows; 3 outcome classifications; user-action linkage.

### Per-branch tests (one file per branch)

Each branch test asserts: trigger fires when conditions met; trigger does NOT fire when conditions not met; output shape conforms to `branchResult` contract; suppression honored when relevant; `next_evaluation_in_hours` set per master Section 15 cadence; `signal_data` includes the deterministic diagnostic from the matching `services/diagnostics/` module.

For `hook_failure` (the tracer-bullet branch), additional integration test: full pipeline from observed metrics → branch fire → finding insert → recommendation insert → re-evaluation cadence write → folklore log eligibility.

### LLM call site tests (one file per site, 6 files)

Each test asserts:
- Schema validation rejects responses missing required fields.
- Hard never-allowed list enforced: numeric leak (CPA / band / budget) → hard fail.
- Citation-required: response missing `evidence` → hard fail with retry then canned fallback.
- Canned fallback is returned when both LLM attempts fail validation.
- Caching contract: cache hit returns identical output without calling the model.
- Telemetry written to `lifecycle_actions.signal_data.llm_telemetry` per call.

### Diagnostic service tests (one per service)

- `pixelHealthDerived.test.js` — 50% / 30% boundaries from master Section 17.
- `urlAvailability.test.js` — 200, 301-chain, 404, 500, timeout, network error.
- `pageSpeed.test.js` — PSI mock; missing API key → `skipped`.
- `mobileDesktopSplit.test.js` — empty breakdowns; mobile-only; balanced; desktop-only.
- `pdpAvailability.test.js`, `checkoutAvailability.test.js` — same shape as `urlAvailability`.
- `inventoryCheck.test.js` — Shopify mock; integration absent → `skipped`.
- `diagnosticCache.test.js` — TTL boundary; cache key uniqueness.

### Integration tests

- **End-to-end v5 cron tick test** (`src/services/analysis/v5/__tests__/cronTick.integration.test.js`) — fixture v5 plan + fixture observed metrics + fixture pixel_health_snapshot → run analyzer → assert `diagnosis_results` rows written with branch IDs from master Section 10; assert `lifecycle_actions` rows carry `re_evaluation_schedule` and `meta_learning_impact`; assert no v4 `DIAGNOSIS_RULES` rows written; assert `campaign_health_scores` row appended (not upserted); assert checkpoint recompute when applicable.
- **End-to-end v4 cron tick test** — fixture v4 plan → analyzer skipped → existing `runDiagnosis` path runs → existing 10 `DIAGNOSIS_RULES` keys appear in `diagnosis_results.rule_key`. Regression coverage: v4 path is not broken.

### Extended existing tests

- `evaluateCheckpoints.test.js` (verify exists; create if missing) — branch on `isV5Plan`; v4 path unchanged; v5 path delegates to analyzer.
- `processUser.test.js` (verify exists; create if missing) — analyzer payload threaded correctly.
- `recordOutcome.test.js` (verify exists; create if missing) — outcome window per action type; funnel-stage-aware verdict; feedback to analyzer.
- `lifecycleUpsert.test.js` — stable-ID dedup; `re_evaluation_schedule` write; `regression_of` linkage.

### Pre-existing failing tests

After Phase E, the suite is at **0 pre-existing failures** (Phase E resolved the 3 `resolveBenchmarks.test.js` failures). Phase F target: stay at 0 pre-existing failures.

### Run discipline

`npm test` after every commit. Single-file run with `npx vitest run path/to/file.test.js` while iterating. `npm run lint` clean (warnings allowed at Phase A baseline of 16; no new errors).

---

## 7. Explicit non-goals

The following are **out of scope for Phase F**. Build session must not do these even if tempting.

1. **v4 plan migration to v5.** Master Section 23: "v4 plans become read-only legacy; user must regenerate to opt into v5." Phase F honors this — v4 plans continue running through the legacy `runDiagnosis` + `evaluateContingencies` paths. No conversion utility.
2. **Real Meta pixel diagnostic API integration.** Master Section 17 + Section 23: "Real Meta diagnostic API integration deferred to v1.1+." Phase F uses the derived heuristic (LPV/outbound_click ratio) only. Build session must NOT call any Meta diagnostic endpoint.
3. **Blot-detected industry mismatch.** Master Section 4 + Section 23: v1 covers user-initiated changes only. Phase F's `detectInputDrift` reads only the snapshot vs current static profile values; it does NOT analyze observed performance signals to infer industry mismatch.
4. **Denormalized per-angle / per-hook tables.** Master Section 18 + Section 23: deferred to v1.1+. Phase F uses Phase D's read-time `computePerAngleRollup` only. No new table.
5. **Real-time validation dashboards.** Master Section 23: deferred. Folklore log is weekly cron only; no real-time UI surface in Phase F.
6. **Automated confidence-upgrade pipeline.** Master Section 21 + Section 23: "Quarterly review process: manual SQL queries by founder." Phase F writes the log; founder reads it manually. No promotion automation.
7. **Sunset of any playbook versions.** Master Section 2: "Strategy A: keep all playbook versions indefinitely (no sunsetting in v1)."
8. **New context providers, new SWR hooks beyond `usePlanDashboardData` extension, new playbook files, new tables.** Master Section 26.
9. **Removing legacy `DIAGNOSIS_RULES`.** Master Section 23: v4 plans need the legacy path. Phase F adds `@deprecated since 5.0` markers + gates the path behind `!isV5Plan(plan.plan_data)`. Removal in v5.1.
10. **Removing the 5 hardcoded contingency triggers in `evaluateCheckpoints.js`.** Same reasoning as #9 — gated, not removed.
11. **Lookalike experimentation.** Master Section 23: deferred to v1.1.
12. **Multi-campaign Option C.** Master Section 8 + Section 23: out of scope entirely. "Never. Don't build."
13. **Autonomous Blot execution.** Master Section 23 + non-negotiable principles. Every recommendation requires user approval.
14. **Drag-and-drop or interactive checkpoint editing.** The Timeline UI in Phase F renders `plan_checkpoints` as Phase A wrote them; no edit affordance.
15. **Notification redesign.** Existing `createNotifications.js` continues to fire per the analyzer's findings; Phase F does not change notification UI or content beyond what the new findings naturally surface.
16. **Pushing to remote.** Local commits only per build hygiene.
17. **New Meta API field requests beyond what Phase D ships.** Phase F consumes the existing field set. If the build session feels a new field is needed, **stop and confirm** — likely indicates a Phase D miss.

---

## 8. Deliverable checklist

Founder verifies against this. Build session is done when **every** box is checkable.

### Analyzer core (per master Section 11)

- [ ] `src/services/analysis/v5/analyzer.js` exists; pure function; returns the `AnalyzerResult` shape from master Section 11.
- [ ] `evaluateCheckpoints.js` branches on `isV5Plan(plan.plan_data)`: v5 → invokes analyzer + persists outputs; v4 → existing path unchanged.
- [ ] Funnel state computed at 3 granularities (campaign, ad-set, ad).
- [ ] `likely_consequence_of` annotation set deterministically when N + N-1 both below band.
- [ ] Stable IDs deterministic across ticks; same trigger → same ID until `user_actioned` or `auto_resolved`.
- [ ] Full snapshot every tick (state + findings + observability), not deltas.

### 11 diagnostic tree branches (per master Section 10)

- [ ] All 11 branch modules exist under `src/services/analysis/v5/branches/`.
- [ ] Branches 1-3 evaluated sequentially in order (input drift > observability > delivery).
- [ ] Branches 4-8 evaluated in parallel (no upstream-suppresses-downstream).
- [ ] Branches 9-10 evaluated last.
- [ ] Branch 11 (conflict) detected via `findConflicts` after 4-10 evaluate.
- [ ] `kill_signal` uses Phase D `computeSpendShare.js` < 5% over 3d gate.
- [ ] `scale_signal` uses `scalingDecisionPlaybook.evaluateScaleReadiness` unchanged.
- [ ] Each branch result conforms to the documented `branchResult` shape.
- [ ] Each branch carries `next_evaluation_in_hours` from action-type cadence.

### Findings + recommendations + lifecycle (per master Section 12)

- [ ] Findings persist to `diagnosis_results` with stable IDs and `rule_confidence_at_fire` set.
- [ ] All 4 new lifecycle states (`auto_resolved`, `auto_resolved_after_action`, `auto_resolved_with_new_reasoning`, `regressed`) write correctly.
- [ ] `regression_of` linkage when re-firing after `auto_resolved`.
- [ ] Recommendations persist to `lifecycle_actions` with `re_evaluation_schedule`, `suppression_until`, `meta_learning_impact` from action-type table.
- [ ] Per-ad findings persist separately (fatigue, Meta starvation, quality ranking).
- [ ] `recordOutcome.js` rewritten: window per action type from `actionTypeTable.js`; funnel-stage-aware verdict; feeds back into next analyzer tick via `previousOutcomes`.
- [ ] `auto_resolve` rule: band recovers regardless of user action → `auto_resolved`; with concurrent user_actioned → `auto_resolved_after_action`; with different reasoning → `auto_resolved_with_new_reasoning`.

### Conflict detection (per master Section 13)

- [ ] All 4 conflict types from master Section 13 detected.
- [ ] Blot stays neutral — no `recommended_option` field on conflict findings.
- [ ] `conflict_finding` shape matches master Section 13 verbatim.
- [ ] UI renders conflict cards stack-vertical (not side-by-side).

### Action-type cadence (per master Section 15)

- [ ] `actionTypeTable.js` lands the 23-row table verbatim with source comments per anti-pattern.
- [ ] Suppression schedules read at every analyzer tick — analyzer skips findings whose corresponding action is currently suppressed.
- [ ] Reset-triggering actions (full reset `meta_learning_impact`) never surface as proactive Blot recommendations — they appear only in conflict cards as user choices.
- [ ] `detected_user_action` flag set on Meta-detected manual edits.

### Plan checkpoints recompute (per master Section 14)

- [ ] `recomputePlanCheckpoints.js` handles Class A, B, and C events.
- [ ] Past checkpoints (date ≤ today) never rewritten.
- [ ] Future checkpoints marked `superseded`; new array anchored to event.
- [ ] `anchored_to_action_id`, `supersedes`, `projected_state`, `status` columns populated.
- [ ] `timeline_reshape` event appended to `campaign_plans.audit_log`.
- [ ] Latest event wins when multiple Class A events occur in succession.

### Diagnostic services (per master Section 17)

- [ ] All D1-D4 services exist under `src/services/diagnostics/`.
- [ ] D1-D4 run prophylactically when funnel-failure trigger fires (analyzer threading verified).
- [ ] D5 vision LLM lazy-loaded only on user drill-in.
- [ ] 24h cache layer functional and shared across services.
- [ ] PSI graceful skip when API key missing.
- [ ] Shopify inventory check graceful skip when integration absent.

### LLM call sites (per master Section 16)

- [ ] All 6 new LLM call sites land (sites 3-8).
- [ ] Each site has Zod schema + canned fallback + telemetry.
- [ ] Hard never-allowed list enforced via `sharedGuards.js`.
- [ ] No site outputs numerical thresholds, bands, or budgets.
- [ ] Citation-required check passes; missing citation → retry once, then canned.
- [ ] Caching per master Section 16: cosmetic infinite TTL until inputs change; diagnostic 24h; vision 7d.
- [ ] Vision sites cost-optimized via lazy load.
- [ ] Cluster site uses Sonnet-tier or above per master.

### Source-inputs drift (per master Section 4)

- [ ] `detectInputDrift` runs every analyzer tick.
- [ ] `input_drift` finding fires when any of the 4 dimensions diverge.
- [ ] PlanInputDriftBanner UI renders with affected dimensions.
- [ ] Analyzer pauses during pending-confirmation window.
- [ ] PlanRegenerationReview renders structural diff with confirm / revert.

### Folklore validation log (per master Section 21)

- [ ] Weekly cron route at `/api/cron/sync-folklore-validation` exists.
- [ ] `vercel.json` has the 5th cron entry: `0 6 * * 1`.
- [ ] `folkloreValidator.js` filters to LOW/MEDIUM rules only.
- [ ] 5d / 7d / 14d post-state windows populated correctly.
- [ ] `outcome_classification` set per playbook code definitions.
- [ ] `user_action_id` linkage when applicable.
- [ ] LLM telemetry rides on `lifecycle_actions.signal_data.llm_telemetry` (no new table).

### UI live wiring (per master Section 20 + Phase C scaffolding)

- [ ] `usePlanDashboardData.js` extended with `analyzerSnapshot`, `findings[]`, `recommendations[]`, `conflicts[]` for v5 plans.
- [ ] `V5FunnelTable` rows show real `observedPct` + severity from `severity.js`.
- [ ] `unmeasured` dispatch flips stages when EMQ prereqs fail.
- [ ] `BandSourceDrillIn` shows `likely_consequence_of` chain when present.
- [ ] `FindingsQueue.jsx` renders cluster cards + per-step approve/skip.
- [ ] `ConflictCard.jsx` renders stack-vertical with both options.
- [ ] `PerAdFindings.jsx` renders fatigue / Meta starvation / quality ranking.
- [ ] `MonitoringSection` Timeline renders past + user_action events + future scheduled checkpoints.
- [ ] `AdvancedDetails.jsx` reads from `campaign_plans.audit_log` (no more `SAMPLE_HISTORY`).
- [ ] PlanInputDriftBanner + PlanRegenerationReview added under PlanTab/.

### v4 backward compatibility

- [ ] v4 plans flow through legacy paths unchanged: `runDiagnosis` fires the existing 10 `DIAGNOSIS_RULES`; `evaluateContingencies` 5 hardcoded triggers fire; v4 UI components render unchanged.
- [ ] Legacy paths gated behind `!isV5Plan(plan.plan_data)`.
- [ ] `@deprecated since 5.0` JSDoc markers added at the three documented sites.

### Tracer-bullet sequencing

- [ ] `hook_failure` shipped end-to-end first: branch trigger → analyzer wiring → finding persistence → recommendation row → re-evaluation cadence → UI severity → folklore log eligibility → LLM site #4. Verified working before any other branch ships.
- [ ] Other 10 branches added as breadth on the same skeleton, each with its own commit.

### Code & process

- [ ] No new tables, no new columns, no migration files (unless a Phase A defect emerges; if so, document like Phase E's repair migration).
- [ ] No new context providers, no new SWR hooks beyond the documented `usePlanDashboardData` extension, no new playbook files.
- [ ] Every new threshold or constant has `// Source: ... | confidence: HIGH/MEDIUM/LOW` per master Section 26.
- [ ] Every new module ≤ 80 LOC unless explicit deviation rationale documented (only `analyzer.js` orchestrator at ≤ 120 LOC by approved exception).
- [ ] `npm run lint` passes (warnings allowed at Phase A baseline; no new errors).
- [ ] `npm test` passes — new tests green; existing v4 tests still green; pre-existing failure count stays at 0.
- [ ] Commits are small (15-25 commits across the phase, scoped per branch / per module / per UI sub-component).
- [ ] Master doc Change Log appended with a Phase F landing entry (date, deviations, files touched, branch tracer-bullet results).
- [ ] Nothing pushed to remote.

---

## 9. Risk callouts (from master Section 24)

Phase F is **high risk** — the longest, most interaction-heavy phase. Six of the eight risks from master Section 24 bind directly; one is a derived risk from the multi-branch scope.

### Risk #2 — Diagnostic tree branch interactions

> *"11 branches × deterministic + LLM logic each = test surface grows multiplicatively. Branches interact (suppression, conflict, regression) in non-obvious ways."*

**Phase F relevance: HIGHEST — this is the central risk of the phase.** Mitigation:
- **Tracer-bullet discipline (master Section 22).** `hook_failure` end-to-end first; only after that vertical slice is green do other branches land. No "build all 11 in parallel" approach.
- Per-branch test files isolate the branch logic; integration tests cover the interaction surface (suppression, conflict, regression, `likely_consequence_of`).
- The conflict detector is itself a pure function with its own test file covering all 4 conflict types.
- Suppression is centralized in the analyzer's input gate (`recentActions` payload); branches do NOT individually check suppression.
- `findStableId` + `regression_of` are deterministic and testable in isolation.
- Build session pauses after the tracer-bullet for founder verification before adding breadth.

### Risk #4 — Plan_checkpoints dynamic recompute

> *"Class-A/B/C events triggering timeline reshape is mathematically clean but engineering-complex (concurrency, race conditions, deletion-vs-supersede)."*

**Phase F relevance: HIGH.** Mitigation:
- Recompute is **never** a deletion — past checkpoints always immutable; future checkpoints marked `superseded`, never removed. The `supersedes` column tracks the chain.
- Idempotency: the `recomputePlanCheckpoints` function is idempotent per `(planId, triggerEventId)` — re-running the same Class A event for the same `lifecycle_action.id` does not duplicate. The function checks for an existing checkpoint with `anchored_to_action_id = triggerEventId` before writing.
- "Latest event wins" (master Section 14) implemented by ordering events by `created_at DESC` and processing in order; the last write wins.
- Concurrency: Phase F runs inside the existing per-user cron loop (single-threaded per user). Cross-user concurrency is fine because checkpoints are user-scoped.
- Testing: Class A/B/C tests + concurrency test (two consecutive Class A events for same plan; second supersedes first).

### Risk #5 — EMQ-aware band computation

> *"When EMQ for Purchase event drops below threshold, downstream stages become `unmeasured`. Band sourcing must honor this dynamically per campaign tick."*

**Phase F relevance: HIGH — this is the analyzer's hardest gating logic.** Mitigation:
- `dispatchUnmeasured.js` is a pure function with its own test file. Every `requires` declaration vs every EMQ failure mode covered.
- The `unmeasured` flip happens in the analyzer's funnel-state computation (campaign + ad-set + ad granularity), not in branch evaluation. Branches receive the `unmeasured` state and skip evaluation accordingly (no trigger fires on unmeasured stages).
- `pixelHealth` payload comes from Phase D's `pixel_health_snapshots` reads. When the latest snapshot is missing or stale (>14d old), the analyzer treats observability as `degraded` and gates Purchase-stage findings.
- UI surfaces the `unmeasured` state via `FunnelBandRow.unmeasuredReason` per master Section 20: "Connect Shopify to track add-to-cart" / "Pixel may not be firing reliably".

### Risk #7 — Folklore-grade thresholds in v1

> *"~30% of v1 thresholds are LOW confidence. UI must surface this honestly without making the product feel uncertain."*

**Phase F relevance: HIGH.** Mitigation:
- Every branch + every per-ad finding writes `rule_confidence_at_fire` to `diagnosis_results`. Folklore validator filters on this column — only LOW/MEDIUM rules enter the validation log.
- `actionTypeTable.js` carries the same confidence labels per master Section 15 (`HIGH | MEDIUM | LOW | UNVERIFIED`); recommendations surface confidence inline per master Section 20 ("Confidence labels visible inline (not in tooltip), plain text").
- The 5 LLM diagnostic sites (4-7) carry their own confidence labels per master Section 16; `click_failure` is locked LOW per research.
- The `attribution_text` strings inherit Phase E's confidence labels via the band source attribution.

### Risk #1 — LLM tool narrowing

> *"narrowing `proposePlanDocument` from dozens of fields to 2-3 requires real prompt-engineering work. LLM may try to 'help' by suggesting target CPAs."*

**Phase F relevance: MEDIUM — Phase B narrowed the plan-generation tool; Phase F adds 6 new diagnostic LLM sites that face the same risk in different shape.** Mitigation:
- Every site has a strict Zod schema + the `sharedGuards.js` hard never-allowed list enforcement.
- `assertNoNumericLeak` blocks any LLM output containing currency-like strings ($N, NN cents, percentages, counts). The check is a regex pre-pass, not just schema-shape validation.
- `assertCitationPresent` requires the LLM to cite the input field its claim derives from. Failure → retry once → canned fallback.
- `assertWithinFixLeverList` verifies the LLM's recommended fix is one of the deterministic fix levers for that branch — the LLM cannot invent new levers.
- Telemetry on every call so failures surface for review.

### Risk #6 — Static creative funnel handling

> *"taxonomy is dynamic-length (5 vs 6 stages). UI rendering, analyzer aggregation, plan storage all need to handle the variable shape."*

**Phase F relevance: MEDIUM.** Mitigation:
- Phase B + Phase E already handled storage + plan generation. Phase F's `computeFunnelStates.js` reuses the Phase B `stagesForCreativeMix` helper to determine which stages exist for the campaign's creative mix.
- Mixed ad sets (some video, some static): hook stage rolls up at ad-level only across video subset; ad-set-level hook is `unmeasured` for static portion per master Section 5. `dispatchUnmeasured.js` test coverage includes this case.
- UI: Phase C `V5FunnelTable` already conditionally hides hook row for static creatives. Phase F doesn't need a UI change for this.

### Risk #8 — Meta API field availability variance

> *"Some fields (video_thruplay) may have different shapes across Meta's API versions. Sync code needs defensive handling."*

**Phase F relevance: LOW** (Phase D already mitigated; Phase F consumes Phase D's columns). If during build the analyzer wants a field that isn't in `campaign_funnel_daily` v5 columns, **stop and confirm** — likely a Phase D miss.

### Cross-phase risk — Findings-recommendation lifecycle drift

V5 introduces 4 new finding lifecycle states. The existing `shouldSurfaceRecommendation.js` (140 LOC) was built around the v4 lifecycle. Mitigation:
- Wire-map says KEEP. Phase F adds tests asserting v5 states interact correctly with the existing snooze + dedup logic before assuming so.
- If a behavior gap surfaces, **stop and confirm** before extending — may indicate a Phase F scope expansion the spec didn't anticipate.

### Cross-phase risk — Cron scheduling collision

Phase D added a cron at `0 5 * * 1` (pixel-health). Phase F adds folklore at `0 6 * * 1`. The existing daily metrics cron runs at a different cadence. Verify in `vercel.json` pre-flight that the four crons (sync-metrics, sync-pixel-health, sync-folklore-validation, the existing aggregator) don't collide on the same minute, which can hit Vercel cron concurrency limits on Pro plan (5 min max).

### Cross-phase risk — v4 plan path regression

The existing `runDiagnosis` + 10 `DIAGNOSIS_RULES` + 5 hardcoded `evaluateContingencies` triggers serve v4 plans (the only kind currently in production). Phase F gates them behind `!isV5Plan` — a regression here breaks production. Mitigation:
- The end-to-end v4 cron tick test is mandatory (Section 6 above).
- The gate is applied at exactly two sites: `processUser.js` per-campaign loop (skip `runDiagnosis` for v5 plans) and `evaluateCheckpoints.js` (skip `evaluateContingencies` for v5 plans, route to analyzer instead).
- v4 plan UI components (`Timeline`, `MonitoringSection`, `AdvancedDetails`) continue rendering through their v4 paths when `dashboard.isV5` is false.

---

## 10. Build hygiene reminders (from master Section 22 + 26)

The build session must:

- Open with the pre-flight verification step. List the files-to-touch (Section 2 + 3 above) to founder before writing code.
- Read master Section 25 (wire map) before grepping for files.
- Follow the **tracer-bullet sequencing** strictly: `hook_failure` end-to-end first; pause for founder verification; then breadth.
- Make 15-25 small commits across the phase, scoped per branch / per service / per UI sub-component. Suggested commit ordering for the tracer-bullet:
  1. `actionTypeTable.js` + tests
  2. `findStableId.js` + tests
  3. `dispatchUnmeasured.js` + tests
  4. `computeFunnelStates.js` + tests
  5. `branches/hookFailure.js` + tests
  6. `analyzer.js` skeleton (hook-failure-only) + tests
  7. `evaluateCheckpoints.js` v5 branch wiring (hook-failure-only)
  8. `lifecycleUpsert.js` extensions + tests
  9. `recordOutcome.js` rewrite + tests
  10. `usePlanDashboardData.js` + `V5FunnelTable` live observed wiring (hook-stage only)
  11. `hookFailureLlm.js` + tests
  12. End-to-end hook_failure integration test — **PAUSE for founder verification**
  - Then breadth (commits 13-25): remaining 10 branches, conflict detector, drift detection, checkpoint recompute, diagnostic services, vision LLM sites, folklore cron, UI sub-components.
- Every new constant gets `// Source: ... | confidence: HIGH/MEDIUM/LOW`.
- Every new module ≤ 80 LOC (only `analyzer.js` allowed up to 120 LOC by approved exception per Section 3).
- Hand v4 plan paths unchanged. Verify with the v4 end-to-end cron tick test before claiming the phase complete.
- Stop and confirm if a new table feels needed (zero in Phase F).
- Stop and confirm if a new column feels needed (zero in Phase F unless a Phase A defect emerges, in which case document like Phase E's repair migration).
- Stop and confirm if a new context provider, new SWR hook beyond `usePlanDashboardData`, new playbook file, or new LLM call site beyond master Section 16's 8 sites feels needed.
- Stop and confirm if a Meta API field beyond Phase D's set feels needed.
- After the build, append a Change Log entry to `BLOT-V5-ARCHITECTURE.md` describing the Phase F landing date, any deviations, the tracer-bullet validation result, and explicit confirmation that v4 paths are still intact.
- Not push to remote.

---

## End of Phase F spec.
