# Session Prompts — Strategy Pipeline Overhaul

Copy-paste each prompt into a fresh Claude Code session on branch `gar/full-agency-platform`.

**IMPORTANT:** Each phase prompt includes instructions to update `STRATEGY-PIPELINE-OVERHAUL.md` after completion. This keeps the main plan as the single source of truth so the next session has full context on what actually shipped (vs what was planned).

---

## Phase 1 Prompt

```
I'm working on Blot's campaign strategy pipeline on branch gar/full-agency-platform.

Read the Phase 1 section of /Users/garwinglai/Documents/Projects/Blot Studios/blot/STRATEGY-PIPELINE-OVERHAUL.md for full context.

There are critical bug fixes and code-level issues to resolve. Here's what needs to happen:

1A. Budget period bug in src/lib/ai/tools/proposePlanDocument.js ~L140: `dailyBudgetCents = args.budget_cents` doesn't account for budget_period. When period is "lifetime", all downstream math is wrong. Fix it to derive daily spend from budget_cents / duration. Also check src/lib/ads/business/patchPlanFromIntake.js for the same issue.

1B. Optimization event visibility: src/components/features/chat/IntakeQuestionBlock/IntakeConfirmCard.jsx silently switches from PURCHASE to ADD_TO_CART. Add a visible row showing the optimization event with a plain-English explanation of why.

1C. Additional fixes:
- src/lib/ads/draft/buildCampaignStructure.js: Lookalike allocation should vary by confidence tier (15% marginal, 25% useful, 30% for 10k+) instead of fixed 25%
- src/components/features/chat/IntakeQuestionBlock/IntakeCustomerListCard.jsx: When polling times out with matchCount=-1, show "Still processing" instead of silently treating as "skip"

NOTE: Do NOT touch WhyThisPlan.jsx or GoalSection.jsx — both get deleted and replaced in Phase 6.

Read each file before editing. Follow existing code patterns.

AFTER ALL CHANGES ARE DONE — before committing, update STRATEGY-PIPELINE-OVERHAUL.md:
1. Under the Phase 1 section, add a "## Phase 1 — Completed" subsection documenting:
   - What was actually built (files created/modified)
   - Any deviations from the plan and why
   - Any issues discovered that affect later phases
   - Any fields, functions, or patterns that later phases should know about
2. If you made decisions that change the plan for Phases 2-7, note them clearly
3. Then commit everything together (code changes + updated plan doc)
```

---

## Phase 2 Prompt

```
I'm working on Blot's campaign strategy pipeline on branch gar/full-agency-platform.

Read the Phase 2 section of /Users/garwinglai/Documents/Projects/Blot Studios/blot/STRATEGY-PIPELINE-OVERHAUL.md for full context.

This phase is schema migrations and cross-platform preparation. No business logic changes — just database schema.

Create a single migration file (supabase/migrations/[timestamp]_strategy_pipeline_schema.sql) that does ALL of the following:

2A. Add `ad_platform TEXT NOT NULL DEFAULT 'meta'` to: campaign_metrics_daily, campaign_metrics_breakdowns, campaign_funnel_daily, campaign_health_scores, diagnosis_results, lifecycle_actions

2B. Add `placement_category TEXT` to campaign_metrics_breakdowns

2C. Create the `product_learnings` table (see STRATEGY-PIPELINE-OVERHAUL.md for full schema). Add RLS policy for user_id.

2D. Create the `platform_benchmarks` table (see STRATEGY-PIPELINE-OVERHAUL.md for full schema). No RLS — read-only for all authenticated users.

2E. Create the `plan_checkpoints` table (see STRATEGY-PIPELINE-OVERHAUL.md for full schema). Add RLS policy for user_id.

2F. Then update the code:
- src/services/analysis/transformMetrics.js: When writing breakdowns, also compute and write placement_category (normalized: 'feed', 'stories', 'reels', 'search', 'display', 'video', 'shopping', 'messaging', 'other') from the raw Meta placement strings
- Create src/lib/ads/business/objectiveMapping.js: Blot-normalized objectives (SALES, LEADS, TRAFFIC, AWARENESS, ENGAGEMENT) with mapping functions to platform-native (OUTCOME_SALES, etc.)
- Update src/lib/ai/tools/proposePlanDocument.js to store Blot-normalized objectives
- Update src/app/api/plans/[id]/push/route.js to translate Blot objectives to Meta-native at push time

Read the existing migration files in supabase/migrations/ to follow naming conventions. Read each file before editing.

AFTER ALL CHANGES ARE DONE — before committing, update STRATEGY-PIPELINE-OVERHAUL.md:
1. Under the Phase 2 section, add a "## Phase 2 — Completed" subsection documenting:
   - What was actually built (migration file name, files created/modified)
   - Exact table schemas as created (if they differ from the plan)
   - Any deviations from the plan and why
   - Any issues discovered that affect later phases
2. Check if Phase 1 has a completed section — read it for any notes that affect your work
3. If you made decisions that change the plan for Phases 3-7, note them clearly
4. Then commit everything together (code changes + updated plan doc)
```

