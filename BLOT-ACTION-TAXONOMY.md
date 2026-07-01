# BLOT — Action Taxonomy (the target)

The complete Meta optimization action surface a high-level analyst recommends, classified into **executable verbs** (Blot does it, behind an approval card) vs **advisory verbs** (Blot guides, the owner acts). Written 2026-06-26. Pairs with BLOT-ACTION-CAPABILITY-AUDIT.md (current-state gaps) and the registry (the load-bearing contract).

> ⚠️ **LIVE-VERIFIED CORRECTION (2026-06-26).** Dogfooding `edit_ad_set` against real published ad sets corrected two classifications below that the desk research got wrong:
> - **Optimization / conversion event is NOT editable in place.** `updateAdSet(promoted_object)` with a different `custom_event_type` is rejected [3260011 "Can't Make Edits to Published Ad Set"] even for *valid* alternative events. It belongs in bucket 3 (rebuild required), not bucket 2. → `optimization_event_change` is **advisory** until a duplicate-rebuild executor exists.
> - **Attribution window is NOT editable in place** either [1504040 "Attribution Window Update Is No Longer Supported"]. Also bucket 3.
> - **Verified editable in place:** placements (`publisher_platforms`/positions — both Advantage+ and drop-placement validate OK), name, targeting (specific values may hit category rules). → `edit_ad_set`'s first shipped lever is **`placement_edit`**.

## The core insight

The Meta Marketing API is **mostly `updateX` POSTs to a live entity.** So the executable surface does NOT need 16 narrow tools — it **collapses into ~7 general tools**, each parameterized, each surfacing the right human-in-the-loop warning (the big one being "this resets Meta's learning phase"). A wide recommendation vocabulary maps onto these few tools via the registry's `chat` field.

Three execution buckets (from the Meta API research):
1. **Clean in-place** (no learning reset): pause/resume/archive, small budget changes, account spend cap.
2. **In-place but resets learning** (one-click *with a mandatory warning*): targeting, placements, optimization event, bid strategy/amount, attribution window, dayparting, large budget changes, adding a new ad.
3. **Hard limit / external** (no one-click — Blot guides a rebuild or an off-Meta step): creative swap on a live ad (AdCreative is immutable), consolidate ad sets (no merge API), CBO↔ABO & daily↔lifetime & objective/conversion-location changes, pixel/CAPI, landing page, offer, domain verification, billing.

Refs (Meta): learning phase + significant-edit list (business/help/112167992830700), ad set / ad-creative / copies Marketing API references, bidding + audiences docs. Verify-before-hardcoding flags: the exact budget % that resets learning (Meta publishes none), CBO↔ABO / daily↔lifetime in-place editability, dynamic-creative toggling.

## The executable tool set we need (~7 general tools)

