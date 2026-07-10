# BLOT-LIVING-DOCUMENT.md

Design doc for making the living document a true single source of truth across a
campaign's whole life: build → analysis → ongoing actions → results → learnings.

Status: Backend fully SHIPPED + tested (2666 pass, prod build green). The unified timeline
UI ("Story" tab) was built then REMOVED at the owner's call — not needed. All the data it
would have surfaced still exists (living_state, decision_log outcomes, per-grain metrics);
there is just no dedicated narrative view. One follow-on deferred (`ad_outcomes` — see below).
Author trace: audited via code + live DB on 2026-07-09.

### Final pass — the deferred items, finished

- **Chi-square winners, LIVE** — `cohortFromFresh` + `summarizeAdWinners` in
  `evaluateAdWinners.js`; the analyzer computes within-ad-set winners after `gatherFacts`,
  injects `facts.ad_winners`, and the reason prompt leads with the graded verdict (p<0.05)
  instead of eyeballing. Persisted per ad set to `test_evaluations` (lifecycleUpsert now
  handles the cohort shape + expire-once). Was post-mortem only; now live.
- **Budget-drift detection** — `syncToDb` fetches campaign budgets and returns them;
  `reconcilePlanBudgets.js` (called from `processUser` after the campaign sync) mirrors any
  CBO budget changed directly in Ads Manager back into `plan_data` and logs a
  `budget_changed_externally` audit entry. Budget-sync helpers extracted to
  `planBudgetSync.js` (single source, shared with the scale action). ABO (ad-set budgets)
  deferred.
- **Learning-reset / dead `scaleBudget` check** — the learning warning read an always-null
  `effective_status` column (never fired). Replaced with a real signal: a >20% change in
  the entity's recent `scaling_history` means Meta is relearning. Column read removed.
- **Timeline "Story" tab** — built (thesis + decisions-with-outcomes + watching-next),
  then REMOVED at the owner's call (not needed). Reverted cleanly: `TimelineTab/` folder,
  `useCampaignTimeline` hook, the tab registration, and the `/history` outcome-field
  additions are all gone; the campaign detail page is back to Campaign + Blot's Analysis.
  The underlying data remains, so a narrative view can be rebuilt later if wanted.

### Code review pass (2026-07-10)

Ran `/code-review high` (8 finder angles → verify). Fixed the 4 high-severity findings:
- **Outcome loop measured `dismissed` rows** (they carry `executed_at`) → wrote bogus verdicts
  for declined recommendations. Added a `MEASURABLE_ACTIONS` allowlist to the sweep query
  (also excludes `resume` — degenerate paused pre-window — and `set_account_spend_cap`).
  Dropped the dead `kill_ad`/`kill_adset` from `REMOVAL_ACTIONS`.
- **Settle-gate off-by-one** — measured at day 7 when the post window's last day isn't synced
  yet (sync lags a day) and stamped `measured_at` once → verdict on an incomplete window. Now
  waits `+POST_SYNC_LAG_DAYS`.
- **`reconcilePlanBudgets` falsy-zero** — a Meta `daily_budget:"0"` would zero the plan budget.
  Guard is now `> 0`.
- **`writeProductLearnings` single-row read** — my per-ad-set `test_evaluations` writes broke
  its `.find(level==='ad')`; now aggregates winners across all ad-level rows.

Review also CLEARED: no triple-counting, additive return shapes, the `lifecycleUpsert`
restructure (fixes a latent clobber), safe import removal, `pushed→paused` bugfix. Remaining
review notes (medium/low) tracked below as follow-ups. Full suite green (2668).