---

## Phase 3 Prompt

```
I'm working on Blot's campaign strategy pipeline on branch gar/full-agency-platform.

Read the Phase 3 section of /Users/garwinglai/Documents/Projects/Blot Studios/blot/STRATEGY-PIPELINE-OVERHAUL.md for full context.

This phase cleans up plan_data and adds new strategic fields. It's the biggest phase.

IMPORTANT: Read these files fully before making any changes:
- src/lib/ai/tools/proposePlanDocument.js (plan creation — this is the main file)
- src/lib/ads/business/patchPlanFromIntake.js (plan revision path)
- src/lib/ads/business/prefillPlanFields.js (pre-fill computation)
- src/lib/ads/draft/buildCampaignStructure.js (ad set structure)
- src/app/api/chat/stream/bulkIntakeController.js (intake controller)
- src/app/api/plans/[id]/route.js (PATCH route for plan edits)
- src/app/api/plans/[id]/approve/route.js (approve route — reads plan_data for creative batch)

STEP 1 — Remove dead/premature fields from proposePlanDocument.js plan_data assembly:
Dead: performance_snapshots, action_log, creative_versions, estimated_reach_low/high
Premature (creative phase): ad_copy.hooks/headlines/primary_text, hook_strategy (entire object), creative_direction (entire object), hypothesis, rationale, section_context, trust_builders, awareness_level
Redundant: architecture_reasoning, goal_recommendation
KEEP: ad_copy.ctas (deterministic from objective), campaign_name, business_name, all core strategy fields

Also remove from patchPlanFromIntake.js and clean up unused imports.

IMPORTANT: Check src/app/api/plans/[id]/approve/route.js and the creative batch generation pipeline to make sure they don't read any fields you're removing. If they do, note it — those reads should move to the creative phase but we're not building that yet.

STEP 2 — Create src/lib/ads/business/creativeCapacity.js:
Dynamic formula: computeCreativeCapacity({ dailyBudgetCents, targetCpaCents, adSetCount, optimizationEvent, durationDays })
Key rules: min spend per creative = targetCPA x 2.5 (PURCHASE/LEAD), targetCPA x 0.7 x 2.5 (ADD_TO_CART). Per-ad-set cap: 4 (<$30/day), 5 ($30-75), 6 ($75-150), 8 ($150+). Floor of 2 creatives always.
Returns: { total_creatives, suggested_angles, variants_per_angle, spend_per_creative_daily_cents, days_to_evaluate, spend_per_creative_total_cents, confidence }
Write tests in src/lib/ads/business/__tests__/creativeCapacity.test.js

STEP 3 — Build structured decision_whys in proposePlanDocument.js:
Compute from existing inputs (profitability check, audience config, buildCampaignStructure output). Structure with enums and actual numbers, not prose. See STRATEGY-PIPELINE-OVERHAUL.md for exact shape.

STEP 4 — Build game_plan with checkpoint schedule in proposePlanDocument.js:
Computed deterministically from duration, user context, audience strategy. Adapt checkpoints to campaign. See STRATEGY-PIPELINE-OVERHAUL.md for exact shape.

STEP 5 — Upgrade learning_phase to concrete numbers (events_needed, projected_events_per_day, days_to_exit, status).

STEP 6 — Add user_signals extraction in bulkIntakeController.js. Extract from conversation history before plan generation. Store in plan_data.

Make sure patchPlanFromIntake.js computes/writes all the same new fields on the revision path.

AFTER ALL CHANGES ARE DONE — before committing, update STRATEGY-PIPELINE-OVERHAUL.md:
1. Under the Phase 3 section, add a "## Phase 3 — Completed" subsection documenting:
   - What fields were actually removed from plan_data (full list)
   - What new fields were added and their exact shapes
   - Any fields you kept that the plan said to remove (and why)
   - Any fields the creative batch pipeline (approve route) reads that were affected — what adjustments were made or deferred
   - The exact creativeCapacity function signature and test results
   - Any deviations from the plan and why
   - Any issues discovered that affect later phases
2. Check if Phases 1-2 have completed sections — read them for context
3. If you made decisions that change the plan for Phases 4-7, note them clearly
4. Then commit everything together (code changes + updated plan doc)
```

