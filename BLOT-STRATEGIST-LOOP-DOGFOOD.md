# Strategist Loop — Dogfood Pass

How to validate the whole loop (P2 P3 P4 P5 P7 P8) end to end. Companion to
[BLOT-STRATEGIST-LOOP.md](BLOT-STRATEGIST-LOOP.md).

## The harness (run after every step)

```bash
DOGFOOD_DB=1 npx vitest run src/services/analysis/monitor/__tests__/dogfoodLoop.test.js
```

Read-only. Runs the REAL shipped functions against the live dogfood account
(garwing@blot.dev). Reports: account state, P7 living_state, P7 seed-derivation
dry-run, P8 monitor dry-run (no notifications sent), P3 offers. Gated by
`DOGFOOD_DB=1` — a no-op in the normal suite.

## Prerequisites (found during the first run — handle these first)

1. **Meta connection is stale.** The account's freshest synced metrics are ~245
   days old (2025-11-06), so `sync-metrics` isn't pulling fresh data — likely an
   expired Meta token. The build-time pieces below validate WITHOUT it, but
   **P7 write-back and the live P8 test need a working connection + a live
   campaign with fresh metrics.** Reconnect Meta on the dogfood account, or use an
   account that has one.
2. **Existing plans predate P7/P8** (0 of 21 carry `living_state`, 0 carry an
   `offer`). The new features only appear on plans built AFTER today — so every
   check below starts by building a FRESH plan.
3. **P8 reliability env (optional):** set `MONITOR_HEARTBEAT_URL` +
   `OPS_WEBHOOK_URL` to exercise the dead-man's-switch. The monitor runs without
   them; it just won't page anyone.

---

## Build-time validation (no live Meta needed — just build plans in chat)

### P4 — duration is a reasoned decision
- **Do:** build a campaign in chat.
- **Expect:** when Blot proposes the plan it STATES the flight length with a
  reason ("14 days — a week to clear learning, another to read the ads"), sized
  to the test.
- **Red flag:** a reflexive "14 days" with no rationale.

### P2 — objective-aware angles + creative
- **Do:** explicitly build a **traffic** (or awareness) campaign ("run a traffic
  campaign to my site"), reach the creatives step.
- **Expect:** angles + CTAs are click/reach-oriented (LEARN_MORE / SEE_MORE), NOT
  SHOP_NOW / purchase angles. The image brief argues the click, not the sale.
- **Regression:** also build a **sales** campaign — it should still get
  purchase-driving angles + SHOP_NOW.

### P3 — the offer (the deal)
- **Do:** tell Blot you want a promo ("run 20% off the first order").
- **Expect:** Blot PROPOSES it with the tradeoff (the margin hit), waits for your
  confirm, then builds — it never fabricates a promo you didn't authorize.
- **Verify (harness → P3 OFFER):** the plan shows `type` + `description` and
  `margin XX% → YY%` — break-even recomputed from the after-offer margin. The
  brief shows an **Offer** row.
- **Red flag:** an offer that Blot invented without confirming, or a break-even
  that didn't move.

### P5 — image-intent (perceive → confirm → bind)
- **Do:** build a campaign and share images via `#` — a finished ad, a product
  photo, and a reference ad.
- **Expect:** Blot reads its interpretation back ("first runs as-is, second I
  build scenes around, third I recreate the style — right?") and confirms before
  building. Every shared image lands in an ad; if there are more images than ad
  slots, Blot SAYS so — never a silent drop.

### P7 seed — the plan launches with watch-fors
- **Do:** just build any plan (from the steps above).
- **Verify (harness → P7 LIVING STATE):** the new plan appears with
  `thesis=too_early`, `phase=learning`, and grounded `watching_for` matching the
  objective — conversion → learning-exit / break-even / no-conversions / dormant;
  traffic → cost-per-result / fatigue / dormant. Marked "seed only, not yet
  analyzed."
- **Verify (harness → P7 SEED DERIVATION):** the plan shows a real break-even
  (`be=$NN`, not `be=—`) and "N monitorable ✓".

---

## Live validation (needs a working Meta connection + fresh metrics)

### P7 write-back — the analyzer evolves the thread
- **Prereq:** a live campaign with fresh data + a working analyzer.
- **Do:** open the campaign → hit **Analyze** (or let the daily cron run).
- **Verify (harness → P7 LIVING STATE):** that plan now shows `analyses ≥ 1`,
  "evolved by an analysis", a `thesis_status` updated from the read, and
  `decided` / `watching_for` reflecting real judgment. Its `audit_log` has a
  `living_state_updated` / `version_bump` entry.
- **Cross-check:** the report/chat references the prior thread ("last time you
  were watching for X — did it happen?").

### P8 monitor — the tripwire fires
- **Prereq:** a live campaign with FRESH synced metrics + a plan with monitorable
  watch-fors.
- **Dry-run (harness → P8 MONITOR):** with fresh data, `dataAge` is ~0-1 (not
  stale-skipped). Confirm the snapshot numbers (spend / cpr / frequency / days)
  match reality, and any trip reads honestly.
- **Live:** invoke the cron —
  `curl -H "Authorization: Bearer $CRON_SECRET" https://<deploy>/api/cron/monitor-campaign-plans`
  (or wait for 07:30 UTC). Expect `{processed, tripped, notified}`; a tripped
  condition creates a **pointer** notification (no action button) that opens the
  campaign. Re-run the same day → deduped (`notified: 0`).
- **Reliability:** with `MONITOR_HEARTBEAT_URL` set, confirm the heartbeat pings
  on success. (Optional: force a failure to see the `/fail` ping + ops alert.)

---

## Already validated automatically (first harness run)

- **P8 read path against real synced metrics** — `buildMonitorSnapshot` ran on
  the account's one linked campaign; the stale-data guard correctly flagged the
  245-day-old data as skip ("no false alarms on dead data").
- **Objective normalization across eras** — the run surfaced that a legacy
  "Lead Generation" objective wasn't being bucketed as conversion; fixed via
  `normalizeToBlotObjective` (Blot short / Meta ODAX / legacy enum / display
  label → the Blot 5) and regression-tested.
- **P7 seed derivation on real plan shapes** — break-even resolves on v5 plans;
  legacy plans without a stored break-even degrade to 3 watch-fors (not a crash).
