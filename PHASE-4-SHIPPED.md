# Phase 4 — Shipped

**Status**: ✅ DONE. All 8 chunks merged + OAuth/pixel refinements. 781 tests passing.
**Branch**: `gar/full-agency-platform`
**Date**: 2026-04-23 (initial build) → 2026-04-23 (OAuth/pixel/intake refinements)

## 2026-04-23 refinements (post-initial)

After the initial 8-chunk build, a full manual testing pass surfaced and fixed:

- **Pixel gap in Sales plans**: `buildSalesPlan` now forces `optimization_event = "LINK_CLICK"` when `pixel_id` is null, with audit entry `reason_code: "no_pixel_fallback"` (instead of emitting PURCHASE with a null pixel that would have 403'd at Meta push).
- **Misleading `no_cohort` copy**: rewrote from "no customer list" to "not enough order history for this product — connect Shopify".
- **Intake objective step**: Traffic, Leads, Engagement, Awareness, App Promotion all moved to `coming_soon`. Only Sales is user-selectable today.
- **Intake pixel step**: new `IntakeMetaPixelCard` wires OAuth popup, ad-account handling, pixel selection, default persistence, and de-select-to-skip. Status dots mirror settings (`active` / `stale` / `cold_start`).
- **Cohort math**: added `cohort_product_repeat_rate`, `cohort_product_aov_cents`, `cohort_product_repeat_interval_days` alongside account-wide fields. Orders query expanded with `createdAt`, `quantity`, `originalUnitPriceSet`.
- **`proposePlanDocument`** now threads the v4 fields into persisted `plan_data` (previously dropped everything the AI didn't explicitly pass).
- **Meta OAuth integration rewrite** (/settings + intake):
  - Callback filters `/me/adaccounts` by granted Business Manager IDs from `/debug_token.granular_scopes` (business-level grant is Meta's actual OAuth granularity — account-level grant doesn't exist).
  - Three-stage fallback chain (business → tasks → raw) so users are never locked out when Meta returns accounts.
  - One integration row per granted account (replaces the "base + select-accounts" two-step).
  - `refresh-pixels` + `select-pixel` iterate all N Meta rows — previously `.limit(1)` non-determinism showed/saved pixels from the wrong ad account.
  - Pixel gets saved to the integration row whose `ad_account_id` actually owns it.
- **UI polish** on both modals + intake card — Rams/Jobs pass, flat rows, pinned header/footer, scrollable list, unified 13px typography.

## Known open items (deferred, not blocking)

1. **Multi-account pixel selector UX**: when a user has N granted ad accounts with different pixels, the default pill in the intake card reads the first integration row's pixel. API already tags each pixel with `ad_account_id` + `ad_account_name` — rendering that grouping in the modal is a Phase 5 polish item.
2. **App Promotion**: builder exists + tested, intake doesn't plumb `application_id` / store URL. Blocked as `coming_soon`; re-enable when intake wires app config.
3. **Push to Meta still on legacy path** (Phase 8 scope). Plans persist correctly as v4; launching them still uses pre-v4 push which drops lookalikes. Do not click Launch against live ad accounts until Phase 8.
4. **Plan brief UI reads legacy fields** (Phase 5 scope). The new v4 `plan_data.audit` + `plan_data.cohort.ad_set_count_decision` aren't rendered yet.

## What Phase 4 is

The strategy/plan-drafting rewrite. Replaces Blot's pre-2024 ABO/CBO/DCO decision engine with a 2026 Advantage+-first model. Produces a new `plan_data` shape (v4.0) that Phase 5 (plan brief UI) and Phase 8 (Meta push) will consume; legacy fields remain alongside for backward compat.

**Objective coverage (V1 scope)**: `OUTCOME_SALES`, `OUTCOME_LEADS`, `OUTCOME_APP_PROMOTION`. Traffic / Awareness / Engagement are blocked at intake or warned, per `PHASE-4-DEFERRED-SCOPE.md`.

## Architecture

```
User intake answers
      ↓
bulkIntakeController
  ├─ resolveCustomerListAudiences()  ── Phase 3 audience IDs (past / value_based / LAL)
  └─ resolveCohortMetricsForPlan()   ── Shopify orders + customers → cohort metrics
      ↓
prefillPlanFields(answers, brandKit, options)
  ├─ legacy fields (campaign_name, budget_cents, audience_type, …)
  └─ Phase 4 v4 pipeline:
     ├─ routeObjective(objective, input)
     │   ├─ buildSalesPlan()    ── Advantage+ Sales
     │   ├─ buildLeadsPlan()    ── Advantage+ Leads (INSTANT_FORM | WEBSITE)
     │   └─ buildAppPlan()      ── Advantage+ App Promotion
     ├─ applyConstraintRegime() ── SAC modifier (strips lookalikes, locks age, advantage_audience=1)
     └─ returns { campaign, ad_sets, economics, cohort, audit } fragment
      ↓
plan_data with BOTH legacy + v4.0 fields → persisted to campaign_plans.plan_data
```

## Files (full list)

### New
```
src/lib/ads/plan/
├── planDataSchema.js              ── v4.0 schema contract + types + validation helper
├── routeObjective.js              ── dispatcher
├── buildSalesPlan.js              ── Sales builder + event cascade
├── buildLeadsPlan.js              ── Leads builder (instant form + website + QUALITY_LEAD)
├── buildAppPlan.js                ── App builder (INSTALL + APP_EVENT stages)
├── applyConstraintRegime.js       ── Special Ad Category modifier
└── helpers/
    ├── buildAdSet.js              ── shared ad-set shape + ads-per-ad-set math
    └── buildTargeting.js          ── prospecting/retention targeting + geo normalization

src/services/shopify/
└── orders.js                      ── orders fetch with line_items.product_id

src/lib/ads/business/
└── resolveCohortMetrics.js        ── Shopify fetch → computeProductCohortMetrics orchestrator
```

### Rewritten
```
src/lib/ads/business/audienceStrategy.js       ── new buildAudienceArchitecture + legacy shims
src/lib/ads/draft/buildCampaignStructure.js    ── thin adapter → routeObjective
playbooks/testingStrategyPlaybook.js           ── Advantage+-first, simplified recommendCampaignStructure
src/lib/ads/business/prefillPlanFields.js      ── appends v4 shape alongside legacy
src/services/shopify/customers.js              ── includes Shopify customer id for cohort cross-ref
src/app/api/chat/stream/bulkIntakeController.js  ── resolves audiences + cohort before prefill
src/app/api/plans/[id]/route.js                ── plan regen via buildCampaignStructure (single campaign)
src/components/.../IntakeObjectiveCard.jsx     ── coming-soon markers + Traffic pixel warning
src/components/.../IntakeCustomerListCard.jsx  ── finalizeList captures Phase 3 audience IDs
```

### Deleted
```
src/lib/ads/draft/buildMultiCampaignStructure.js       ── ABO+CBO split (pre-2024 model)
src/lib/ads/draft/buildMultiCampaignStructure.test.js
src/lib/ads/business/detectCascadedChanges.test.js     ── tested old DCO↔ABO transitions
src/lib/ads/draft/__tests__/audienceTilt.test.js       ── tested old tier splits
```

## The `plan_data` v4.0 shape (top-level contract)

Defined fully in `src/lib/ads/plan/planDataSchema.js`. Summary:

```js
{
  // Top-level
  plan_version: "4.0",
  built_at: ISO timestamp,
  objective: "OUTCOME_SALES" | "OUTCOME_LEADS" | "OUTCOME_APP_PROMOTION",
  constraint_regime: "STANDARD" | "SPECIAL_AD_CATEGORY",
  special_ad_categories: [],

  // Campaign (single campaign — no more ABO+CBO split)
  campaign: {
    name, objective, buying_type: "AUCTION", bid_strategy: "LOWEST_COST_WITHOUT_CAP",
    budget_period, daily_budget_cents, lifetime_budget_cents, schedule,
    expected_advantage_state: "ADVANTAGE_PLUS_SALES",
    promoted_object: { pixel_id, custom_event_type, page_id, application_id, object_store_url }
  },

  // Ad sets (1 prospecting, optionally +1 retention)
  ad_sets_v4: [
    {
      role: "prospecting" | "retention",
      name, budget_split_pct,
      optimization_goal, billing_event: "IMPRESSIONS", optimization_event,
      targeting: {
        geo_locations, custom_audiences, excluded_custom_audiences,
        targeting_automation: { advantage_audience: 1 | 0 },
        age_range: { min: 18, max: 65 }
      },
      ads_per_ad_set
    }
  ],

  // Economics + cohort
  economics: { aov_cents, margin_percent, target_cpa_cents, min_daily_budget_cents,
               projected_weekly_conversions, contribution_buffer_pct },
  cohort: { size, repeat_rate, avg_ltv_cents, match_count,
            ad_set_count_decision: { count, retention_eligible, reason } },

  // Product
  product: { product_id, name, price_cents, margin_percent, image_url, landing_page_url },

  // Audit trail (plain-language + machine-readable)
  audit: { entries: [{ key, inputs, output, reason_code, explanation }] },

  // All legacy fields kept for backward compat (campaign_name, budget_cents,
  // audience_type, audience_config, ad_sets, predictions, ...)
}
```

**Coexistence rule**: if `plan_version === "4.0"`, prefer v4 fields. The legacy `ad_sets` slot is preserved for legacy consumers; the new v4 ad sets live in `ad_sets_v4` to avoid shape collision.

## Key design decisions

1. **1 campaign per plan.** No more ABO test + CBO scale split. Andromeda rewards consolidation.
2. **1 or 2 ad sets.** Prospecting by default; retention only when cohort economics justify (cohort_size ≥ 1000, repeat_rate ≥ 25%, match_rate ≥ 40% at launch, budget clears learning phase for both).
3. **CBO only.** Budget at campaign level. `bid_strategy: "LOWEST_COST_WITHOUT_CAP"`. Ad sets carry no budget. This qualifies for Advantage+ campaign budget state.
4. **`targeting_automation.advantage_audience: 1`** on prospecting, `0` on retention. Required for `ADVANTAGE_PLUS_*` state qualification.
5. **Lookalikes are signals, not targets.** Past customers go in `custom_audiences` of prospecting as a hint. Meta's Advantage+ Audience expands beyond them.
6. **Retention targets past customers directly** via `custom_audiences: [past_customers_id]` with advantage_audience off (don't expand).
7. **Special Ad Category is cross-cutting.** SAC regime strips lookalikes from any objective's output, forces advantage_audience=1, locks age to 18-65.
8. **Cohort-driven structure.** Ad set count decision uses product-specific cohort metrics (not account-wide), derived from Shopify orders + customers.
9. **Audit trail is comprehensive.** Every non-trivial decision recorded with inputs, output, reason_code, plain-language explanation. Phase 5 UI renders these; Phase 9 iteration loop will analyze them.
10. **Graceful degradation.** Missing cohort data → prospecting only. Missing pixel → optimization_event cascades to ATC/VC/LinkClick. Missing page_id for Leads → throws clear error before reaching Meta.

## Known limitations

1. **Traffic/Awareness/Engagement not supported.** Blocked at intake; documented in `PHASE-4-DEFERRED-SCOPE.md`.
2. **Match count is null at plan-draft time.** Meta matches async (5-15 min). Real match count resolves at Phase 8 push time via `getAudienceDetails`. Phase 4 uses cohort_size-driven retention gate; match_rate veto only fires when match is known.
3. **Shopify orders fetch is synchronous during plan draft.** Adds 1-5 sec latency for Shopify-connected users. Caching is a Phase 9 concern.
4. **Legacy `audience_config` shim.** Kept for `detectCascadedChanges` + legacy plan brief readers. Returns no-op defaults. Remove when Phase 5 UI ships.
5. **App plan uses user-provided `target_cpi_cents`.** No automatic AOV→CPI derivation (no valid proxy for apps). Intake needs to collect this for app users; currently defaults to 500 cents.
6. **iOS SKAN attenuation not modeled explicitly.** `buildAppPlan` notes it in the audit but doesn't adjust budgets or windows.

## How to test (manual checklist)

Run locally:
```bash
npm run dev
```

### Automated test coverage
```bash
npx vitest run                                    # all 723 tests
npx vitest run src/lib/ads/plan/__tests__/        # Phase 4 plan builders (34)
npx vitest run src/lib/ads/business/__tests__/    # Phase 2 math (including integration)
```

### Manual UI test (happy path — DTC e-commerce, Sales)
1. Go through intake:
   - **Objective**: Sales (should be "Blot recommends" if DTC store)
   - **Product**: pick a real Shopify product with price + margin
   - **Geo**: US
   - **Customer list**: upload a CSV or pick an existing Shopify list (verify Phase 3 audience IDs populate)
   - **Budget**: $500/day, 14-day duration
2. Let intake → plan generate
3. Verify in Supabase:
```sql
SELECT
  id,
  plan_data->>'plan_version' AS v,
  plan_data->'campaign'->>'objective' AS obj,       -- v4 Meta enum ("OUTCOME_SALES")
  plan_data->>'objective' AS obj_legacy,            -- legacy Blot label ("SALES") — coexists, not a v4 field
  plan_data->>'constraint_regime' AS regime,
  plan_data->'cohort'->'ad_set_count_decision'->>'reason' AS ad_set_reason,
  jsonb_array_length(plan_data->'ad_sets_v4') AS ad_set_count
FROM campaign_plans
ORDER BY created_at DESC LIMIT 1;
```

Expected:
- `v = "4.0"`
- `obj = "OUTCOME_SALES"` (full Meta enum, at `plan_data.campaign.objective`)
- `obj_legacy = "SALES"` (legacy Blot label, top-level — kept for pre-Phase 5 readers)
- `regime = "STANDARD"` (or `SPECIAL_AD_CATEGORY` if industry is housing/employment/credit/financial)
- `ad_set_count = 1 or 2` (2 when cohort justifies retention + budget supports)

### Manual UI test (unsupported objective)
1. In intake step 1, select **Awareness**.
2. Expected: grey "Coming soon" banner appears under the list. Continue button is disabled.
3. Select **Engagement** — same behavior.
4. Select **Traffic** with a Meta pixel connected — expected: amber warning + "Switch to Sales →" link.

### Event log spot-check
```sql
SELECT created_at, level, source, event_type, message
FROM event_logs
WHERE source IN ('customer-lists', 'shopify-customers', 'shopify-orders', 'resolve-cohort-metrics', 'bulk-intake-controller')
ORDER BY created_at DESC LIMIT 20;
```
Look for:
- `shopify.resync_completed` / `ltv.zero_values_dropped` / `meta.lookalike_deferred` — normal Phase 3 flow
- `intent.blocked_unsupported_objective` — only if a user bypassed the intake guardrail (should be zero in practice)
- `cohort.unexpected_error` — investigate if present

## What's NOT tested end-to-end

- Actual push to Meta. Phase 8 (master roadmap) rewrites `push.js` to consume v4. Until then, pushes use the legacy path, which has the `source_audience_id` bug — lookalike ad sets launch with broad targeting only.
- Plan brief UI rendering of v4 fields. Phase 5 is the rewrite; legacy UI reads legacy fields.
- Value-based audience upload to Meta. Phase 3 creates it, but the second TOS acceptance is manual per-account.

## Where Phase 4 hands off

- **Phase 5 (plan brief UI)** reads `plan_data.plan_version === "4.0"` and, if true, renders v4 fields (`campaign`, `ad_sets_v4`, `economics`, `cohort.ad_set_count_decision`, `audit.entries`). Legacy UI reads legacy fields; coexistence lets them ship independently.
- **Phase 8 (push rewrite)** reads the same v4 fields and constructs Meta API payloads from `plan_data.campaign.*` + `plan_data.ad_sets_v4[].targeting.*`. The correct field names (`custom_audiences`, `excluded_custom_audiences`, `targeting_automation.advantage_audience`) are already in the v4 shape — Phase 8 just passes them through.
- **Phase 9 (iteration loop)** reads `audit.entries` to score decisions against post-launch outcomes.

## Dependencies shipped before Phase 4

- ✅ Phase 1 — Intake data collection (LTV, consent, Shopify enrichment)
- ✅ Phase 2 — Math layer (computeTargetCpa, computeAdSetCount, event cascade, ads-per-ad-set)
- ✅ Phase 3 — Audience architecture (3 Meta audience objects per list)

## Deferred scope

See `PHASE-4-DEFERRED-SCOPE.md` for the full plan to support:
- OUTCOME_TRAFFIC (proper implementation)
- OUTCOME_AWARENESS (requires Phase 6 creative pipeline for video support)
- OUTCOME_ENGAGEMENT (messaging variant requires WhatsApp Business integration)
- Healthcare tier classification (intake rewrite + LegitScript flow)