| Tool | Covers | Backing primitive | Status |
|---|---|---|---|
| **set_budget** | scale, reduce, reallocate (campaign/adset) | `updateCampaign` / `updateAdSet` / `bulkUpdateAdSets` | ✅ scale/reduce wired (`scale_budget`); 🔨 add reallocate |
| **set_status** | pause, resume, archive (any entity) | `setEntityStatus` / `updateAd` / `archive*` | ✅ wired (`pause_entity`/`resume_entity`/`archive_entity`) |
| **edit_ad_set** | targeting, placements, optimization event, bid strategy/amount, attribution window, dayparting — *all reset learning → mandatory warning* | `updateAdSet` (extend: add bid/optimization/placement/attribution fields) | 🔨 BUILD — one tool retires ~6 narrow levers |
| **add_creative** | add a fresh ad to a live ad set (= the real `refresh_creative` executor) | **ad-level `/copies` with creative overrides** (`copyAd`, dormant) — since May 2025 Meta lets you override `title`/`body`/`link_url`/etc. on the copy; cleaner than `createAd` from scratch (inherits the winner's setup) | 🔨 BUILD — unblocks refresh_creative |
| **manage_audience** | create custom/lookalike + attach to an ad set | `createLookalike` / `createCustomAudience` (have!) + `updateAdSet` | 🔨 BUILD — wire existing |
| **duplicate_entity** | duplicate campaign / ad set / ad | `copyCampaign`(wired) / `copyAdSet` / `copyAd` (dormant) | ✅ campaign; 🔨 wire adset/ad |
| **set_account_spend_cap** | raise / remove account spend cap | `setAccountSpendCap` | ✅ wired |

**`edit_ad_set` is the highest-leverage build** — because Meta exposes targeting/placement/optimization/bid/attribution all as `updateAdSet` fields, ONE tool (with one learning-reset warning + read-back confirm) makes six recommendation types executable at once.

## The advisory set (manual — Blot guides + chats, never a fake Approve)

| Move | Why advisory | What Blot does |
|---|---|---|
| Swap the creative on a running ad | AdCreative is immutable (hard limit) | guide: add a fresh ad via `add_creative`, pause the old |
| Consolidate ad sets | No merge API | guide the rebuild |
| CBO↔ABO / daily↔lifetime / change objective or conversion location | Not editable in place | guide: duplicate into a new structure |
| Fix pixel / CAPI, fix landing page, change offer, verify domain, billing | External to Meta | explain the problem + the fix; owner acts off-Meta |

## Executor guardrails — schema-vs-runtime traps (CRITICAL)

The Meta SDK schema *accepts* these fields in JSON but the server **rejects/ignores them on a live entity**. The executor must route each to a duplicate-rebuild, never a POST-update:
- **ad `creative`** — immutable; swap = new ad (or `/copies` with creative override).
- **campaign `objective`** — immutable; change = new campaign.
- **ad-set `billing_event`** — effectively immutable; change = new ad set.
- **`is_dynamic_creative` toggle** — set at ad-set creation; change = new ad set.

Editable-but-**gated** (validate before sending, Meta errors 100 on bad combos): `optimization_goal` (must match objective + billing_event). Editable cleanly: `promoted_object` (swap the conversion event, e.g. ATC→Purchase), `targeting`, `bid_strategy`, `bid_amount`, `attribution_spec`, placements, `adset_schedule` (needs lifetime budget). **Kill = pause** (most reversible) or **archive** (keeps history + insights, reversible) — **never `DELETE`** (terminal).

Three more build facts (from the official significant-edits page, verbatim):
- **Pre-flight every gated edit** with `execution_options: ['validate_only']` before the real POST — catches bad objective/goal/billing combos without touching the live ad set.
- **Targeting is one object.** Audience attach, Advantage+ Audience (`targeting.targeting_automation.advantage_audience`), and placements are all subfields of `targeting` — every change to any of them resets learning (Meta's list says "any change to targeting"). But **creating** a custom/lookalike audience is account-level and has **zero** learning impact; only *attaching* it does.
- **Learning-reset truth:** always-significant = targeting, creative, optimization event, adding an ad, pausing ≥7 days, bid strategy. Magnitude-dependent (no published threshold — the "20% rule" is folklore) = budget amount, bid/cost/ROAS amount. **Attribution-window change: Meta's docs are SILENT** — don't claim it resets learning. Reduce-budget floor: must stay ≥10% above amount already spent.

## Proposed recommendation vocabulary → tool mapping (the registry `chat`)

| Recommendation verb | Executes via | New? |
|---|---|---|
| scale_budget / reduce_budget | set_budget | have |
| reallocate_budget | set_budget (per-adset) | build |
| kill_ad / kill_adset / pause_campaign | set_status | have |
| refresh_creative | add_creative | build |
| edit_targeting / change_placements / change_optimization_event / change_bid_strategy / change_attribution | **edit_ad_set** | build |
| test_new_audience | duplicate_entity + edit_ad_set, or a new ad set | build |
| create_lookalike | manage_audience | build |
| raise_spend_cap | set_account_spend_cap | have |
| **promote_winner** | folds into **scale_budget** (advisory insight) | resolved |
| fix_pixel / fix_landing_page / change_offer / consolidate / switch_cbo_abo | advisory | n/a |

## Resolution on promote_winner

Confirmed redundant. In CBO/Advantage+ Meta already concentrates spend on the winner, so "promote the winner" = scale the budget. **Fold it**: drop `recommendable` so it leaves the vocabulary; the insight rides as a `scale_budget` card titled around the winner. (Already marked advisory in bucket A; the fold removes the duplicate verb entirely.)

## Build order (Bucket B — discuss before building)

1. **`edit_ad_set`** — the multiplier. Extend `updateAdSet` + one general tool with the learning-reset HITL warning + read-back confirm. Unlocks targeting / placements / optimization event / bid / attribution.
2. **`add_creative`** — makes `refresh_creative` truly executable (generate → add as a new ad to the live ad set).
3. **`reallocate_budget`** — ABO budget concentration (`bulkUpdateAdSets`).
4. **`manage_audience`** + **`duplicate_entity` (adset/ad)** — wire the dormant primitives.

Each new tool: general (works on any entity), HITL approval card, research-backed warnings (never a hard block), Meta read-back confirm. Registry stays the single source — add the verb + its `chat`, and reason/guard pick it up.
