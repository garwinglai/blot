# Blot — Editorial Overview Implementation Plan

**Branch:** `gar/editorial-overview` (to be created from `master`)
**Sprint:** 10 working days
**Author:** Garwing + Claude (audit + plan)
**Date drafted:** 2026-04-28

---

## What we're building

The Overview tab in the campaign detail page becomes an **editorial briefing** in Blot's voice. It reads back to the user the headlines, wins, things to watch, and pending actions for one campaign — backed by deterministic detectors over Supabase data, with the LLM only synthesizing structured findings into prose.

The Campaign tab keeps the raw data and settings. Overview is "what should I care about right now."

### Page sections (in editorial reading order)

1. **Top bar** — "Last analyzed: 2h ago" + Reanalyze button (top right)
2. **Headline** — biggest problem + biggest win in one beat
3. **Since you last checked** — bullet list of changes since `last_viewed_at`
4. **Things to watch** — leading indicators trending wrong
5. **Wins** — outperformers vs benchmarks
6. **Recommendations awaiting your approval** — table of `lifecycle_actions`
7. **History** — `audit_log` + `decision_log` merged

The current TOC + 3-section layout (`OverviewTab.jsx:9-13`) is replaced.

---

## Architectural decisions (locked)

**A1. Two analyze routes, not one.**
- `POST /api/campaigns/[id]/analyze` — first-time only (Path B). Keeps 409 guard for `blot_authored`. Writes `plan_data`.
- `POST /api/campaigns/[id]/refresh-analysis` — both paths. Runs detectors, hashes outputs, calls LLM only on hash change, writes `overview_synthesis`, bumps `last_analyzed_at`. Never touches `plan_data`.

**A2. `last_viewed_at` bumped from frontend on Overview mount.**
- `POST /api/campaigns/[id]/mark-viewed` — debounced, 204 response.
- The Since-You-Last-Checked detector reads the *previous* value before the bump.

**A3. Synthesis cache key is content-derived.**
```
sha256(JSON.stringify({
  detector_outputs: { since, watch, wins },
  last_analyzed_at,
  composite_health,
  pending_action_count,
  pending_action_ids_sorted
}))
```
Stored in `campaign_plans.overview_synthesis`. Cron pre-warms it daily.

**A4. Restraint log piggybacks on `audit_log`.**
- New `action: "restraint"` entries appended via existing `appendAuditEntry`. No schema work.

**A5. Inferred plans get monitoring continuity.**
- `generateInferredPlan` will additionally write back-cast `predictions` + back-dated `checkpoints` and flip `status` to `pushed`, so `evaluateCheckpoints` watches them like Blot-authored plans.

**A6. No `analysis_state: 'refreshing'` state.**
- Refresh route uses SWR `isValidating` for UI loading. No CHECK constraint migration.

---

## Schema changes

Already drafted and locked. Run in Supabase SQL editor.

```sql
ALTER TABLE campaign_plans
  ADD COLUMN IF NOT EXISTS last_analyzed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_viewed_at   TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS overview_synthesis JSONB;

UPDATE campaign_plans
SET last_analyzed_at = updated_at
WHERE last_analyzed_at IS NULL
  AND analysis_state = 'analyzed';

CREATE INDEX IF NOT EXISTS idx_campaign_plans_user_analyzed
  ON campaign_plans (user_id, analysis_state)
  WHERE analysis_state = 'analyzed';
```

---

## Phase 1 — Foundation (Day 1, ~6h)

Goal: clean baseline. Kill credibility risks. Plumb timestamps.

### 1.1 Kill mocks
- `src/components/features/ads/AdCampaign/CampaignDetailPage/CampaignTab/DiagnosisActionsSection.jsx` — delete `MOCK_ACTIONS`, `MOCK_DIAGNOSES` (L14-78), the `isEmpty` overlay logic (L113-115), render real empty state instead.
- `src/components/features/ads/AdCampaign/CampaignDetailPage/CampaignHistoryLog/CampaignHistoryLog.jsx` — delete `MOCK_HISTORY` (L34-75), render real empty state.

**Acceptance:** Empty campaigns render "No actions needed" / "No history yet" instead of fabricated entries.

### 1.2 Fix `delivery_status` typo
- `src/services/analysis/processUser.js:198` — `campaignRow?.delivery_status` → `campaignRow?.effective_status`
- `src/services/analysis/processUser.js:214` — same.

