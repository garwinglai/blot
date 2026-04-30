# Blot v5 — Phase D Spec: Meta API + Sync Extensions

**Phase:** D — Meta API + sync extensions
**Estimated days:** 2-3 (per master doc Section 22)
**Status:** spec drafted, awaiting founder approval before build session
**Derived from:** `BLOT-V5-ARCHITECTURE.md` (locked source of truth)
**Precedence:** if this spec contradicts the master doc, the master wins. Stop and reconcile.
**Depends on:** Phase A complete (all v5 schema substrate landed — verified per Change Log entry 2026-04-29). Phase B + C are not preconditions for Phase D — D is purely data-plumbing on the ingest side and runs in parallel with the plan/UI work.

---

## 0. Phase intent

Phase D teaches the **Meta sync pipeline** to ingest the new v5 data dimensions, and ships the **weekly pixel-health snapshot writer**. After Phase D, every daily cron tick:

1. Pulls the new Meta insight fields (`outbound_clicks`, `unique_outbound_clicks`, `video_3_sec_watched_actions`, `video_thruplay_watched_actions`, `video_p25/p50/p75/p95_watched_actions`) at both campaign and ad levels.
2. Persists them into the 8 new columns on `campaign_metrics_daily` and `campaign_funnel_daily` (already migrated in Phase A).
3. The weekly pixel-health cron writes a row per `(user, pixel, week)` into `pixel_health_snapshots` (already migrated in Phase A) capturing what Meta exposes today: per-event counts, last-fired timestamps, and best-effort EMQ/CAPI dimensions.
4. Two pure read-time helpers ship for downstream use in Phase F: 3-day rolling spend share per ad (Meta-starvation signal for `kill_signal` branch) and per-angle / per-hook rollups via `campaign_funnel_daily ⋈ creative_experiments`. Neither helper is wired into the analyzer in Phase D — they sit unused, ready for Phase F to import.

**Phase D is pure ingest/plumbing.** It writes no UI, no LLM calls, no analyzer logic, no plan-data shape changes. The deliverable is verified by SQL: open the DB after a cron run, confirm new columns are populated, confirm a row exists in `pixel_health_snapshots` for the current week.

The `write.js` push side of Meta is **explicitly unchanged.** Master Section 25 marks it KEEP and Phase B already added the pre-push angle backfill; Phase D adds nothing to the push path.

---

## 1. Locked decisions from the master doc that affect this phase

These are verbatim references. Build session must read each in the master doc before writing code.

### From Section 18 — Meta API integration (verbatim)

> **New fields pulled from Meta insights API:**
> - Video metrics: `video_3_sec_watched_actions`, `video_thruplay_watched_actions`, `video_p25/p50/p75/p95_watched_actions`, `video_avg_time_watched_actions`
> - Click fields: `outbound_clicks`, `unique_outbound_clicks`
> - Existing pulled fields stay unchanged

> **Schema additions to `campaign_metrics_daily` and `campaign_funnel_daily`:**
> - `video_3_sec_watched`, `video_thruplay_watched`, `video_p25_watched`, `video_p50_watched`, `video_p75_watched`, `video_p95_watched`, `outbound_clicks`, `unique_outbound_clicks`

