# Objective Coverage Audit — can adaptive handle every Meta objective? (2026-07-13)

Purpose: decide what it takes to **remove the legacy plan path**. Legacy is the safety net that catches adaptive declines. To delete it, adaptive must — for every objective a user can pick — either produce a **valid, pushable plan** or turn a missing requirement into a **conversational question**, and NEVER throw.

Meta facts below are verified against current Marketing API docs (ODAX, v25-era). Sources at bottom.

---

## The Meta setup surface (what a valid ad set needs, per objective)

The lead/destination *path* is chosen at the ad-set level via `destination_type` + `optimization_goal` + `promoted_object`. The form/phone/message endpoint attaches on the **creative** (`object_story_spec`), not the ad set.

### OUTCOME_LEADS — 5 distinct paths
| Path | destination_type | optimization_goal | promoted_object (REQUIRED) | Creative needs |
|---|---|---|---|---|
| Instant Form | `ON_AD` | `LEAD_GENERATION` | `{ page_id }` | `lead_gen_form_id` on CTA (`SIGN_UP`) |
| Website lead | `WEBSITE` | `OFFSITE_CONVERSIONS` | `{ pixel_id, custom_event_type: LEAD }` | link CTA |
| Quality/CRM lead | `ON_AD` | `QUALITY_LEAD` | `{ page_id }` | form CTA + **live CRM/CAPI connection** (gated) |
| Calls | `PHONE_CALL` | `QUALITY_CALL` | none | `CALL_NOW` `tel:` CTA + page on creative |
| Messenger / IG lead | `LEAD_FROM_MESSENGER` / `LEAD_FROM_IG_DIRECT` | `LEAD_GENERATION`/`CONVERSATIONS` | `{ page_id }` | messaging creative |

WhatsApp leads are **NOT** under OUTCOME_LEADS — they run under OUTCOME_ENGAGEMENT (`WHATSAPP` + `CONVERSATIONS`). `billing_event = IMPRESSIONS` for all lead paths.

### OUTCOME_SALES — Website / Messenger / Calls / Shop only (App, WhatsApp, IG NOT supported)
- Website: `WEBSITE` + `OFFSITE_CONVERSIONS` (or `VALUE`) + `{ pixel_id, custom_event_type: PURCHASE }`.
- Catalog/DPA: `+ product_set_id` (required for catalog sales).
- ASC (Advantage+ Shopping): campaign `smart_promotion_type = AUTOMATED_SHOPPING_ADS`, **exactly 1 ad set**, geo-only targeting, `IMPRESSIONS` billing, `OFFSITE_CONVERSIONS`/`VALUE`.

### OUTCOME_TRAFFIC — Website / App / Messenger / WhatsApp / IG / Calls
- Website (common): `WEBSITE` + `LINK_CLICKS`/`LANDING_PAGE_VIEWS`, **omit promoted_object**.
- App traffic: `APP` + `{ application_id, object_store_url }`. Messaging/calls: `+ page_id`.

### OUTCOME_ENGAGEMENT — ON_POST / ON_VIDEO / ON_PAGE / ON_EVENT / messaging / calls
- Post/video engagement: no promoted_object. Page likes/conversations/messaging: `{ page_id }`.

### OUTCOME_AWARENESS — REACH / IMPRESSIONS / AD_RECALL_LIFT / THRUPLAY
- No promoted_object (unless messaging). `frequency_control_specs` is the Awareness-specific lever.

### OUTCOME_APP_PROMOTION — installs / in-app events
- `{ application_id, object_store_url }` REQUIRED (+ `custom_event_type` for event goals). iOS 14.5+ needs `is_skadnetwork_attribution` + the 9/9/5 structure cap. AAC via `smart_promotion_type = SMART_APP_PROMOTION`.