**Acceptance:** A paused Meta campaign flows through `detectPhaseTransition` to `current_phase: 'paused'` after the next cron run.

### 1.3 `last_viewed_at` plumbing
- New route: `src/app/api/campaigns/[id]/mark-viewed/route.js` — POST, auth check, single UPDATE on `campaign_plans.last_viewed_at = now()` for the user's plan with this campaign_id. 204 on success.
- New hook: `src/hooks/campaign/useMarkViewed.js` — fires once per (campaignId, mount), debounced 30s by sessionStorage key.
- Wire into `OverviewTab.jsx` via `useEffect`.

**Acceptance:** Opening Overview tab once stamps `last_viewed_at`; re-opening within 30s does not re-stamp.

### 1.4 `last_analyzed_at` stamping
- `src/app/api/campaigns/[id]/analyze/route.js` — after L147 success update, include `last_analyzed_at: new Date().toISOString()`.
- `src/services/analysis/processUser.js` — at the end of the per-campaign loop (after L235), stamp `last_analyzed_at` for any plan with `analysis_state='analyzed'` matching the campaign.
- `src/services/analysis/evaluateCheckpoints.js` — within each watcher that writes (`evaluateScheduledCheckpoints`, `evaluateContingencies`, revert, scale), stamp the parent plan's `last_analyzed_at`.

**Acceptance:** Cron run bumps `last_analyzed_at` for every campaign it processed; manual analyze bumps it; checkpoint hits bump it.

---

## Phase 2 — Detectors + synthesis (Days 2-4, ~16h)

Goal: deterministic structured outputs + LLM voice render, cached by content hash.

### 2.1 Detector — Since You Last Checked
File: `src/services/overview/detectSinceLastChecked.js`

Input: `{ campaignId, userId, lastViewedAt, supabase }`
Output: `Array<{ key, label, prev_value, current_value, severity: 'info'|'watch'|'warning', threshold_label }>`

Reads:
- `campaign_metrics_daily` rows since `lastViewedAt` (or last 24h if null)
- Aggregates: total spend, conversions, frequency avg, CTR, CPM, ROAS
- Compares against the prior equivalent window (same number of days before `lastViewedAt`)
- Applies playbook thresholds: frequency safe zone from `creativeFatiguePlaybook.FATIGUE_THRESHOLDS`, CPM/CTR variance from `statisticalSignificancePlaybook`

Severity rules:
- `info` — within 10% of prior window, no threshold crossed
- `watch` — 10-25% drift OR threshold approached but not crossed
- `warning` — >25% drift OR fatigue/saturation threshold crossed

### 2.2 Detector — Things to Watch
File: `src/services/overview/detectThingsToWatch.js`

Input: same as 2.1
Output: same shape + `slope_per_day`

Reads:
- Last 7-14 days of `campaign_metrics_daily`
- Computes per-metric slope via simple linear regression (CPM, frequency, CTR, ROAS)
- Flags metrics with monotone N-day directional moves where slope projects to threshold breach within 5 days
- Cross-references `_learningStatus` from `plan_data` — suppresses warnings during learning

Acceptance: A campaign with 5 consecutive days of CPM creep at +3%/day surfaces "CPM trending up — projects to fatigue threshold by Saturday."

### 2.3 Detector — Wins
File: `src/services/overview/detectWins.js`

Input: same
Output: `Array<{ scope: 'ad'|'segment'|'campaign'|'checkpoint', label, evidence: { metric, value, comparator, comparator_value }, magnitude }>`

Reads:
- `campaign_health_scores.segment_signal.highPerforming` (existing)
- `campaign_health_scores.creative_signal.winners` (existing)
- Latest `plan_checkpoints` rows with `assessment='outperforming'`
- Live actuals vs `resolved_benchmarks` from `plan_data` — flag any metric beating p75 of benchmark

Magnitude is the percentage gap between value and comparator. Top 3 wins by magnitude returned.

### 2.4 Detector — Headline selector
File: `src/services/overview/selectHeadline.js`

Input: outputs from 2.1, 2.2, 2.3, plus `lifecycle_actions` pending list
Output: `{ biggest_problem: { source, payload } | null, biggest_win: { source, payload } | null }`

Pure deterministic ranker — picks top severity from problems (warnings > watches), top magnitude from wins. No LLM yet.

### 2.5 LLM synthesis route
File: `src/app/api/campaigns/[id]/refresh-analysis/route.js`

