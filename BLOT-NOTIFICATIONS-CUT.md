# BLOT-NOTIFICATIONS-CUT

Collapse notifications to **severe warnings only**, and delete the redundant
daily-analysis / phase-transition machinery it was feeding. Strategy moves fully
on-demand (the user hits Analyze). This doc is the record of the decision + the
build.

## Why

Two notification engines were racing every morning:

- **6am `sync-metrics` → `processUserPipeline`** ran the full LLM `analyzeCampaign`
  on every campaign and emitted `diagnosis`/`action` notifications.
- **7:30am `monitor-campaign-plans`** ran a cheap deterministic tripwire and
  emitted shallow `plan_watch` drift pointers 90 minutes later.

The on-demand analyzer was **already built to stand alone** — it pulls live from
Meta, backfills `campaign_metrics_daily` (`persistCampaignLedger`), and
crystallizes `product_learnings` (`maybeCrystallizeLearnings`). Its own comment
says "no cron needed." So the daily LLM pass was redundant, and its drift
notifications were strategically shallow because they bypassed the brain that had
just run.

`current_phase` (the mechanical lifecycle field) turned out vestigial: no UI shows
it, no LLM prompt reads it, nothing branches on it. The "where are we" the user +
analyst see is `living_state.phase` (a separate, analyst-written field). Its one
load-bearing job — capture learnings on pause — is already done on-demand by
`maybeCrystallizeLearnings`.

## Target architecture

1. **Real-time emergencies → Meta webhooks (no cron).** Ad rejected, account
   restricted, spend cap. Untouched.
2. **Lean daily heartbeat → `sync-metrics` cron.** Refresh token, sync metrics
   into the ledger, sync campaign status. No LLM, no per-campaign loop.
3. **Severe measured conditions → `monitor-campaign-plans` cron.** Only `dormant`
   and `no_conversions` fire a notification. All other watch conditions still
   evaluate for `living_state` prose; they just don't ring the bell.
4. **Strategy → on-demand only.** Report tab / chat run `analyzeCampaign`, which
   backfills the ledger + crystallizes learnings.

### Severe-warning allowlist (the only notifications left)

- Meta connection expired
- Ad rejected by Meta *(webhook)*
- Meta account restricted *(webhook)*
- Meta spend cap reached *(webhook)*
- Campaign stopped delivering (`dormant`)
- Spending with no conversions (`no_conversions`)
- Campaign paused on Meta *(status sync — pause only, not resume)*

## Build

1. **`src/services/analysis/processUser.js`** — strip to token refresh + metrics
   sync + Shopify + status sync. Delete the entire per-campaign loop
   (`analyzeCampaign`, `createNotifications`, `detectPhaseTransition`, version
   bump / audit entry, learning-status sync, early-pause `writeProductLearnings`,
   Overview pre-warm). Status notifications: keep `paused`, drop `resumed`.
2. **`src/services/analysis/monitor/notifyWatchTrips.js`** — `NOTIFIABLE_TRIGGERS =
   { dormant, no_conversions }`; filter trips before insert. `watchConditions.js`
   untouched (prose intact).
3. **Delete** `src/services/analysis/createNotifications.js` and
   `src/lib/ads/business/detectPhaseTransition.js` (only caller was `processUser`).
   Keep `writeProductLearnings.js`, `crystallizeLearnings.js`, `synthesize.js` —
   all have on-demand callers.
4. **Notifications → chat context.** Thread the notification's `metadata`
   (`trigger_key`, observed value, `campaign_name`) into
   `metadata.notification_context` so chat can explain the specific condition:
   `useNotifications.chatFromNotification` → `POST /api/conversations` →
   `[NOTIFICATION CONTEXT]` directive in `chat/stream`.
5. **Overview** — becomes "as of last analyze" (on-demand `refresh-analysis` keeps
   it warm). Verify cold-cache renders cleanly.
6. **`vercel.json`** — keep `sync-metrics` + `monitor-campaign-plans` +
   `aggregate-benchmarks`. Flag `sync-ad-review` (good-news approvals) for a
   separate call.

## Not building (explicitly dropped earlier)

Auto-reanalyze-on-click, the typed entry router, anomaly/break-even clustering —
all mooted by "severe-only + users analyze themselves."