> **EMQ + CAPI tracking — new table `pixel_health_snapshots`:**
> - Columns: `(user_id, pixel_id, snapshot_date, emq_scores JSONB, capi_coverage JSONB, last_fired_per_event JSONB, computed_at)`
> - Weekly cron sync (EMQ doesn't change daily)

> **Spend share / Meta starvation:** computed on read (3-day rolling window) for kill_signal trigger. Not stored.

> **Per-angle / per-hook rollups:** computed on read by JOINing `campaign_funnel_daily` with `creative_experiments`. Denormalized tables deferred to v1.1 if read latency hurts.

Phase D implements every line above. The "computed on read" lines mean: ship the helper functions, do **not** add columns or scheduled rollup tables. Master Section 26 anti-pattern: don't denormalize until read latency proves necessary.

Note: master Section 18 lists `video_avg_time_watched_actions` in the API field list but **not** in the schema-additions list. Phase A's migration matches the schema list (8 columns, no `video_avg_time_watched`). Phase D follows the schema, not the API list — `video_avg_time_watched_actions` is **not pulled in v1**. (If Phase F discovers it needs avg-time-watched for hook diagnosis, it will land via a v5.x additive column, not Phase D.)

### From Section 17 — diagnostic services (verbatim, binding)

> **lp_failure waterfall (D1-D4 deterministic, then LLM):**
> - D1 — Pixel health (derived heuristic v1: LPV/outbound_click ratio. <50% = "may not be firing reliably," <30% = "likely broken/blocked." Real Meta diagnostic API integration deferred to v1.1+)

The D1 derived heuristic is **analyzer-time** (Phase F), not Phase D. Phase D's `pixel_health_snapshots` writes are a **separate** concern: they capture Meta-side EMQ/CAPI/last-fired data weekly. D1 will read `campaign_funnel_daily` directly (LPV ÷ outbound_clicks per campaign) at analyzer tick — not the snapshot table.

Per Section 26: "Don't write a new pixel health diagnostic from scratch. Use the derived heuristic (LPV/outbound_click ratio) per Section 17." Phase D honors this by **not** building any "is the pixel healthy" judgment in the snapshot writer. The writer just records what Meta returns — interpretation is Phase F.

### From Section 19 — schema (verbatim, already landed)

> **`campaign_metrics_daily` and `campaign_funnel_daily`:**
> - ADD 8 columns each (video metrics + outbound clicks)

> **New tables:**
> - `pixel_health_snapshots`
> - `folklore_validation_log` (append-only)

These are **all in place from Phase A** (verified per Change Log 2026-04-29 — see migration files `20260429_v5_metrics_video_outbound.sql` and `20260429_v5_create_pixel_health_snapshots.sql`). Phase D **populates** them. No migrations land in Phase D. If a build session feels a column is missing, **stop and confirm**.

`folklore_validation_log` is **not** Phase D's concern. That table is populated by the analyzer in Phase F.

### From Section 22 — build phasing (verbatim)

> | D | Meta API + sync extensions | 2-3 |

> **Tracer-bullet recommendation:** for Phases D-F, build hook_failure end-to-end first across all backend phases before adding other branches.

Phase D's scope across the tracer-bullet (`hook_failure`) is: pull `video_3_sec_watched_actions` per ad, persist it into `campaign_funnel_daily.video_3_sec_watched`. That's the data that lets Phase F compute hook-rate per ad. Phase D does **not** need to pull anything else specifically for hook_failure; the other new fields support the rest of the funnel taxonomy.

### From Section 25 — wire map (verbatim, binding)

> **Critical rule: extend these files, do not create parallel ones.**

> | `src/services/meta/campaigns/read.js` | Insights pull | EXTEND fields list (video metrics, outbound clicks) |
> | `src/services/meta/campaigns/transform.js` | Meta response → Blot shape | EXTEND with new fields |
> | `src/services/meta/campaigns/write.js` | Push campaigns to Meta | KEEP unchanged |

> | `src/services/analysis/fetchCampaignHealthData.js` | Pull metrics for analyzer | EXTEND with new column reads (video metrics, outbound) |
> | `src/services/analysis/transformMetrics.js` | Metrics shape transformation | EXTEND with new fields |

**Wire-map note:** `fetchCampaignHealthData.js` doesn't exist in the repo today. The actual file is `src/services/analysis/fetchCampaignData.js`. The wire-map intent is clear; build session must flag this discrepancy at pre-flight (per Phase B precedent) and confirm with founder before editing. The functional file uses `select("*")` and so will pick up new columns automatically — Phase D's edit is documentary (a comment confirming the v5 columns are now live), not behavioral.

### From Section 26 — anti-patterns (verbatim, binding)

> - **Don't create new tables when columns suffice.** v5 adds exactly 2 new tables, both explicitly listed in Section 19: `pixel_health_snapshots` (genuinely new concern — weekly EMQ + CAPI snapshots) and `folklore_validation_log` (append-only validation tracking, must not mix with operational queues).

> - **Don't write a new pixel health diagnostic from scratch.** Use the derived heuristic (LPV/outbound_click ratio) per Section 17. Real Meta API integration deferred to v1.1+.

The first item is the binding constraint for Phase D's snapshot writer: do **not** add a third "pixel events" or "EMQ history" table. Everything observed weekly lands in `pixel_health_snapshots` JSONB columns. The second item means: when populating `emq_scores` and `capi_coverage`, use only what Meta exposes today via `/{ad_account}/insights` and `/{pixel_id}/stats`. Don't synthesize an EMQ score from heuristics in Phase D — that's Phase F's job at analyzer time.

> - **Don't ship threshold values without source comments.**

The 48h / 168h thresholds in `pixel.js` for `computePixelStatus` already follow this. Any new constants in Phase D (e.g. weekly cron cadence, snapshot retention) need the same `// Source: ... | confidence: HIGH/MEDIUM/LOW` discipline.

### From Section 23 — locked vs deferred (verbatim)

> **Deferred to v1.1+:**
> - Real Meta pixel diagnostic API integration (vs derived heuristic)
> - Denormalized per-angle / per-hook tables

Both apply to Phase D. The pixel-health snapshot writer uses **what Meta exposes today** (event counts, last_fired, partial EMQ if available). Per-angle rollups stay **read-time JOINs** — no denormalized tables.

---

## 2. Files to extend

All paths absolute from repo root. Each row lists the extension purpose. No file outside this list is modified by Phase D without confirmation.

### Meta API field lists (master Section 18 + Section 25)

| Path | Extension purpose |
|---|---|
| `src/services/meta/campaigns/fields.js` | EXTEND `INSIGHTS_FIELDS` to add `video_3_sec_watched_actions`, `video_thruplay_watched_actions`, `video_p25_watched_actions`, `video_p50_watched_actions`, `video_p75_watched_actions`, `video_p95_watched_actions`, `unique_outbound_clicks` (`outbound_clicks` already present). Existing fields stay. **Do not delete existing fields.** |
| `src/services/meta/ads/fields.js` | EXTEND `AD_INSIGHTS_FIELDS` with the same set. Ad-level pull is the per-ad source for `campaign_funnel_daily` writes. |
| `src/services/meta/insights.js` | EXTEND `VIDEO_METRICS` and `LINK_METRICS` arrays with the same set. (`getInsightsWithBreakdowns` uses `ALL_METRICS` derived from these.) |

### Meta response transform (master Section 25)

| Path | Extension purpose |
|---|---|
| `src/services/meta/campaigns/transform.js` | EXTEND `transformCampaign` `insights` shape with `video3SecWatched`, `videoThruplayWatched`, `videoP95Watched`, `uniqueOutboundClicks`. Existing fields stay. The `videoP25Watched` / `videoP50Watched` / `videoP75Watched` keys today come from `video_p25_watched_actions` etc. — keep names; just confirm they read the same values. |

### Analysis pipeline (master Section 25)

| Path | Extension purpose |
|---|---|
| `src/services/analysis/transformMetrics.js` | EXTEND `transformCoreRow` and `transformFunnelRow` to write the 8 new columns. Use existing `extractActionValue` + `ACTION_TYPES` pattern; add new ACTION_TYPES constants where needed (`VIDEO_3_SEC_WATCHED`, `VIDEO_THRUPLAY_WATCHED`, `VIDEO_P95_WATCHED`). For `outbound_clicks` and `unique_outbound_clicks`, Meta returns them as top-level numerics on the insight row (or as arrays under specific shapes — the Meta API client already handles this for `outbound_clicks` in `transformCampaign`; reuse the same parse pattern). |
| `src/services/analysis/syncMetrics.js` | KEEP unchanged. (`syncMetaMetrics` already orchestrates parallel API calls; the new fields ride along on the existing `getInsightsWithBreakdowns(level: "ad")` and `getDailyInsights(level: "campaign")` calls once the field lists in `fields.js` / `insights.js` are extended.) |
| `src/services/analysis/fetchCampaignData.js` | KEEP unchanged behaviorally. Add a JSDoc comment documenting that `select("*")` now includes the 8 v5 columns. This is the file the wire map calls `fetchCampaignHealthData.js`; flag the discrepancy at pre-flight, confirm before editing. |
| `src/services/analysis/upsertRows.js` | KEEP unchanged. `upsertCoreMetrics` and `upsertFunnelMetrics` already pass-through the row object; new columns ride along once `transformCoreRow` / `transformFunnelRow` populate them. |

### Vercel cron config

| Path | Extension purpose |
|---|---|
| `vercel.json` | ADD a 4th cron entry: `{ "path": "/api/cron/sync-pixel-health", "schedule": "0 5 * * 1" }` (Monday 05:00 UTC, before the daily 06:00 sync-metrics so any pixel-status flag is fresh for the day). |

### Tests

| Path | Extension purpose |
|---|---|
| `src/services/analysis/__tests__/transforms.test.js` | EXTEND with v5 cases: assert the 8 new columns are populated by `transformCoreRow` / `transformFunnelRow` for both video and static creatives (static → 0 for video metrics). Assert `unique_outbound_clicks` parses correctly when Meta returns array shape. |

---

## 3. Files to create

All paths absolute from repo root.

### Pixel-health snapshot service

| Path | Purpose | Approx LOC budget (per CLAUDE.md 50-80 limit) |
|---|---|---|
| `src/services/meta/pixelHealth/fetchSnapshot.js` | Pure async function. Inputs: `(accessToken, pixelId, adAccountId)`. Outputs: `{ pixel_id, last_fired_per_event: {...}, emq_scores: {...}, capi_coverage: {...}, fetched_at }`. Uses Meta's `/{pixel_id}/stats` (already wrapped via existing `pixel.js` helpers) for `last_fired_time` and the `getPixelEventStats` helper from `pixelStats.js` for per-event counts. **EMQ + CAPI fields populated as best-effort:** Meta exposes some EMQ/CAPI dimensions via `/{pixel_id}?fields=stats,deduplicated_events_count,...`. If a field is unavailable for v1 (per Section 23 deferral), set the corresponding key to `null` in the JSONB and add a `// Source: ... | confidence: ...` source comment. **No interpretation in this function** — it returns Meta's raw shape, normalized. | ~80 |
| `src/services/meta/pixelHealth/index.js` | Barrel export. | ~5 |
| `src/services/analysis/syncPixelHealth.js` | For one user: list active pixels via existing `getPixelsForAdAccount` (already in `pixel.js`), call `fetchSnapshot` per pixel, upsert one row per `(user_id, pixel_id, snapshot_date)` into `pixel_health_snapshots` (the table's `UNIQUE(user_id, pixel_id, snapshot_date)` constraint matches Phase A migration). `snapshot_date` is **today's UTC date** (cron runs Monday). On API failure for a single pixel, log + continue — one bad pixel must not skip the user. | ~70 |
| `src/app/api/cron/sync-pixel-health/route.js` | Vercel cron entry. Mirrors `src/app/api/cron/sync-metrics/route.js` skeleton: bearer-token check via `CRON_SECRET`, list active Meta integrations, refresh tokens via `refreshMetaTokenIfNeeded`, loop users calling `syncPixelHealth(adminClient, integration)`, capture errors, return JSON. Each user is independent — errors skip user, continue. | ~60 |

### Read-time computation helpers (for Phase F to import)

These are **pure functions** with no DB writes. They ship in Phase D so Phase F can import them; they sit unused in Phase D.

| Path | Purpose | Approx LOC budget |
|---|---|---|
| `src/services/analysis/computeSpendShare.js` | Pure function. Inputs: `({ campaignFunnelRows, windowDays })`. `campaignFunnelRows` is the array returned by `fetchCampaignData().funnelData`, filtered to last N days. Returns `Map<ad_id, spend_share_pct>` where `spend_share_pct` is `(ad_spend_3d / campaign_spend_3d) * 100`. Used by Phase F for `kill_signal` Meta-starvation check (master Section 10: "ad's spend share < 5% of campaign over 3 days"). Default `windowDays: 3` per master. **3-day window is HIGH confidence (existing scalingDecisionPlaybook playbook)** — comment per anti-pattern. | ~50 |
| `src/services/analysis/__tests__/computeSpendShare.test.js` | Unit tests: 3-day window math; ad with 0 spend → 0%; campaign with 0 spend → all ads at 0%; multi-day rollup matches manual sum. | — |
| `src/services/analysis/computePerAngleRollup.js` | Pure function. Inputs: `({ funnelRows, creativeExperiments })`. JOINs ad-level `campaign_funnel_daily` rows by `ad_id` against `creative_experiments` rows (which carry `angle_id` + `hook_id`). Returns `{ byAngle: Map<angle_id, aggregated_metrics>, byHook: Map<hook_id, aggregated_metrics> }`. Aggregated metrics include impressions, hook (3sec) views, outbound clicks, lpv, atc, ic, purchases — all summed across the days/ads. Used by Phase F for per-angle attribution in cluster findings. **No DB query inside the function** — caller passes both arrays. | ~70 |
| `src/services/analysis/__tests__/computePerAngleRollup.test.js` | Unit tests: angle/hook bucketing; ad with no matching creative_experiment → bucketed under `unassigned`; mixed-creative ad rolls up correctly. | — |

### Tests

| Path | Purpose |
|---|---|
| `src/services/meta/pixelHealth/__tests__/fetchSnapshot.test.js` | Unit tests with mocked Meta client. Assert correct field-mapping; missing event → `null`; failure mode returns null on top-level (not throw). |
| `src/services/analysis/__tests__/syncPixelHealth.test.js` | Unit tests: per-user loop continues on per-pixel failure; correct `snapshot_date` set; upsert idempotent (re-run same day overwrites). |

---

## 4. Files to deprecate

**No file deletions in Phase D.** Phase D adds; v4 read paths and v4 sync paths stay unchanged.

**No `@deprecated` markers added in Phase D.** Master Section 19 calls out `branding.learning_signals` and `branding.calibrated_metrics` deprecations, but those are Phase E concerns (the L2 read path), not Phase D.

`pixelStats.js` is **not deprecated** — Phase D's `fetchSnapshot.js` builds on top of it. The two have different roles: `pixelStats.js` answers "what events fired in the last 30/90 days" (used by chat tools today); `fetchSnapshot.js` answers "what's the v5 weekly snapshot for this pixel" (writes to the new table). Both stay.

---

## 5. Schema migrations needed

**None.** Phase A landed every column and table Phase D needs:

- `campaign_metrics_daily`: 8 new columns (`video_3_sec_watched`, `video_thruplay_watched`, `video_p25_watched`, `video_p50_watched`, `video_p75_watched`, `video_p95_watched`, `outbound_clicks`, `unique_outbound_clicks`) — INTEGER DEFAULT 0.
- `campaign_funnel_daily`: same 8 new columns — INTEGER DEFAULT 0.
- `pixel_health_snapshots`: full table with `(user_id, pixel_id, snapshot_date, emq_scores JSONB, capi_coverage JSONB, last_fired_per_event JSONB, computed_at)`.

If during build the session feels a new column is needed, **stop and confirm**. Per master Section 26: "If a build session feels the need for a third new table, stop and confirm with user." Same rule for columns inside Phase D.

---

## 6. Test surface

### New unit tests (under `src/services/meta/pixelHealth/__tests__/` and `src/services/analysis/__tests__/`)

- **`fetchSnapshot.test.js`** — mocked Meta client returning representative `/{pixel_id}/stats` and `/{ad_account}/insights` responses. Assertions:
  - All 4 event types from `PIXEL_EVENT_MAP` map to correct keys in `last_fired_per_event`.
  - Missing event in Meta response → `null` value, not `undefined`.
  - Top-level Meta API failure → returns `null`, does not throw.
  - Source-comment line in code present (audit-grep test).
- **`syncPixelHealth.test.js`** — mocked Meta client + Supabase admin client.
  - Per-pixel failure does not abort per-user loop.
  - Per-user failure does not abort the cron loop (caller handles, but tested at unit level for per-user shape).
  - `snapshot_date` is computed as today's UTC date.
  - Upsert idempotent: re-running on the same day overwrites the row, preserves `id`.
- **`computeSpendShare.test.js`** —
  - Ad with 50% of spend on 3-day rolling sum → 50%.
  - Ad with 0 spend → 0%.
  - Campaign with 0 total spend → all ads return 0%, no divide-by-zero.
  - Default `windowDays` is 3.
  - Custom `windowDays: 7` rolls up correctly.
- **`computePerAngleRollup.test.js`** —
  - Two ads with same `angle_id` aggregate to single bucket.
  - Ad with no matching `creative_experiment` row → bucketed under `unassigned`.
  - Hook bucketing independent from angle bucketing (one ad → one angle, one hook).
  - All 6 stage metrics sum correctly (impressions, hook, outbound, lpv, atc, ic, purchases).

### Extended existing tests

- **`src/services/analysis/__tests__/transforms.test.js`** —
  - `transformCoreRow` test for an insight with `video_3_sec_watched_actions`, `video_thruplay_watched_actions`, `video_p95_watched_actions` → asserts new columns populated.
  - `transformFunnelRow` test for an ad-level insight with the same fields → asserts per-ad columns populated.
  - Static-creative insight (no video fields in Meta response) → all 6 video columns return `0`, not `null`.
  - `outbound_clicks` and `unique_outbound_clicks` parse from Meta's array shape correctly (existing pattern in `transformCampaign` is the reference).

### Integration smoke

- No new integration tests in Phase D. The existing `processUser.test.js`-equivalent (if any) catches downstream regressions; the daily cron shape is verified end-to-end by founder running the local cron route after build.

### Pre-existing failing tests (DO NOT touch)

Per Phase A + B Change Log: `resolveBenchmarks.test.js` has 3 pre-existing failures (`industry_external` vs `industry_objective` source label) that are **not** Phase D regressions. Build session must verify these remain at the same count and not introduce new failures elsewhere — but must not "fix" them in Phase D (Phase E owns that file's behavior).

### Run discipline

`npm test` after every commit. Single-file run with `npx vitest run src/services/meta/pixelHealth/__tests__/<file>` while iterating. `npm run lint` clean.

---

## 7. Explicit non-goals

The following are **out of scope for Phase D**. Build session must not do these even if tempting.

1. **The D1 derived pixel-health heuristic (LPV/outbound_click ratio).** Phase F. Section 17 binds it to analyzer-tick logic. Phase D's snapshot table is a different concern.
2. **EMQ score synthesis from heuristics.** Section 23 defers "real Meta pixel diagnostic API integration" to v1.1+. If Meta doesn't expose an EMQ field via the available endpoints, Phase D writes `null` for that key — does **not** fabricate a derived score.
3. **Reading `pixel_health_snapshots` anywhere.** Phase D writes it; Phase F reads it. No UI, no chat tool, no analyzer code reads the new table in Phase D.
4. **Wiring `computeSpendShare` or `computePerAngleRollup` into `evaluateCheckpoints.js` or any existing service.** Phase F. The helpers ship orphaned in Phase D — verified only by their own unit tests. (This mirrors how `severity.js` shipped unwired in Phase C per its Change Log entry.)
5. **Push-side Meta changes.** `write.js`, `push.js`, `asyncCopy.js` all KEEP. The pre-push angle backfill landed in Phase B.
6. **Backfilling historical metrics with the new columns.** v5 columns default to `0` for old rows (per Phase A migration `INTEGER DEFAULT 0`). Phase D populates new rows going forward; no historical re-ingest.
7. **Aggregator updates.** `src/app/api/cron/aggregate-benchmarks/route.js` does not need new fields in Phase D — `platform_benchmarks` schema additions for funnel-stage rate columns are populated by the **next** monthly aggregator run after Phase D ships, but the aggregator extension itself (knowing to compute median LPV rate, etc.) is Phase E. Phase D stops at the `campaign_metrics_daily` write.
8. **Writing to `folklore_validation_log`.** Phase F (analyzer-driven, weekly cron).
9. **Plan-data shape changes.** Phase B owned that. Phase D never touches `campaign_plans`.
10. **UI rendering of new fields.** Phase F uses them via the analyzer. No PlanBriefView, FunnelChart, or any UI component changes in Phase D.
11. **LLM tool changes.** Phase D ships zero LLM call sites. The 8 sites locked in Section 16 are unaffected.
12. **Per-angle / per-hook denormalized tables.** Master Section 18 + Section 23: deferred to v1.1+ if read latency hurts. Phase D ships the read-time JOIN helper only.
13. **Spend share columns on `campaign_funnel_daily`.** Master Section 18 explicit: "Not stored." Phase D ships the helper, not a column.
14. **Real-time pixel diagnostics.** Section 21: "Weekly cron populates the table (locked vs real-time)." Cron-only.
15. **Cron metrics for the new pixel-health cron.** The `cron_metrics` table currently records only `sync-metrics` runs. Phase D's pixel-health cron doesn't write to `cron_metrics` in v1 — keeping `cron_metrics` daily-cadence-shaped. (If a future phase needs weekly observability, that's its decision.)
16. **Refreshing the Meta token from the new cron.** The new cron uses the same `refreshMetaTokenIfNeeded` helper as `sync-metrics`. It does **not** add a new refresh path.
17. **Pushing to remote.** Local commits only per build hygiene.
18. **New context providers, new SWR hooks, new playbook files.** (Master Section 26 anti-patterns.)

---

## 8. Deliverable checklist

Founder verifies against this. Build session is done when **every** box is checkable.

### Meta API field-list extensions (per master Section 18)

- [ ] `INSIGHTS_FIELDS` in `src/services/meta/campaigns/fields.js` includes `video_3_sec_watched_actions`, `video_thruplay_watched_actions`, `video_p25_watched_actions`, `video_p50_watched_actions`, `video_p75_watched_actions`, `video_p95_watched_actions`, `unique_outbound_clicks`. (`outbound_clicks` already present.)
- [ ] `AD_INSIGHTS_FIELDS` in `src/services/meta/ads/fields.js` includes the same set.
- [ ] `VIDEO_METRICS` and `LINK_METRICS` arrays in `src/services/meta/insights.js` updated.
- [ ] No existing field deleted from any of the three lists.

### Transform layer (per master Section 25)

- [ ] `transformCampaign` in `src/services/meta/campaigns/transform.js` exposes `video3SecWatched`, `videoThruplayWatched`, `videoP95Watched`, `uniqueOutboundClicks` on the `insights` object.
- [ ] `transformCoreRow` in `src/services/analysis/transformMetrics.js` writes all 8 new columns onto returned row.
- [ ] `transformFunnelRow` in `src/services/analysis/transformMetrics.js` writes all 8 new columns onto returned row.
- [ ] Static-creative insights (no video data from Meta) → 8 video columns receive `0`, not `null` (per Phase A migration default).
- [ ] `unique_outbound_clicks` parses correctly from Meta's array shape (`insights.unique_outbound_clicks?.[0]?.value`).

### Daily cron persistence

- [ ] After running `processUserPipeline` end-to-end against a representative test user, every row inserted into `campaign_metrics_daily` and `campaign_funnel_daily` populates the 8 v5 columns (verifiable via SQL).
- [ ] No regression on existing column writes (existing test suite green).

### Pixel-health snapshot writer (per master Section 18 + Section 19)

- [ ] `src/services/meta/pixelHealth/fetchSnapshot.js` exists, ≤80 LOC, returns `{ pixel_id, last_fired_per_event, emq_scores, capi_coverage, fetched_at }`.
- [ ] `src/services/analysis/syncPixelHealth.js` exists, ≤80 LOC, lists active pixels per user and upserts one row per pixel into `pixel_health_snapshots`.
- [ ] `src/app/api/cron/sync-pixel-health/route.js` exists, ≤80 LOC, mirrors the `sync-metrics` route shape (bearer-token check, integration loop, error capture).
- [ ] Per-pixel failure does not abort the user's loop.
- [ ] Per-user failure does not abort the cron loop.
- [ ] EMQ / CAPI fields are populated only with what Meta exposes today; unavailable dimensions are written as `null` (not fabricated). Source comments per master anti-pattern.
- [ ] `vercel.json` has a 4th cron entry `/api/cron/sync-pixel-health` scheduled `0 5 * * 1`.
- [ ] Re-running the cron twice on the same day overwrites the row (idempotent via Phase A's `UNIQUE(user_id, pixel_id, snapshot_date)`).

### Read-time helpers (orphaned, ready for Phase F)

- [ ] `src/services/analysis/computeSpendShare.js` exists, pure function, no DB queries.
- [ ] Default `windowDays: 3` per master Section 18.
- [ ] `src/services/analysis/computePerAngleRollup.js` exists, pure function, no DB queries.
- [ ] Both helpers have green unit tests.
- [ ] Neither helper is imported anywhere in v1 production code (verifiable by grep — they sit unused per the orphaning constraint).

### v4 backward compat

- [ ] Existing `processUserPipeline` flow runs unchanged behaviorally — same DB rows shape, just with new columns populated.
- [ ] No existing test fails. (Pre-existing 3 `resolveBenchmarks.test.js` failures stay at count 3.)
- [ ] Existing chat tools, UI components, and analyzer logic continue to read v4 columns unchanged.

### Code & process

- [ ] Every new file ≤ 80 LOC (per `CLAUDE.md`).
- [ ] No new context providers, hooks, playbook files, tables, or columns.
- [ ] Every new threshold or constant has a `// Source: ... | confidence: HIGH/MEDIUM/LOW` comment per master Section 26.
- [ ] `npm run lint` passes (warnings allowed at Phase A baseline; no new errors).
- [ ] `npm test` passes — new tests green; existing v4 tests still green; pre-existing `resolveBenchmarks.test.js` failures unchanged in count.
- [ ] Commits are small (5-10 commits, each scoped to one extension or one new module).
- [ ] Master doc Change Log appended with a Phase D landing entry.
- [ ] Nothing pushed to remote.

---

## 9. Risk callouts (from master Section 24)

Phase D is low-to-medium risk. The bulk of the work is field-list extensions + persistence — mechanical. The novel risks live in the Meta API field availability and the EMQ/CAPI question.

### Risk #8 — Meta API field availability variance

> *"Some fields (video_thruplay) may have different shapes across Meta's API versions. Sync code needs defensive handling."*

**Phase D relevance: HIGH — this is the central risk of the phase.** Mitigation:
- `transformCoreRow` and `transformFunnelRow` use `extractActionValue` (from `insights.js`), which already coalesces missing actions to `0`. Reuse the same pattern for `video_3_sec_watched_actions`, `video_thruplay_watched_actions`, `video_p95_watched_actions` — do not introduce a new parser.
- Outbound-click fields: Meta returns `outbound_clicks` and `unique_outbound_clicks` either as numerics or as `[{ value: "N" }]` arrays depending on API version. Existing `transformCampaign` handles the array shape (`insights.outbound_clicks?.[0]?.value`). Phase D code mirrors this shape exactly — does not assume one or the other.
- Test suite must include both shapes per field (numeric + array).

### Risk #5 — EMQ-aware band computation

> *"When EMQ for Purchase event drops below threshold, downstream stages become `unmeasured`."*

**Phase D relevance: MEDIUM — Phase D writes the data Phase F will read.** Mitigation:
- The snapshot table's `emq_scores` JSONB key is the **input** to Phase F's `unmeasured` logic. Phase D's job is to populate it with what Meta actually exposes, **not** to interpret thresholds.
- If Meta's `/{pixel_id}/stats` doesn't expose a numeric EMQ score per event in the available API version, write the per-event count + last-fired (which Meta does expose) and set `emq_scores: { Purchase: null, AddToCart: null, ... }`. Document the deferral in a JSDoc on `fetchSnapshot.js` referencing master Section 23's "Real Meta pixel diagnostic API integration deferred to v1.1+" line — Phase F's `unmeasured` logic must handle `null` gracefully.

### Risk #6 — Static creative funnel handling

> *"Taxonomy is dynamic-length (5 vs 6 stages). UI rendering, analyzer aggregation, plan storage all need to handle the variable shape."*

**Phase D relevance: LOW — but Phase D is the first write site for the data that powers stage handling.** Mitigation:
- Static creatives have no video metrics from Meta. Phase A's migration set `INTEGER DEFAULT 0` so the schema is unambiguous. Phase D's transform must write `0` (not `null`) for missing video fields to preserve the contract — `0 video_3_sec_watched` means "static creative or hook-stage absent," and Phase F's analyzer dispatches the 5-stage taxonomy when `video_3_sec_watched === 0` across all rolled-up days.
- Tests must cover both video and static creative inputs explicitly.

### Cross-phase risk — orphaned helpers in Phase D

`computeSpendShare.js` and `computePerAngleRollup.js` ship unused. Risk: if Phase F never imports them, they rot. Mitigation:
- Phase D's Change Log entry must explicitly list them as "ready for Phase F to import." This is the same pattern as `severity.js` from Phase C.
- Spec contract: Phase F's spec (drafted later) must reference these helpers by path and import them, or open a deviation. If Phase F discovers the helper is wrong, fix it in Phase F — don't go back to Phase D.

### Cross-phase risk — wire-map filename discrepancy

Master Section 25 says `fetchCampaignHealthData.js`; the actual file is `fetchCampaignData.js`. **Build session must flag this at pre-flight** (per Phase B precedent) and confirm with founder before editing. This isn't a bug in master — it's a wire-map intent that survives across renames; the functional file is the one to touch (and Phase D's edit is a JSDoc-only documentary change since `select("*")` already picks up new columns).

### Cross-phase risk — cron schedule clash

Phase D adds a Monday 05:00 UTC cron. The existing `sync-metrics` runs daily at 06:00 UTC. There's no shared resource conflict (different tables, different API endpoints), but if both fire on Monday morning, Vercel may queue them. Mitigation:
- Schedule pixel-health at 05:00 (1 hour before sync-metrics) so any Monday-morning Meta-token issue surfaces in the smaller cron first.
- Both crons use the same `CRON_SECRET` env var — no new secret.

### Cross-phase risk — `processUser.js` read shape vs new columns

`fetchCampaignData.js` uses `select("*")`. After Phase D, the returned `coreMetrics` and `funnelData` arrays carry 8 extra fields. Existing readers in `processUser.js` (scoring, diagnosis, lifecycle) destructure specific keys, so the additions are silently ignored — **no regression risk**, but build session must `grep` for any consumer that does `Object.keys(row)` iteration before declaring the change safe. None known to founder, but verify.

---

## 10. Build hygiene reminders (from master Section 22 + 26)

The build session must:

- Open with the pre-flight verification step. List the files-to-touch (Section 2 + 3 above) to founder before writing code.
- Read master Section 25 (wire map) before grepping for files. Flag the `fetchCampaignHealthData.js` → `fetchCampaignData.js` filename discrepancy and confirm before editing.
- Make 5-10 small commits, each scoped to one extension or one new module:
  1. Field-list extensions (`fields.js` × 2 + `insights.js`)
  2. `transform.js` extensions
  3. `transformMetrics.js` extensions + tests
  4. `pixelHealth/fetchSnapshot.js` + tests
  5. `syncPixelHealth.js` + tests
  6. `sync-pixel-health` route + `vercel.json` cron entry
  7. `computeSpendShare.js` + tests
  8. `computePerAngleRollup.js` + tests
  9. (Optional) `fetchCampaignData.js` JSDoc-only documentary edit
  10. Master doc Change Log entry
- Every new constant gets a `// Source: ... | confidence: HIGH/MEDIUM/LOW` comment.
- Every new module ≤ 80 LOC per `CLAUDE.md`.
- Hand v4 unchanged. Hand `write.js` / `push.js` / `asyncCopy.js` unchanged.
- Stop and confirm if a third new table feels needed.
- Stop and confirm if a column feels needed.
- Stop and confirm if any LLM call site feels needed (Phase D ships zero).
- Stop and confirm if `evaluateCheckpoints.js` or any analyzer file feels relevant — Phase F territory.
- After the build, append a Change Log entry to `BLOT-V5-ARCHITECTURE.md` describing the Phase D landing date, deviations (none expected), and the orphaned helpers ready for Phase F.
- Not push to remote.

---

## End of Phase D spec.
