# Analysis + Monitor Subsystem — Wired-vs-Dead Map

Living reference for what actually runs in the campaign **analysis** and **monitor** paths.
Built 2026-07-10 from a full code trace + live-DB check (dogfood project). Verify before trusting; update when you change wiring.

## The two live entry points (there is NO analysis cron)

1. **Manual analysis (the only LLM path).** `POST /api/campaigns/[id]/analyze`
   → `src/services/analysis/onDemand/analyzeCampaign.js` runs **fetch → gatherFacts → reason (LLM) → guard → persist**.
   Analysis only happens when the user clicks Analyze. No cron ever calls the analyzer.

2. **Daily monitor (deterministic tripwire, no LLM).** cron `monitor-campaign-plans` (07:30 UTC)
   → `buildMonitorSnapshot` (cheap, from already-synced metrics, no Meta call) → `evaluateWatchTriggers` → `notifyWatchTrips`.
   It watches, it never analyzes. The expensive read is deferred to the user's click.

## Crons (vercel.json) — all deterministic, none reason

| Cron | Schedule | Role | Notifies? |
|---|---|---|---|
| `sync-metrics` | daily 06:00 | pulls Meta metrics → `campaign_metrics_daily`; feeds the monitor | `diagnosis` (token expiry, campaign paused) |
| `monitor-campaign-plans` | daily 07:30 | watch-condition tripwire on pushed plans | `plan_watch` (severe only) |
| `aggregate-benchmarks` | monthly | rolls up `platform_benchmarks` (0 rows so far) | no |
| `sync-ad-review` | hourly | polls Meta ad review status | `meta_review_approved` / `_rejected` |
| `sync-pixel-health` | weekly Mon | `pixel_health_snapshots` | no |
| `sync-audience-matching` | every 15 min | polls customer-list match status | `audience_ready` / `audience_too_small` |

## Notifications are SEVERE-only pointers

`notifyWatchTrips.js` evaluates 9 watch conditions but only two ever ring the bell:
```js
const NOTIFIABLE_TRIGGERS = new Set(["dormant", "no_conversions"]);
```
The other 7 (break_even, cost_per_result, weekly_volume, fatigue, deadline_approaching, budget_pace, metric_anomaly) evaluate silently — they seed `living_state` prose but do not notify. Their `TITLES`/`EMAIL_PREF` entries are therefore **unreachable dead config** (intentional per BLOT-NOTIFICATIONS-CUT.md; safe to prune).
Notifications are pointers only, never action buttons. Analysis stays the user's call.

## Living-state / continuity / ledger — status

| Concept | Status | Evidence |
|---|---|---|
| `living_state` / `watching_for` (P7↔P8↔P7) | **WIRED** | written `persistLivingState.js`, read by next analysis + the monitor |
| `analysis_ledger` (advisories, chat-answered) | **WIRED** | table live (18 rows); `ledgerUpsert` writes, `record_analysis_outcome` tool updates, `fetchPriorAnalyses` reads back |
| `lifecycle_actions` (executable moves) | **WIRED** | 144 rows; written by guard/persist, executed via `/api/campaign-actions/execute` |
| `decision_log` (executed-move history) | **WIRED** | 15 rows; every execute/dismiss writes; read for continuity |
| `product_learnings` + `campaign_metrics_daily` capture | **WIRED (data thin)** | crystallizes on campaign end; only 1 learning row + 26 daily rows so far |
| Learning **read-back** into prompts | **WIRED at prompt level** | `formatPriorKnowledge` injects priors into analyzer `reason` prompt + planning `buildChoicePrompt`. Thin because data is sparse. |
| Action **execution** — which levers are real | **PARTIAL** | executable: scale_budget, reduce_budget, kill_ad, kill_adset, pause/unpause, placement_edit. Proposal-only (executable:false): refresh_creative, add_creative_to_existing_adset, test_new_audience, offer/lp/bid/event changes |
| `addCreativeToAdSet` executor | **EXISTS + wired to `add_creative` action**, but `refresh_creative` registry entry is gated off (policy, not missing code) |

## Dead / orphaned (safe-to-clean, verified)

- **`src/services/analysis/fetchCampaignData.js`** — no importers. Superseded by `fetchFreshCampaignData`. Delete candidate.
- **`ad_outcomes` table** — exists, 0 rows, **no writer anywhere in code**. Orphaned. `resolveAdOutcomesBands.js` reads a table that is never filled.
- **`campaign_thresholds` table** — exists, 0 rows, 0 code references. Orphaned (v5 threshold storage never wired).
- **`folklore_validation_log` table** — exists, 0 rows, 0 code references. Orphaned (v5 planned).
- **`plan_checkpoints` table** — 0 rows; `game_plan.checkpoints/contingencies/branch_points` are inert (never fire).
- **`notifyWatchTrips` TITLES/EMAIL_PREF** — 7 title entries + 1 email-pref entry unreachable (see above).
- Already deleted (memory may still mention as if live): the v4 **9-pass analyzer**, `src/services/analysis/v5/`, `src/services/diagnostics/`, `thresholdGenerator.js`. All gone from disk.

## Wired tables (row counts as of 2026-07-10 dogfood)

Active: `campaign_health_scores` (117), `diagnosis_results` (137), `lifecycle_actions` (144), `analysis_ledger` (18), `decision_log` (15), `campaign_metrics_daily` (26), `campaign_funnel_daily` (4), `pixel_health_snapshots` (14), `notifications` (9), `product_learnings` (1).
Wired-but-empty (writer exists, no qualifying data yet): `test_evaluations`, `campaign_metrics_breakdowns`, `shopify_orders_daily`, `platform_benchmarks`.
