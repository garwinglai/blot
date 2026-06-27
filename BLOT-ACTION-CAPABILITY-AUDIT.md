# BLOT — Action Capability Audit

Audit of what Blot's analyzer can **recommend** vs what it can actually **execute**, and the punch list to align them. Written 2026-06-26 (branch `gar/adaptive-strategist`).

## The core problem: three disconnected sources of truth

"What Blot can do" is defined in three places that don't agree:

1. **`guard.js` `VALID_ACTIONS`** — the emit gate (what the analyzer may surface as a card). Hardcoded set of 6.
2. **`registry.js` `ACTION_REGISTRY`** — the intended contract (16 levers + `executable`/`chat`/`v1` flags).
3. **The actual chat tools** (`buildAnalystTools`) — the 7 action tools Blot can really call.

They disagree:
- `promote_winner` is `executable: true` in the registry, but its executor `duplicateAd` was **never wired** (no tool). The contract lies.
- `guard.VALID_ACTIONS` emits `refresh_creative` + `promote_winner`, but neither has a clean executor.
- registry `v1` set = 4 levers; `guard.VALID_ACTIONS` = 6. Two "current scope" definitions that differ.

**Fix:** make the registry the single load-bearing source. The guard derives its emit gate from it; the directive executes off it; `executable` reflects a real wired tool. Then a card is only "Approve"-able when a tool exists; everything else is honestly **advisory** (guide-only).

## Gap map — the 6 recommendations the analyzer emits today

| Recommendation | Chat tool | Execute verb | Meta primitive | Status |
|---|---|---|---|---|
| `scale_budget` | scale_budget | scale | updateCampaign/updateAdSet | ✅ fully wired |
| `reduce_budget` | scale_budget (lower) | scale | updateCampaign/updateAdSet | ✅ fully wired |
| `kill_ad` | pause_entity | pause | setEntityStatus/updateAd | ✅ fully wired |
| `kill_adset` | pause_entity | pause | setEntityStatus | ✅ fully wired |
| `refresh_creative` | image tools (gen only) | — | createAd + createCreative **exist, unwired** | ⚠️ generate works; no "add to live ad set" |
| `promote_winner` | (mis-mapped) | — | — | ❌ no real executor; should be scale_budget or advisory |

**4 of 6 are real. 2 are not.**

## The wider registry vocabulary (declared, not emitted, mostly unexecutable)

These are levers a high-level analyst *would* recommend. Most have a Meta primitive already in the service — so wiring, not new API work.

| Lever | `executable` | Meta primitive available? | Verdict |
|---|---|---|---|
| `reallocate_budget` | false | bulkUpdateAdSets ✅ | buildable (ABO only) |
| `add_creative_to_existing_adset` | false | createAd + createCreative ✅ | buildable — **also fixes refresh_creative** |
| `test_new_audience` | false | createAdSet ✅ | buildable (resets learning — by design) |
| `optimization_event_change` | false | updateAdSet ✅ (resets learning) | buildable, complex |
| `bid_strategy_change` | false | updateAdSet/updateCampaign ✅ | buildable, complex |
| `pixel_reconnect` | false | — (external) | **advisory** (info-check) |
| `lp_change` | false | — (external) | **advisory** (info-check) |
| `offer_change` | false | — (external) | **advisory** (info-check) |

## Meta primitives we HAVE but don't use

The service layer is far richer than the wired tools. Most "build an executor" work is **wiring an existing function** into a tool + execute case + guard rule, not writing Meta API calls:

- Campaigns: `copyCampaign`(wired), `updateCampaign`(wired), `archiveCampaign`, `setEntityStatus`, `activateCampaignTree`, `bulkUpdateCampaigns`
- Ad sets: `createAdSet`, `updateAdSet`, **`copyAdSet`(dormant)**, `archiveAdSet`, `bulkUpdateAdSets`, `bulkUpdateAdSetsByCampaign`
- Ads: `createAd`, `updateAd`, **`copyAd`(dormant)**, `archiveAd`, `bulkUpdateAds*`, `createCreative`

## Punch list

### A. Truth-up the contract — ✅ DONE (2026-06-26)
The registry is now the **single source**. Added flags (`recommendable`, `liveOnly`, `increasesSpend`, `requiresEntity`, `advisory`) + derived Set exports (`RECOMMENDABLE_ACTION_KEYS`, `LIVE_ONLY_ACTION_KEYS`, `SPEND_UP_ACTION_KEYS`, `ENTITY_REQUIRED_ACTION_KEYS`). `reason.js` builds its enum from `RECOMMENDABLE_ACTION_KEYS`; `guard.js` aliases all four of its sets from the registry — **zero behavior change, locked by `registry.test.js`**. `promote_winner` is now `advisory` (no fake `duplicateAd`/`chat`); `lp_change`/`offer_change`/`pixel_reconnect` marked advisory. The focused-rec directive's advisory branch reworded to be honest (insight, not a fake Approve; route to a real lever like scale when the owner wants to act).

### B. Build executors (wire existing primitives — prioritize by recommendation frequency)
1. **`add_creative_to_existing_adset`** (createAd + createCreative) — highest value; also makes `refresh_creative` truly executable (generate → add as new ad to the live ad set).
2. **ad / ad-set duplicate** (wire `copyAd` / `copyAdSet`) — enables true winner isolation if ever wanted; A/B cloning.
3. **`reallocate_budget`** (bulkUpdateAdSets, ABO only) — concentrate spend deterministically.
4. **`optimization_event_change` / `bid_strategy_change`** — buildable but reset learning; lower priority, higher care.

### C. Leave advisory (no executor — honest guide-only)
`lp_change`, `offer_change`, `pixel_reconnect` — external to Meta; Blot advises + the owner acts.

## Principle
Align the **recommendation vocabulary** with the **execution capability** through the registry. Blot should never surface an executable-looking card it can't fulfill, and every executable lever should be a real, general tool (works on any entity), not a bespoke path.