POST handler:
1. Auth check.
2. Run all 4 detectors.
3. Pull current `composite_health` + pending action count + sorted action IDs.
4. Compute content hash (see A3).
5. Read `overview_synthesis.content_hash` from existing row.
6. **Cache hit:** return cached `output` + bump `last_analyzed_at`.
7. **Cache miss:**
   - Build prompt with detector outputs + brand voice context.
   - Call `generateObjectWithFallback("chat", { schema, prompt })` from `src/lib/ai/core/router.js:89`.
   - Schema (Zod): `{ headline: string, since_you_last_checked: Array<string>, things_to_watch: Array<string>, wins: Array<string> }`.
   - Persist `{ content_hash, synthesized_at, source_data_snapshot, output }` to `campaign_plans.overview_synthesis`.
   - Bump `last_analyzed_at`.
   - Return `output`.

System prompt anchored to: Steve Jobs design philosophy in `CLAUDE.md`, plain-language metrics rule from feedback memory, no AI punctuation rule.

### 2.6 Cron pre-warm
File: `src/services/analysis/processUser.js`

After the per-campaign loop, for each plan with `analysis_state='analyzed'`, call the synthesis logic (extracted to a shared lib so both the route and cron use it). Skip if `overview_synthesis.content_hash` already matches.

**Acceptance:** Morning load after cron is cache-warm. User clicking Reanalyze gets fresh detectors + LLM only when content actually changed.

### 2.7 SWR hook for synthesized data
File: `src/hooks/campaign/useOverviewSynthesis.js`

Wraps `/api/campaigns/[id]/refresh-analysis` (uses `useSWRMutation` for the manual trigger, plus a normal `useSWR` keyed by `(campaignId, last_analyzed_at)` for the read).

Returns `{ headline, sinceYouChecked, thingsToWatch, wins, isLoading, isRefreshing, refresh }`.

---

## Phase 3 — UI (Days 5-7, ~16h)

Goal: editorial layout, real data, polished states.

### 3.1 Restructure `OverviewTab.jsx`
- Strip `CampaignTOC` (no TOC per spec).
- New layout: `<OverviewHeader />` + 6 sections in editorial order.
- Mounts `useMarkViewed(campaignId)` and `useOverviewSynthesis(campaignId)`.

### 3.2 New components

All under `src/components/features/ads/AdCampaign/CampaignDetailPage/CampaignTab/Editorial/`:

**OverviewHeader.jsx** — top bar with "Last analyzed: {relative}" + Reanalyze button. Reads `last_analyzed_at` from plan. Reanalyze calls `useOverviewSynthesis().refresh()`. Shows spinner during `isRefreshing`.

**OverviewHeadline.jsx** — large editorial headline. Hero typography (font-size 24-28, leading-tight). Loading skeleton during initial synthesis.

**SinceYouLastCheckedSection.jsx** — bullet list, one per detector output. Severity dot color (info=slate, watch=apricot, warning=red). Plain-language clause from synthesis.

**ThingsToWatchSection.jsx** — same shape as SinceYouLastChecked, different data source.

**WinsSection.jsx** — bullets with subtle scope differentiation (ad/segment/campaign/checkpoint) via tiny eyebrow label.

**RecommendationsTable.jsx** — replaces `DiagnosisActionsSection`'s list with a real table. Columns: Action / Severity / Reasoning / Approve / Dismiss. Reuses existing approve/dismiss handlers from `DiagnosisActionsSection.jsx:211-231`. Reads from `useCampaignHealth().actions`.

**HistoryInline.jsx** — keeps `CampaignHistoryLog` core, drops the section heading wrapper, renders compact inline.