---

## Phase 4 Prompt

```
I'm working on Blot's campaign strategy pipeline on branch gar/full-agency-platform.

Read the Phase 4 section of /Users/garwinglai/Documents/Projects/Blot Studios/blot/STRATEGY-PIPELINE-OVERHAUL.md for full context.

This phase wires the three-layer benchmark hierarchy: user's own data > Blot platform benchmarks > external industry benchmarks.

IMPORTANT: Read these files first:
- src/lib/ads/business/rollupMetricsFromCampaigns.js (current Bayesian blending)
- src/lib/ads/business/profitabilityCheck.js (extractBenchmarkMetrics)
- playbooks/industryBenchmarks.js (current hardcoded benchmarks)
- playbooks/benchmarks.js (cross-industry fallback)
- src/lib/ads/business/benchmarkRefresh.js (benchmark caching)

STEP 1 — Determine where business_type and product_type come from. Check if they're already captured in intake or brand kit. If not, add them to the intake flow or brand kit setup. Also derive geo_region from the intake geo answer, and aov_bracket/daily_budget_bracket from product price and budget.

STEP 2 — Create src/lib/ads/business/resolveBenchmarks.js:
Three-layer resolution: query platform_benchmarks first (exact match, then relaxed), fall back to external industry benchmarks.
Bracket helpers: toBracket(aovCents) => "0_25" | "25_75" | "75_200" | "200_plus", same for budget.
Returns: { source, confidence, cpmCents, ctrPct, cvrPct, cpaCents, roas }

STEP 3 — Wire into resolveCalibratedMetrics in rollupMetricsFromCampaigns.js:
Replace the extractBenchmarkMetrics() call with resolveBenchmarks(). The Bayesian blend formula stays the same — only the industry prior source changes. Persist benchmark_source in plan_data.

STEP 4 — Create src/app/api/cron/aggregate-benchmarks/route.js:
Monthly cron that queries campaign_metrics_daily across all users, groups by platform_benchmarks dimensions, computes percentiles, and upserts into platform_benchmarks. Only publish buckets with 5+ campaigns. Handle the case where there's not enough data gracefully (just don't publish).

AFTER ALL CHANGES ARE DONE — before committing, update STRATEGY-PIPELINE-OVERHAUL.md:
1. Under the Phase 4 section, add a "## Phase 4 — Completed" subsection documenting:
   - What was actually built (files created/modified)
   - Where business_type and product_type come from (intake? brand kit? new field?)
   - The exact resolveBenchmarks function signature and fallback chain
   - How benchmark_source is persisted in plan_data
   - The aggregation cron schedule and query logic
   - Any deviations from the plan and why
   - Any issues discovered that affect later phases
2. Check if Phases 1-3 have completed sections — read them for context
3. If you made decisions that change the plan for Phases 5-7, note them clearly
4. Then commit everything together (code changes + updated plan doc)
```

---

## Phase 5 Prompt