### Cross-cutting
- **Budget XOR**: campaign-level (ACB/CBO) OR ad-set-level (ABO), never both. `bid_strategy` lives at campaign level under CBO, ad-set level under ABO.
- **Bid**: `LOWEST_COST_WITHOUT_CAP` (no value) · `LOWEST_COST_WITH_BID_CAP`/`COST_CAP` (need `bid_amount`) · `LOWEST_COST_WITH_MIN_ROAS` (need `bid_constraints.roas_average_floor` ×10000, requires `VALUE`, no `bid_amount`).
- **Scheduling**: ad-set `start_time`/`end_time` (lifetime budget requires `end_time`). **Dayparting** = `adset_schedule` + `pacing_type:['day_parting']` + **lifetime budget** (all three, daily budget can't daypart).

---

## Our current coverage (adaptive path → builders → push)

| Objective | Adaptive builds? | Push-valid end-to-end? | Notes |
|---|---|---|---|
| SALES (website) | ✅ | ✅ | pixel + PURCHASE; ASC flag set (`AUTOMATED_SHOPPING_ADS`) |
| SALES (catalog / Messenger / Calls) | ❌ | — | product_set_id / messaging not built |
| LEADS (website, pixel present) | ✅ | ✅ | pixel + LEAD |
| LEADS (instant form) | ⚠️ builds | ❌ **broken** | sets `page_id` but **no `lead_gen_form_id` created/attached** + `destination_type=ON_AD` not set |
| LEADS (no pixel AND no page_id) | ❌ **throws** | — | `INSTANT_FORM requires page_id` → declines → legacy (THE LIVE BUG) |
| LEADS (calls / CRM / messenger) | ❌ | — | not built |
| TRAFFIC (website) | ✅ | ✅ | LINK_CLICK / LPV |
| TRAFFIC (app / messaging / calls) | ❌ | — | not built |
| ENGAGEMENT (post/video) | ✅ | ⚠️ | builds; `destination_type` not set (Meta defaults); no page-likes/conversations |
| AWARENESS (reach/thruplay) | ✅ | ✅ | no frequency cap |
| APP_PROMOTION | ❌ **blocked** | — | `supportedObjectives` rejects it |

Confirmed code gaps:
- `destination_type` is **never set on write** (`adsets/write.js`) — we rely on Meta's default inference. Fine for WEBSITE flows, wrong for `ON_AD` instant forms.
- **No lead-form creation** anywhere (`leadgen_forms` never called) → instant-form leads can't actually run.
- Bid strategy is always `LOWEST_COST_WITHOUT_CAP` — strategist never chooses cost cap / bid cap / min-ROAS (though `adsets/write` supports `bid_amount`).
- Scheduling is flight start/end only — **no dayparting**.
- Conversion location for leads is **inferred from pixel presence**, not a deliberate decision, and throws instead of asking.

---

## What "remove legacy" actually requires

Legacy catches three decline classes today: **(1) leads without a resolvable page/pixel** (the live bug), **(2) APP** (blocked), **(3) any builder throw** on a missing required input. Deleting legacy safely means eliminating all three — the builder must never throw; a missing Meta requirement becomes a chat question, and the plan we emit must actually push.

### Phased plan
- **P0 — fix leads (stops the live fallback + makes leads real):**
  1. Resolve `page_id` from the connected Facebook page in `buildAdaptiveStrategistInput` (the account has one).
  2. **Blot chooses the lead location and recommends it — user can override** (not "ask by default"). Blot weighs business context:
     - Has a real landing page + pixel installed → **Website lead** (own the data, richer LP, retargeting pool). Recommend this when the site + pixel exist.
     - No site / cold or missing pixel / wants fastest launch + highest mobile completion → **Instant Form** (Meta-native, no site needed, higher CVR, but lead lives in Meta).
     - Blot states the pick + one-line why; the user changes it in the review tab if wrong (e.g. "I don't have a website"). Never hard-fail: if the recommended path's requirement is missing, Blot picks the path that IS available and notes the tradeoff.
  3. For INSTANT_FORM: **create + attach Meta's native Instant Form** via the `leadgen_forms` Page endpoint → `form_id` → creative CTA `lead_gen_form_id`; set `destination_type = ON_AD`. Scope: the form itself carries fields (name/email/phone + custom questions), a **privacy policy URL**, and a **thank-you screen** — Blot auto-generates sensible defaults (editable), it is NOT an external form. ("Scheduling" is an ad-set concern, separate from the form.)
  4. Make the leads builder **never throw** — a missing requirement becomes a recommendation + an override, or (only if truly nothing is connectable) a chat question.
  5. **Review-tab surfacing (`CampaignSetupBlock`):** editable rows for **Ad account** (in-app picker — users may have several), **Facebook page** (in-app picker; also sets the `page_id` the Instant Form attaches to), **Payment** (opens Meta's billing hub — `business.facebook.com/billing_hub/payment_methods`, reusing `FundingSourceGate`; Meta has no API to attach payment), **Lead form type** (Website ↔ Instant Form, Blot's recommendation, overridable), and **Instant form (edit)** → modal editor of the generated form. Instant-form completion is **chat-driven**: Blot asks the questions it needs (privacy-policy URL, which fields, any custom questions), generates the form, and the review row lets the user tweak it.

### P0 build slices (order = risk/value)
Design decision (2026-07-13): in Meta the destination **type** (website vs instant form) is an **ad-set** property — every ad in a campaign shares it — while the **value** (which URL / which form) is **per-ad** (creative). So:
- **Type** = one campaign-wide control in the plan brief's **Campaign setup** section (`CampaignSetupBlock`), editing `plan_data` conversion_location. Changing it switches all ads' input type.
- **Value** = per-ad in the creative section: the `LandingUrlField` adapts — Website → URL input (today); Instant Form → a picker of the user's saved forms + "Edit form".

- **A — Stop the throw (DONE, 56a1f854):** resolve `page_id`; leads builder never throws; conversion location = reasoned overridable Blot decision (`recommendLeadConversionLocation`).
- **B — Destination row in Campaign setup:** persist `conversion_location` as an editable `plan_data` field; add the "Destination" row + editor to `CampaignSetupBlock`; the creative `LandingUrlField` reads it (URL vs form-picker). The keystone the rest hangs off.
- **C — Launch pickers:** modal pickers to change ad account (reuse `AdAccountSelectorModal`) + Facebook page (new `/me/accounts` list + select-page endpoint + `PageSelectorModal`) from the launch-review gates. Payment already links to the billing hub.
- **D — Instant Form creation (Meta write):** Blot creates + saves the form in chat (`leadgen_forms`), the creative form-picker lists them + auto-selects, `destination_type = ON_AD` + `lead_gen_form_id` on the creative CTA at push.
- **E — Instant-form edit modal** in the creative row.

**Storage:** conversion_location + saved lead-form spec live in `plan_data` / the cohort row JSONB (mirrors `landing_url` + pixel pinning) — **no DB schema change**. Account/page stay global integration settings (push reads them).
- **P1 — parity so nothing silently mis-builds:** set `destination_type` explicitly per path; verify ASC criteria (1 ad set, geo-only, IMPRESSIONS); cleanly *defer* Calls/Messenger/Catalog with a "not yet" question instead of a throw.
- **P2 — levers:** dayparting (lifetime + `adset_schedule` + `pacing_type`), and cost-cap / min-ROAS bid strategies as strategist choices.
- **P3 — app:** unblock `OUTCOME_APP_PROMOTION` (application_id/object_store_url intake + SKAdNetwork structure) or keep it a clean deferred gap.
- **P4 — retire legacy:** once adaptive declines ≈0 across N real plans (measure `proposed_plan_meta.source`), delete `proposePlanWithLLM` + `computeDecisionContext` legacy articulation; keep only `minimal_safe_fallback`.

**Biggest single unlock:** P0. It removes the current live decline, makes instant-form leads actually work, and converts the remaining "we can't do X" cases from silent legacy-fallbacks into honest questions.

---

## Sources (official Meta, fetched 2026-07-13)
- Ad Set reference (optimization_goal / billing_event / destination_type / promoted_object): developers.facebook.com/docs/marketing-api/reference/ad-campaign
- Ad Campaign Group (objective, smart_promotion_type, is_skadnetwork_attribution, bid_strategy): .../reference/ad-campaign-group
- Promoted Object reference: .../reference/ad-promoted-object
- destination_type: .../marketing-api/adset/destination_type/
- Lead Ads Create + Call Ads + Click-to-WhatsApp + Advantage+ guides
- Bidding (bid_strategy, roas_average_floor) + pacing/scheduling (adset_schedule, dayparting↔lifetime)
- Billing events table; ODAX objective mapping blog