### 3.3 Empty states
- **First-time Path B (no plan, never analyzed):** full-page CTA card. Replaces current `OverviewHero`'s `EmptyRow` (`OverviewHero.jsx:110-128`). Same Analyze button, but full-bleed in the Overview surface.
- **Path A or B with plan but no signals yet:** "Blot is monitoring this campaign — nothing to surface yet" with the "Last analyzed" timestamp.
- **Detector returned empty array for a section:** hide the section entirely (don't render an empty heading).

### 3.4 Loading + reveal animations
- Initial mount: skeleton headline + skeleton bullets.
- After synthesis lands: staggered fade-in (50ms per section).
- Reanalyze: keep existing content visible, dim 70%, show spinner in OverviewHeader. Cross-fade new content when it arrives.

### 3.5 Delete dead code
- `OverviewHero/` directory — replaced by `OverviewHeadline` + `EmptyState`.
- `CampaignTOC.jsx` — no longer used.
- `DiagnosisActionsSection.jsx` — replaced by `RecommendationsTable`. Move shared bits (severity color, prefill dispatch) to a small util.

---

## Phase 4 — Inferred-plan continuity + restraint log (Days 8-9, ~12h)

Goal: Path B campaigns keep getting monitored after the first Analyze click.

### 4.1 `generateInferredPlan` writes monitoring scaffolding

File: `src/services/analysis/generateInferredPlan.js`

Add to the returned plan object:

**`predictions` block** — back-cast from `observed`:
```js
{
  breakEvenCpaCents: targets.cpa_cents || observed.cpa_cents,
  projectedRoas: targets.roas || observed.roas,
  projectedConversions: observed.conversions,  // historical pace
  totalSpendCents: observed.spend_cents,
}
```

**`game_plan.checkpoints` block** — back-dated based on `campaign.startTime`:
- Use existing `buildGamePlan` logic, but pass `startDate = campaign.startTime`, `durationDays = max(observed.days_running, 14)`.
- Past checkpoints (day < days_running) get marked as `back_filled: true` so the cron knows to evaluate them once on creation, not re-fire notifications.
- Future checkpoints schedule normally.

**`game_plan.launch_date`** — set to `campaign.startTime`.

**`game_plan.contingencies`** — full list from `buildGamePlan`.

### 4.2 Flip status to `pushed`

File: `src/app/api/campaigns/[id]/analyze/route.js`

After successful `generateInferredPlan` and persist, additionally update `status: 'pushed'` so `evaluateCheckpoints` (`evaluateCheckpoints.js:80`) picks it up.

**Acceptance:** Click Analyze on a Meta-imported campaign. Wait for next cron. Verify `plan_checkpoints` rows appear for back-filled days, contingency_alerts fire if conditions met.

### 4.3 Backfill checkpoint evaluation pass

File: `src/services/analysis/evaluateCheckpoints.js`

In `evaluateScheduledCheckpoints`, when a checkpoint is `back_filled: true` and not yet evaluated, run the same evaluation but write `notification: null` (no surfacing) — just persist the row for History rendering.

### 4.4 Restraint log

File: `src/services/analysis/evaluateCheckpoints.js` — add a thin helper `recordRestraint(supabase, planId, { trigger, gate, reason, snapshot })` that calls `appendAuditEntry` with `action: "restraint"`.

Wire into existing gate sites:
- `evaluateCheckpoints.js:780` — revert window grace skip
- `evaluateCheckpoints.js:797-800` / `880-883` — re-entered learning skip
- `evaluateCheckpoints.js:880-891` — proactive scale gate failures
- `runDiagnosis.js:18-23` — learning-phase block
- `src/services/campaign/budgetAdvisor.js:35-52` — scale denial reasons

Render: `OverviewHeadline` or a small "Holding steady — {reason}" line under the headline when the latest restraint entry is < 24h old.

### 4.5 Wire benchmarks into `generateInferredPlan`

File: `src/app/api/campaigns/[id]/analyze/route.js:129`

Replace the literal `benchmarks: null` with a call to `resolveBenchmarks` using brandKit + campaign objective + AOV. Pass into `generateInferredPlan`.

**Acceptance:** Inferred plans for users with industry + AOV in `business_profiles` get real benchmark targets, not nulls.

---

## Phase 5 — Polish + ship (Day 10, ~6h)

### 5.1 Manual QA checklist
- [ ] Path A — chat-built campaign with full plan: Overview shows headline, all sections, real data
- [ ] Path B first visit — Meta-imported, no plan: full-page Analyze CTA
- [ ] Path B post-analyze — re-visit later, Overview renders, Reanalyze button present
- [ ] Reanalyze — content unchanged: returns cached, no LLM call (verify in logs)
- [ ] Reanalyze — content changed (manually mutate a metric): returns fresh, LLM called once
- [ ] Cron run — `last_analyzed_at` bumps, `overview_synthesis` populated for all analyzed plans
- [ ] Empty signals — section hides cleanly, no empty headings
- [ ] Paused campaign — `current_phase` flips to paused, restraint log shows "Holding because campaign is paused"
- [ ] Mocks gone — fresh campaign with no real data shows real empty state, not mock list

### 5.2 Performance check
- Cron timing: synthesis adds N×LLM calls per cron run (where N = analyzed plans across all users). Confirm `cron_metrics.atCapacityPct` stays under 70%.
- Reanalyze response time: cache hit < 100ms, cache miss < 3s.

### 5.3 Telemetry
- Log to `cron_metrics` (new fields or new table TBD): `synthesis_cache_hits`, `synthesis_cache_misses`, `synthesis_llm_ms`.

### 5.4 Ship
- `/review` against master
- `/ship` to create PR

---

## Files touched (rough inventory)

**New:**
- `src/services/overview/detectSinceLastChecked.js`
- `src/services/overview/detectThingsToWatch.js`
- `src/services/overview/detectWins.js`
- `src/services/overview/selectHeadline.js`
- `src/services/overview/synthesize.js` (shared by route + cron)
- `src/app/api/campaigns/[id]/refresh-analysis/route.js`
- `src/app/api/campaigns/[id]/mark-viewed/route.js`
- `src/hooks/campaign/useOverviewSynthesis.js`
- `src/hooks/campaign/useMarkViewed.js`
- `src/components/features/ads/AdCampaign/CampaignDetailPage/CampaignTab/Editorial/OverviewHeader.jsx`
- `src/components/features/ads/AdCampaign/CampaignDetailPage/CampaignTab/Editorial/OverviewHeadline.jsx`
- `src/components/features/ads/AdCampaign/CampaignDetailPage/CampaignTab/Editorial/SinceYouLastCheckedSection.jsx`
- `src/components/features/ads/AdCampaign/CampaignDetailPage/CampaignTab/Editorial/ThingsToWatchSection.jsx`
- `src/components/features/ads/AdCampaign/CampaignDetailPage/CampaignTab/Editorial/WinsSection.jsx`
- `src/components/features/ads/AdCampaign/CampaignDetailPage/CampaignTab/Editorial/RecommendationsTable.jsx`
- `src/components/features/ads/AdCampaign/CampaignDetailPage/CampaignTab/Editorial/HistoryInline.jsx`
- `src/components/features/ads/AdCampaign/CampaignDetailPage/CampaignTab/Editorial/EmptyState.jsx`

**Modified:**
- `src/components/features/ads/AdCampaign/CampaignDetailPage/CampaignTab/OverviewTab.jsx` — restructure
- `src/components/features/ads/AdCampaign/CampaignDetailPage/CampaignTab/DiagnosisActionsSection.jsx` — kill mocks (then delete)
- `src/components/features/ads/AdCampaign/CampaignDetailPage/CampaignHistoryLog/CampaignHistoryLog.jsx` — kill mocks
- `src/services/analysis/processUser.js` — fix typo, add stamping, cron pre-warm
- `src/services/analysis/evaluateCheckpoints.js` — restraint hooks, last_analyzed_at stamping
- `src/services/analysis/generateInferredPlan.js` — predictions + checkpoints
- `src/app/api/campaigns/[id]/analyze/route.js` — wire benchmarks, status to pushed, last_analyzed_at
- `src/services/analysis/diagnosis/runDiagnosis.js` — restraint hook
- `src/services/campaign/budgetAdvisor.js` — restraint hook

**Deleted:**
- `src/components/features/ads/AdCampaign/CampaignDetailPage/CampaignTab/CampaignTOC.jsx`
- `src/components/features/ads/AdCampaign/CampaignDetailPage/CampaignTab/OverviewHero/` (whole dir)

---

## Open risks for the sprint

1. **LLM cost.** First cron run after deploy synthesizes for every analyzed plan. Watch `synthesis_llm_ms` cumulative. Mitigation: stagger by user_id mod hour if it bites.
2. **Back-cast accuracy for inferred plans.** A 60-day-old imported campaign's `predictions` are inferred from observed averages, not real plan-time decisions. Variance numbers will say "0% variance" forever. Acceptable — the editorial Overview's signal still works (Wins, Things to watch, History), and the user can edit predictions in the Plan tab if they care.
3. **Restraint signal noise.** If we surface every gate that didn't fire, the user gets spammed. Cap to 1-2 most-recent restraints per page load.
4. **Detector silence on new campaigns.** First 14 days have insufficient data for trajectory scoring. Empty-state copy must read as "Blot is watching" not "nothing to report."

---

## Decision log

- 2026-04-28: SQL migration written, user applied to Supabase. Branch creation pending.
- 2026-04-28: Plan committed to repo for tracking.