```
I'm working on Blot's campaign strategy pipeline on branch gar/full-agency-platform.

Read the Phase 5 section of /Users/garwinglai/Documents/Projects/Blot Studios/blot/STRATEGY-PIPELINE-OVERHAUL.md for full context.

This phase wires the checkpoint system (projected vs actual comparison) and product learnings write path.

IMPORTANT: Read these files first:
- src/services/analysis/processUser.js (main cron pipeline)
- src/services/analysis/fetchCampaignData.js (reads campaign metrics)
- src/app/api/plans/[id]/push/route.js (push route)
- src/lib/ads/business/planAudit.js (audit helpers)

STEP 1 — Update the push route: when plan is pushed successfully, set plan_data.game_plan.launch_date and plan_data.game_plan.next_checkpoint_day.

STEP 2 — Extend processUser.js with checkpoint evaluation:
After existing health scoring + diagnosis, check if any active plans have due checkpoints (based on days since launch_date).
For each due checkpoint:
  a. Aggregate actual metrics from campaign_metrics_daily (from launch to now)
  b. Read projected metrics from plan_data.predictions
  c. Compute variance per metric (roas_pct, cpa_pct, ctr_pct, etc.)
  d. Assess: on_track (within 20%), watch (20-40% off), underperforming (40%+ off), outperforming (20%+ better)
  e. Generate recommendation based on checkpoint type + variance + health score
  f. Insert into plan_checkpoints table
  g. Update plan_data.game_plan.latest_checkpoint and next_checkpoint_day
  h. Append audit_log entry
  i. Create notification

STEP 3 — Create src/services/analysis/writeProductLearnings.js:
Triggered at final checkpoint or campaign end.
Reads test_evaluations for winners/losers, maps to creative angles, computes actual vs projected, writes to product_learnings.
Compute trajectory (cpa_change_pct, roas_change_pct) by comparing to previous product_learnings row for same product.

STEP 4 — Wire product_learnings read into bulkIntakeController.js:
Before plan generation, query product_learnings for the selected product. Pass as context to proposePlanDocument. Include in system prompt for the LLM.

AFTER ALL CHANGES ARE DONE — before committing, update STRATEGY-PIPELINE-OVERHAUL.md:
1. Under the Phase 5 section, add a "## Phase 5 — Completed" subsection documenting:
   - What was actually built (files created/modified)
   - The exact checkpoint evaluation logic (thresholds, assessment categories)
   - How plan_data.game_plan.latest_checkpoint gets updated
   - The product_learnings write trigger and trajectory computation
   - How product_learnings are read and injected at plan gen time
   - Any deviations from the plan and why
   - Any issues discovered that affect later phases
2. Check if Phases 1-4 have completed sections — read them for context
3. If you made decisions that change the plan for Phases 6-7, note them clearly
4. Then commit everything together (code changes + updated plan doc)
```

---

## Phase 6 Prompt

```
I'm working on Blot's campaign strategy pipeline on branch gar/full-agency-platform.

Read the Phase 6 section of /Users/garwinglai/Documents/Projects/Blot Studios/blot/STRATEGY-PIPELINE-OVERHAUL.md for full context.

This phase rebuilds the Plan Brief View from a dashboard into a strategy presentation.

IMPORTANT: Read ALL current components first:
- src/components/features/home/PlanBriefView/PlanBriefView.jsx (and every sub-component)
- src/hooks/plan.js (usePlanDashboardData — understand what data it provides)

The plan_data shape has changed in Phase 3. Key new fields to render from:
- plan_data.predictions (verdict, projectedRoas, projectedConversions, etc.)
- plan_data.decision_whys (structured objects with enums and numbers)
- plan_data.game_plan (checkpoints, contingencies, user_type, latest_checkpoint)
- plan_data.creative_capacity (total_creatives, suggested_angles, variants_per_angle, confidence)
- plan_data.learning_phase (events_needed, projected_events_per_day, days_to_exit, status)
- plan_data.user_signals (mentioned_angles, mentioned_hooks, etc.)
- plan_data.metrics_source, plan_data.metrics_past_weight, plan_data.benchmark_source

Build these new components:

1. VerdictHero.jsx — Big verdict statement (green/amber/red) with compact metric row and a simple projection chart (funnel visualization: spend > impressions > clicks > conversions > revenue). This is the hero — it answers "will this work?" immediately.

2. StrategySection.jsx — Renders decision_whys as plain-English paragraphs: objective reasoning, audience structure, budget rationale. Not editable. Reads structured data, writes human sentences.

3. GamePlanSection.jsx — Renders game_plan as a visual timeline. Adapts based on user_type (new_advertiser gets extra caution, experienced gets faster cadence). Shows checkpoints with what Blot checks and what actions it takes. If latest_checkpoint exists, show it.

4. ShowTheMath.jsx — Expandable/collapsible. Source badge, break-even formula chain, projection chain, Blot vs Meta responsibility split.

5. CreativeCapacityCard.jsx — Shows creative testing structure from creative_capacity. If user_signals has mentioned angles, reference them. "Your budget supports 3 angles with 2 variants each. You mentioned wanting to test urgency — we'll include that."

6. PlanFooter.jsx — Extract from PlanBriefView. Approve/Push buttons + verdict context.

Delete old components: BriefSummary.jsx, GoalSection.jsx (should already be neutered from Phase 1), HeadlineSentence (inline in PlanBriefView), MetricCardsRow.jsx, ProjectedOutcomes.jsx, SafetyNet.jsx, DecisionSplit.jsx, MetricHighlight.jsx, DataNudge (inline in PlanBriefView).

Keep: BudgetEditModal.jsx, AdvancedDetails.jsx (evaluate if still needed), CreativeSection.jsx (merge into CreativeCapacityCard if possible).

Follow Blot's design philosophy from CLAUDE.md: Jobs + Rams principles. No AI slop. Plain language. Every pixel is a decision.

AFTER ALL CHANGES ARE DONE — before committing, update STRATEGY-PIPELINE-OVERHAUL.md:
1. Under the Phase 6 section, add a "## Phase 6 — Completed" subsection documenting:
   - What components were actually created and deleted
   - The exact plan_data fields each new component reads
   - Any data the new components needed that wasn't available (and how you handled it)
   - Any deviations from the plan and why (e.g., kept AdvancedDetails, merged components differently)
   - Screenshots or descriptions of the new layout
2. Check if Phases 1-5 have completed sections — read them for context on what data shapes to expect
3. If you made decisions that change the plan for Phase 7, note them clearly
4. Then commit everything together (code changes + updated plan doc)
```