Review follow-ups — ALSO fixed (2026-07-10):
- **`pace_under_budget` false alarms** — now guards `days_since_delivery <= 1` (a paused
  campaign is dormant's job, not under-delivery) and excludes the learning-ramp days from the
  expected baseline (ramp grace), so a normally-ramping campaign no longer trips on day 4-5.
- **Evaluated-before-measured seam** — extracted `outcomeReadyDays` to `actionMonitorWindows`
  as the SINGLE "ready to judge" definition; both the outcome sweep and the analyzer's action
  ledger now use it, so the analyzer never calls a move "evaluated" before its verdict exists.
  (A move that already carries an outcome is evaluated regardless.)
- **N+1 in the sweep** — one batched `campaign_metrics_daily` read grouped by entity, instead
  of a SELECT per matured move.
- **Duplicated day-math** — `isoDay`/`addUtcDays` lifted to `dateFormat.js`, shared by the
  sync and the outcome sweep.
- **`ATTRIBUTION_SETTLE_DAYS`** — kept at 7 (documented as Meta's current max click window;
  28-day click was retired years ago, so per-account derivation isn't warranted).
- Below-cut: `snapshotEntityMetrics` skips the dead query for account-grain actions;
  `reconcilePlanBudgets` now counts + logs skipped ABO campaigns instead of silently dropping them.

### Deferred (deliberate, with reason)

- **`ad_outcomes` population** — its purpose is the threshold-calibration subsystem
  (per-ad verdicts keyed by `bucket_key` + `threshold_set_id`, read by
  `resolveAdOutcomesBands`). Populating it meaningfully needs that subsystem's writer;
  writing bare verdict rows now would be semantically thin. The chi-square live wiring
  already delivered the per-ad winner rigor that was the real gap. Belongs to
  `project_ad_outcomes_layer`.
- **Attribution-window stamping** — the 7-day re-pull (Phase 1) already captured the
  correctness win; an explicit stored window column is low marginal value and a schema add.
- **ABO ad-set budget drift** — CBO covers Blot's default structure; ad-set-grain drift is
  a later pass.

### Phase 3 — shipped (the under-delivery signal)

- **`pace_under_budget` watch condition** (`watchConditions.js`) — the mirror of
  `pace_over_budget` that never existed. Trips when a DELIVERING campaign (guarded to
  `spend_7d > 0` so a fully stopped one stays the `dormant` condition, and past the ramp
  days) spends under 0.5x its planned daily pace. Closes the biggest silent-drift gap:
  "you budgeted $50/day, Meta is only spending $18." Derived from the single source, so it
  seeds `living_state.watching_for` prose and the monitor evaluates it. Unit-tested.
- **Deliberately NOT a bell notification** — the severe-only philosophy
  (BLOT-NOTIFICATIONS-CUT.md, `NOTIFIABLE_TRIGGERS = {dormant, no_conversions}`) keeps
  pacing as strategic judgment surfaced in the living_state + Analyze, not a nag. One line
  to promote it to the bell later if wanted.

Deferred (deliberate — scoped as their own follow-ons):
- **Budget-drift detection** (external Ads-Manager budget edits stale the plan) — needs a
  CBO/ABO-aware budget fetch in `syncToDb` (budget lives at campaign level for CBO, ad-set
  for ABO) + reconcile logic. Moderate build, lower frequency. The shipped under-delivery
  signal already catches the most impactful budget problem (under-spend).
- **Unified living-document timeline UI** — the DATA foundation is now complete
  (`living_state`, `decision_log` with measured outcomes, per-grain metrics). The view
  itself is a real front-end build that deserves a design pass (`/plan-design-review`) and
  its own session, not a rushed bolt-on.

### Phase 0 — shipped (correctness), and what verification disproved

Verifying against the LIVE DB before editing killed two of the four suspected bugs:
- **`campaigns.status='archived'` is VALID** — a later migration added `archived` to the
  CHECK. The execute-route archive write is fine, not a violation.
- **go-live `status:'live'` targets `campaigns` (valid), not `campaign_plans`** — the audit
  mis-attributed the table. No CHECK violation.

Real fixes made:
- **Ad → ad-set parenting by id** (`gatherFacts.js`) — was matching on ad-set NAME, which
  mis-parents ads when two ad sets share a name; now matches `adsetId` (name only as fallback).
- **Status contradiction resolved** (`plans/[id]/route.js`) — the plan PATCH mapped
  `pushed → "live"`, contradicting the push route (`pushed → "paused"`) and setting `live`
  with a null `went_live_at`, which breaks the `in_meta_drafts`-vs-`paused` tiebreaker. Now
  maps `pushed → "paused"`; only go-live flips to `live` and stamps `went_live_at`.

Deferred (deliberate):
- **Breakdown mislabel** — cron writes account-aggregate age/gender/placement rows tagged
  `entity_type='campaign'` with a null `entity_id`, so readers filtering by `entity_id` never
  match them (orphaned, not actively corrupting), and the analyzer uses correctly-scoped LIVE
  breakdowns anyway. Fixing it properly means per-campaign breakdown calls (N extra API
  calls) for low value. Left as-is; revisit only if stored breakdowns get a real consumer.
- **Missing ad-level rows on the dogfood account** — Phase 1 fixed the granularity (daily
  pull + campaign_id); the 0-row state is most likely an empty/near-idle account. Verify on
  an active account after the next daily sync rather than assuming a bug.

### Phase 2 — shipped (the outcome loop)

No schema change needed — `decision_log.post_metrics` / `outcome` / `measured_at` already
existed and were empty.

- **`measureActionOutcomes.js`** — for each executed move, once it is old enough that
  attribution has settled (`max(monitor window, MIN_SETTLE_DAYS=7)`), aggregates the
  subject's own settled before/after windows from the per-grain ledger and writes a verdict
  (`improved` / `worse` / `flat` / `inconclusive`) + `post_metrics` (pre/post CPA, ROAS,
  `cpa_change_pct`). Removal moves (pause/archive) are judged on the parent campaign (the
  killed entity's post-metrics are ~0 by design); every other move on the entity it targeted.
  Idempotent (only touches `measured_at IS NULL`; stamps it). Pure helpers unit-tested.
- **DRY into the daily sync** — called from `processUser.js` right after metrics land, so it
  reuses the freshly re-pulled ledger. No new cron, no second Meta fetch (answers the
  "too many crons" concern).
- **Single source for the monitor window** — extracted `MONITOR_WINDOWS_DAYS` to
  `actionMonitorWindows.js`; both the analyzer's action ledger and the outcome sweep import
  it, so they agree on when a move is judgeable.
- **Loop closed back to the analyzer** — `fetchPriorAnalyses` now selects `outcome` +
  `post_metrics`; `buildActionLedger` surfaces them; the reason prompt tells Blot to lead
  with the measured verdict ("the cut worked: CPA fell 22%") instead of re-eyeballing.

Remaining in Phase 2 (deferred, deliberate — kept the slice reviewable):
- **`ad_outcomes` population** — its own build (keyed to `generated_ads.id` + threshold sets,
  tied to the creative system). Separate from action-outcome measurement. See
  `project_ad_outcomes_layer`.
- **Chi-square (`evaluateAdWinners`) into the live analyzer** — currently post-mortem only.
- **Learning-reset stamping** — the 7-day settle window covers the common case; explicit
  relearn suppression is a refinement.

### Phase 1 — shipped

- **Ad-set daily rows now persist.** `syncMetaMetrics` pulls campaign / ad-set / ad
  levels as daily rows via `getDailyInsights` (`syncMetrics.js`). Ad level was switched
  from `getInsightsWithBreakdowns` (window-aggregated) to `getDailyInsights` so it's a
  real daily series; `campaign_id`/`campaign_name` are now requested at ad + ad-set level
  (`insights.js`) so granular rows join back to their campaign. This also fixes
  `scaleBudget`'s ad-set CPA baseline, which read non-existent `entity_type='adset'` rows.
- **Attribution re-pull widened.** `resolveSyncWindow` now re-pulls a trailing 7-day
  settle window every run (was ~1 day on a healthy cron), so late-attributed conversions
  overwrite the frozen under-counted rows. This is the substrate the outcome loop needs
  and it directly de-corrupts the existing revert-scale read. `resolveSyncWindow.test.js`
  updated.
- **Per-entity metric snapshot on actions.** New `snapshotEntityMetrics.js` reads the
  acted entity's OWN latest daily row. Wired into both action paths — `campaign-actions/
  execute` (Path A, previously wrote NO pre_metrics) and `lifecycle-actions` (Path B,
  previously campaign-grain only) — so every `decision_log` row now carries a grain-correct
  "before." Unit-tested.
- **Read-path safety.** Audited every `campaign_metrics_daily` reader; all live readers
  already scope `entity_type`. Hardened the one orphaned unscoped query
  (`fetchCampaignData`) against future triple-counting.

Deferred out of Phase 1 (deliberate, not overlooked):
- **Attribution-window stamping** (explicit `action_attribution_windows` + a stored window
  column) — needs a schema change, which requires explicit approval. The re-pull fix
  captures the correctness win without it.
- **`effective_status` / learning-state** — insights don't carry learning state, so the
  honest fix needs an ad-set-entity fetch the cron doesn't do. Bandaging it into the daily
  metrics row would be the wrong home. Flagged for Phase 2 alongside learning-reset stamping.

---

## 1. The problem, stated precisely

The living document today is **strategically coherent but empirically shallow.**

- **Reasoning is high-grain.** The analyzer genuinely thinks per-campaign, per-ad-set,
  and per-ad. Its fact sheet carries each entity's own spend, CPA, ROAS, profitability,
  significance, and a per-entity graded funnel with a localized weak stage
  (`src/services/analysis/onDemand/gatherFacts.js`). Recommendations are targeted to a
  resolved Meta entity with per-entity safety gates (`guard.js`). This is agency-grade
  and should be kept.

- **Memory is low-grain.** The durable record only stores campaign-level truth, targets
  actions without snapshotting the numbers that justified them, and never records whether
  an action worked.

Blot makes a smart ad-set call, executes it correctly, then has near-total amnesia about
what that ad set looked like and whether the call was right. That is the difference
between "gives good advice each session" and "runs your ads well over weeks."

### Verified evidence (live DB + code)

| Finding | Evidence |
|---|---|
| Durable time-series is campaign-only | `campaign_metrics_daily`: all rows `entity_type='campaign'`; 0 adset, 0 ad. `campaign_funnel_daily`: 2 rows total. |
| Ad-set performance never persisted | `adset` enum is legal but the cron writes only `level:campaign` + `level:ad` (`syncMetrics.js:59-60`); adset data is fetched live and discarded (`fetchFreshData.js:70`). |
| Action rows omit justifying metrics | `guard.js:118` writes `signal_data = {source, target_ref, urgency, goal, title}` — no per-entity CPA/spend/ROAS snapshot. |
| Action outcomes never measured | `decision_log`: 15 rows, 0 with `post_metrics`, 0 with `outcome`. |
| `ad_outcomes` dead | 0 rows; read by 2 sites, written by none. |
| Chi-square winner detector runs only post-mortem | `evaluateAdWinners.js` invoked only from `crystallizeLearnings.js` (ended campaigns); `analyzeCampaign.js:228` passes no evals to the live path. |
| Breakdowns account-aggregate, mislabeled | cron breakdown calls pass no `level`; rows hardcoded `entity_type='campaign'` (`transformMetrics.js:95`). |
| Ad→ad-set parenting name-matched | `gatherFacts.js:712` matches by name though `adsetId` is available. |
| Status split-brain | `campaign_plans.status` vs `campaigns.status` vs Meta; writers disagree; `'archived'` violates CHECK. |

---

## 2. North star and principles

1. **One canonical record per grain, everything else reads it.** Facts (status,
   objective, budget, Meta IDs) live in one authoritative place; JSON blobs and mirrors
   are caches that must sync, never divergent sources.
2. **Remember at the grain you act on.** If Blot decides at the ad-set/ad level, it must
   store the ad-set/ad time-series and snapshot the entity's metrics onto every action.
3. **Every action gets an outcome.** A decision without a measured result is a dead entry.
4. **Deterministic substrate, LLM synthesis.** Metrics, snapshots, outcome math are
   deterministic. The LLM reasons over them; it does not invent the numbers.
5. **Don't overbuild.** Persist what drives a decision or a learning. Do not warehouse
   every breakdown "because we can." Explicit non-goals in §7.

---

## 3. Target data model (3 grains × 5 layers)

A campaign is a hypothesis test nested at three grains, each answering a different
question:

- **Campaign** — "Is this product/offer economically viable?"
- **Ad set** — "Which audience / placement / optimization wins?" (most money won/lost here)
- **Ad** — "Which creative / hook / angle wins?" (feeds future creative)

Each grain needs five layers. `✓` have it, `✗` missing, `⚠️` partial.

| Layer | Campaign | Ad set | Ad | Home |
|---|:--:|:--:|:--:|---|
| Definition (what we test) | ✓ | ✓ | ✓ | `campaign_plans.plan_data` (drifts after launch) |
| Time-series truth (daily) | ✓ | ✗ | ⚠️ | `campaign_metrics_daily` / `campaign_funnel_daily` |
| Decisions (what changed, why) | ✓ | ✓ | ✓ | `lifecycle_actions` + `decision_log` (no metric snapshot) |
| Outcomes (did it work) | ✗ | ✗ | ✗ | `decision_log.post_metrics` (unwritten), `ad_outcomes` (dead) |
| Learnings (crystallized) | ✓ | ⚠️ | ✗ | `product_learnings` |

The two empty rows — **time-series truth and outcomes at the ad/adset grain** — are
exactly the grain Blot acts on. That is the whole build.

---

## 4. Phased build

Sequencing is load-bearing: outcomes depend on time-series (can't measure "did scaling
this ad set help" without the ad set's daily numbers). Each phase is shippable with a
clear "done."

### Phase 0 — Correctness (cheap, no new concepts)

Fix what is wrong before adding anything.

- **Ad→ad-set parenting by id.** `gatherFacts.js:712` — match on `adsetId`, not name.
- **Status model unification.** One canonical lifecycle derivation; remove the
  CHECK-violating `'archived'` write; reconcile the push→`paused` vs push→`live`
  disagreement (see `project_campaign_status_taxonomy`).
- **Breakdowns scoping.** Either scope the cron breakdown calls per-campaign and label
  `entity_type` correctly, or stop writing mislabeled account-aggregate rows. (May defer
  under Advantage+ — see §7.)
- **Verify missing ad-level rows.** The cron *intends* to write `entity_type='ad'`
  (`syncMetrics.js:60`) but the table has none. Confirm on an active account whether this
  is account state or a real sync bug before building on top of it.

Done when: status derives from one function, parenting uses ids, and ad-level rows are
confirmed landing (or the bug is filed).

### Phase 1 — Persist the grain we act on (highest leverage)

- **Ad-set daily rows.** The live fetch already computes per-adset metrics
  (`summarizeAdSets`, `fetchFreshData.js:251`); the daily sync already calls Meta. Add the
  `adset` level to the sync writer (`upsertRows.js` / `transformMetrics.js`) so
  `campaign_metrics_daily` gets `entity_type='adset'` rows. Small surface — the column and
  enum already exist.
- **Metric snapshot on every action.** At decision time, write the targeted entity's own
  `{spend_cents, conversions, cpa_cents, roas, ctr, frequency, significance}` into
  `lifecycle_actions.signal_data.entity_metrics` and `decision_log.pre_metrics`. This is
  the prerequisite for Phase 2 — you can't judge an outcome without the "before."

Done when: querying `campaign_metrics_daily` returns adset rows, and every new
`lifecycle_actions` / `decision_log` row carries a structured before-snapshot.

### Phase 2 — Close the outcome loop (the feedback engine)

- **Outcome measurement.** After the settling window (see §5 — must respect Meta
  attribution, NOT a naive 72h), snapshot `post_metrics` from the now-per-entity daily
  ledger and write an `outcome` verdict (`improved` / `worse` / `flat` / `inconclusive`)
  onto the `decision_log` row and, where relevant, `ad_outcomes`.
- **Wire chi-square into live.** Pass `evaluateAdWinners` output into the on-demand
  analyzer (`analyzeCampaign.js:228`) so live winner calls are statistically gated, not
  eyeballed. Persist the eval into `test_evaluations` on the on-demand path.
- **Feed outcomes back.** Matured outcomes update `living_state` ("we scaled ad set 2, CPA
  fell 22%, worked") and enrich `product_learnings`.

**DRY approach (answers the "too many crons" concern):** do NOT add a standalone outcome
cron. The daily `sync-metrics` run already refreshes exactly the metrics the outcome loop
needs, in the same pass. Put the logic in its own module
(`src/services/analysis/measureActionOutcomes.js`) and have `processUser.js` call it after
metrics land. Reuse the substrate and isolate the concern — DRY where it pays (no second
fetch, no second schedule), not forced into a cron route where it doesn't belong.

Done when: `decision_log` rows acquire `post_metrics` + `outcome` automatically, and a
later analysis reads back "here's what our last moves did."

### Phase 3 — Unify the surface (UX / UI)

The reasoning already exists; it just isn't shown as one coherent story. Today the story
is fragmented across the Report tab (LLM narrative), separate AdSets/Ads tabs
(deterministic tables, disconnected from the narrative), and the bell.

- **One living-document view per campaign:** a vertical timeline —
  *plan/thesis → what happened (per grain) → decisions → outcomes → learnings.*
- **Deterministic per-entity breakdown** in the report (today the per-ad table only
  appears if the LLM chooses to write it; the structured `segmentSignal`/`creativeSignal`
  are persisted but not rendered as a table).
- **Notifications stay pointers** into this view (existing rule, keep it).

Done when: a user can open one screen and see the campaign's entire life as a single
narrative, with every decision showing its before → after → verdict.

---

## 5. Attribution integrity — a Phase-1 prerequisite, and a live bug fix

**Resolved (was an open question).** The outcome loop's timing must respect Meta
attribution or it will lie — and the audit found the substrate can't support it today AND
that the corruption already exists in live code.

Verified:

- **No attribution window is ever requested from Meta** (`insights.js:167-209` has no
  `action_attribution_windows`). Stored `conversions`/`conversion_value` reflect the
  account default (usually 7-day click / 1-day view), **unstamped** — if a user changes
  the account setting, every stored number silently shifts meaning.
- **The re-pull window collapses to ~1 day on a healthy cron.** `resolveSyncWindow`
  (`syncMetrics.js:37-44`) re-pulls `[last_synced_day → yesterday]`; with daily runs that
  is a single day. Days D+2…D+7 of the attribution tail are **written once and frozen**,
  so late-attributing conversions never land. The sync is idempotent (good) but never
  re-visits matured days (bad).
- **`SETTLING_DAYS = 2`** (`gatherFacts.js:226`) under-discounts Meta's real 7-day tail.
- **The live revert-scale logic already exhibits the exact corruption we're guarding
  against.** `recommendRevertScale.js:75-92` computes post-scale CPA over a 24–48h window
  of the least-settled daily rows and can revert a scale that actually worked, because
  spend is real-time while conversions are still filling in. The LLM-facing settling
  discount is not applied in this deterministic path.

**Therefore, before any outcome loop (and worth doing on its own to fix the revert bug):**

1. **Re-pull a fixed trailing window ≥ the click window (7 days) every sync**, so matured
   conversions overwrite frozen days. (Small change to `resolveSyncWindow`.)
2. **Request `action_attribution_windows` explicitly and stamp the window on stored rows**
   so numbers are provenance-carrying and comparable.
3. **Outcome/revert judgments wait for the settled window** (or apply the settling
   discount the analyzer already gives the LLM). Reconcile `SETTLING_DAYS` with the real
   click window.

This moves into **Phase 1** (prerequisite for Phase 2, and it fixes a real revert bug now).

---

## 6. Migrations anticipated

Minimal — most columns already exist.

- No new column for adset time-series (`campaign_metrics_daily.entity_type='adset'` is
  already legal).
- `lifecycle_actions.signal_data` and `decision_log.pre_metrics` are JSONB — no migration,
  just write the snapshot.
- `decision_log.post_metrics` / `outcome` / `measured_at` already exist — populate them.
- `ad_outcomes` already exists — populate it.
- Possible: an index on `decision_log (measured_at IS NULL)` for the outcome sweep.

The point: this build is mostly wiring and correctness, not schema expansion. No new
tables in Phases 0–2.

---

## 7. Non-goals (explicit anti-overbuild)

- **No per-ad/per-adset demographic breakdown warehouse.** Under Advantage+ delivery,
  acting on age/gender/placement fragments delivery; the analyzer intentionally steers
  away from it (`reason.js:225-239`). Keep breakdowns as context only; do not build a
  granular breakdown store.
- **No new orchestration framework.** Reuse the existing sync pipeline and action registry.
- **No autonomous execution.** Human-in-the-loop is preserved everywhere (per
  PRODUCTION-GRADE.md).
- **No rebuild of the reasoning layer.** It works. This build is about memory and feedback.

---

## 7b. The third axis: integrity & drift (independent analysis)

The first cut framed the gap as **grain** (remember at the level you act) and **feedback**
(measure outcomes). An independent pass found a third property a living document needs:
**integrity** — knowing when what it remembers is stale, provisional, or diverged from
reality. This is where "runs your ads well over weeks" quietly fails. Findings:

**Silent drift — reality moved, the document didn't notice:**

- **No under-delivery pacing signal (highest-impact drift gap).** The only budget-pace
  trigger, `pace_over_budget` (`watchConditions.js:300`), fires on OVER-delivery and "rarely
  fires." There is **no `pace_under_budget`**. Blot never says "you budgeted $50/day, Meta is
  only delivering $18." Two playbooks that could support this (`budgetPacingPlaybook.js`,
  `campaignLifecyclePlaybook.js` spend-trend) are **dead code** — read as coverage, aren't.
  → Add a `pace_under_budget` watch trigger mirroring the over-pace one. Low effort, high value.
- **No budget-drift detection.** Plan-vs-live budget syncs only when *Blot* changes it
  (`execute/route.js:641`). If the user edits budget directly in Ads Manager, `plan_data`
  goes stale silently — no detection, no notification.
- **Edit-induced learning resets are never recorded.** The registry flags
  `resetsLearning: true` (`registry.js:41`) and the LLM is told to weigh it, but when a
  resetting edit executes, nothing stamps "learning reset at T, relearn until T+~7d." The
  next analysis only knows via the live status re-read; it can't attribute the reset to
  Blot's own edit or suppress judgment during the window it caused. **This also gates the
  outcome loop:** don't measure an action's outcome while it's still relearning.

**Silent corruption / dead data — a stored value nobody notices is wrong:**

- **`campaign_metrics_daily.effective_status` is hardcoded `null`** (`transformMetrics.js:78`).
  Consequence: `scaleBudget.js:120-157`'s "Meta still learning, hold the scale" cooldown
  reads an always-null column and **never fires** — a latent bug, and no per-day status
  history exists.
- **`plan_data._learningStatus` is read in 6 places, written in 0** — the monitor/overview
  learning flag is dead data (effectively always false/null).
- **`DETECTED_USER_ACTION` sentinel** (`registry.js:189`) is defined for "owner acted
  directly on Meta" but **never written** — the intended continuity record doesn't exist.
- **Breakdowns mislabeled** `entity_type='campaign'` from account-aggregate calls (Phase 0).

**Series integrity (mostly solid, two edges):**

- Upserts are idempotent and missed days self-heal via backfill (good).
- **Partial-day silent rows:** if one of the 5 `Promise.allSettled` Meta calls fails
  (`syncMetrics.js:58-64`), the day's core rows land but funnel/breakdown silently don't,
  with no "partial" marker. A partially-failed sync is indistinguishable from a low-delivery day.
- **>30-day outage** exceeds the backfill cap and leaves a permanent hole (bounded, defer).

**What's genuinely solid (leave alone):** campaign status reconciliation
(`syncToDb.js`), durable ad-rejection recording (`generated_ads.status` + plan audit via
webhook), heartbeat-based sync-health paging, and three redundant end-of-test detectors.

### Priority within this axis (anti-overbuild)

- **Do now (correctness / near-free):** fix `effective_status` null + the dead `scaleBudget`
  cooldown; wire or delete `_learningStatus`; fold the attribution re-pull (§5).
- **High value, low effort:** `pace_under_budget` under-delivery trigger.
- **Medium:** budget-drift detection; learning-reset stamping (also improves the outcome loop).
- **Defer (bounded/low-frequency):** Meta-ID liveness sweep, partial-day marker, >30d hole,
  EMQ/CAPI scores (already deferred in v5), per-entity breakdown warehouse (non-goal).

## 8. Sequencing summary

```
Phase 0  Correctness ............ parenting-by-id, status unify, verify ad rows,
                                   effective_status null bug, dead _learningStatus,
                                   breakdown mislabel
Phase 1  Persist + settle ....... adset daily rows + metric snapshot on actions
                                   + attribution re-pull/stamp (§5, fixes revert bug)  ← start here
Phase 2  Close the loop ......... outcome measurement (DRY into sync, settling-aware)
                                   + chi-square live + learning-reset stamping
Phase 3  Integrity + surface .... pace_under_budget, budget-drift detection,
                                   one living-document timeline view
```

Start with Phase 1: it is the prerequisite for the feedback loop, it fixes the live
revert-scale attribution bug, and it is the smallest surface. Phase 0 items are cheap
correctness fixes that can land alongside it.