---

## Phase 7 Prompt

```
I'm working on Blot's campaign strategy pipeline on branch gar/full-agency-platform.

Read the Phase 7 section of /Users/garwinglai/Documents/Projects/Blot Studios/blot/STRATEGY-PIPELINE-OVERHAUL.md for full context.

This is integration testing and polish. All previous phases (1-6) have been built.

Run three end-to-end scenarios through the full pipeline:

Scenario A — New advertiser, low budget:
- No past campaigns, no customer list, no pixel
- $20/day, 14 days, physical product, $35 AOV, 45% margin
- Expected: 1 ad set (cold), ADD_TO_CART optimization, 2-3 creatives, amber/red verdict, cautious game plan

Scenario B — Experienced advertiser, healthy budget:
- 5+ past campaigns, customer list with 800 matches, active pixel
- $80/day, 30 days, online service, $150 AOV, 70% margin
- Expected: 2 ad sets (cold + lookalike), PURCHASE optimization, 5-6 creatives, green verdict, confident game plan

Scenario C — High AOV, tight margin:
- 2 past campaigns, no customer list, stale pixel
- $50/day, 14 days, digital product, $500 AOV, 30% margin
- Expected: 1 ad set (cold), PURCHASE, 2 creatives, amber verdict

For each scenario:
1. Walk through intake, verify each step collects correct data
2. Inspect plan_data in Supabase — verify all new fields present, no dead fields remain
3. Verify Plan Brief View renders correctly (VerdictHero, StrategySection, GamePlanSection, ShowTheMath, CreativeCapacityCard)
4. Verify creative_capacity numbers match the budget/CPA math
5. Verify decision_whys are structured (not prose strings)
6. Verify game_plan checkpoints are adapted to campaign context

Also verify:
- Plan PATCH/edit flows work with new plan_data shape
- Approve flow works (creative batch reads plan_data correctly — may need adjustments since we removed creative fields)
- Push flow works with Blot-normalized objectives (translated to Meta-native)
- No console warnings, no dead imports, no broken props

Fix anything that's broken. This phase is testing and fixing only — no new features.

AFTER ALL TESTING AND FIXES — before committing, update STRATEGY-PIPELINE-OVERHAUL.md:
1. Under the Phase 7 section, add a "## Phase 7 — Completed" subsection documenting:
   - Results of each scenario (A, B, C) — what worked, what broke, what was fixed
   - Any adjustments made to earlier phase code
   - Final state of plan_data shape (actual, not planned)
   - Any known issues or follow-ups deferred
   - The overhaul is complete — mark the top of the doc as COMPLETED with date
2. Read ALL completed sections from Phases 1-6 to ensure nothing was missed
3. Then commit everything together (fixes + final plan doc update)
```
