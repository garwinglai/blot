# Phase 4 Deferred Scope — Objectives Beyond Sales / Leads / App

**Status**: Deferred from Phase 4 V1. Captured here for later build.
**Research cutoff**: April 2026. All claims labeled FACT / STRONG OPINION / WEAK OPINION.

Phase 4 V1 ships support for three objectives: `OUTCOME_SALES`, `OUTCOME_LEADS`, `OUTCOME_APP`. All three share a single "shape" — Advantage+ Conversion — and qualify for `ADVANTAGE_PLUS_*` state on Meta.

This document captures what Blot needs to do to intelligently support the three remaining ODAX objectives (`OUTCOME_TRAFFIC`, `OUTCOME_AWARENESS`, `OUTCOME_ENGAGEMENT`) plus industry-specific handling that was flagged but not built in V1.

---

## Overview — why these are deferred

The three Advantage+ Conversion objectives share ~70% of their plan logic: CBO budget, 50-conv/week learning phase, Advantage+ Audience = 1, advantage_state qualification. One model handles all three.

Traffic, Awareness, and Engagement are fundamentally different:

- **No `ADVANTAGE_PLUS_*` state.** None of these objectives have a corresponding Advantage+ end-to-end product. Blot can't "turn on Advantage+" for them — only individual automation levers apply.
- **Different learning-phase math.** 50 conversions/week is the published threshold, but conversion events here (clicks, impressions, video views) are 10–100x cheaper than purchase events. Budget floors and ad set consolidation rules change.
- **Different audience strategy.** Industry consensus (Loomer, multiple agencies) is explicit: Advantage+ Audience **should not** be turned on for top-of-funnel objectives. It biases toward conversion patterns that don't apply to click/view optimization. This inverts the Phase 4 V1 model.
- **Different creative/reporting math.** Awareness measures reach × frequency. Engagement measures event counts per cohort. Sales ROAS logic doesn't transfer.

Treating them as "same model with different optimization goal" will produce bad plans. They need their own template.

---

## Scope of this deferred work

Three objective plans + one cross-cutting industry fix:

1. **OUTCOME_TRAFFIC plan** — when it's legitimately the right objective, how to structure.
2. **OUTCOME_AWARENESS plan** — reach / brand awareness / video views.
3. **OUTCOME_ENGAGEMENT plan** — post engagement, messaging (click-to-message), video engagement.
4. **Healthcare tier classification** — three-tier handling (mental health / reproductive / weight vs primary care vs telehealth).

---

## 1. OUTCOME_TRAFFIC

### When it's actually valid

FACT (Meta): Traffic should be chosen **only** when the downstream action is not pixel-measurable. The canonical use cases:
- Third-party destinations (marketplace listings, external landing pages where pixel doesn't fire)
- Content promotion (blog article, newsletter signup without conversion event)
- Pre-pixel warmup for brand new sites (no conversion history to optimize against)

STRONG OPINION (agency consensus): Traffic is the **#1 wasted-budget objective**. Users who can measure purchase/lead events should almost always run Sales or Leads instead.

### Blot's handling

**Intake-time guardrail** (this goes into V1 — it's the cheap defensive move):
- If user selects Traffic AND has a pixel firing purchase or lead events in the last 28 days → redirect message: *"Traffic optimizes for clicks, not buyers. Your pixel is seeing conversions — we recommend Sales instead. Continue with Traffic anyway?"*
- Logs to `event_logs` as `intent.traffic_routed_from_sales` so we can measure how often users override.

**When Traffic is legitimately chosen**, the plan template:

| Field | Value | Why |
|-------|-------|-----|
| `objective` | `OUTCOME_TRAFFIC` | |
| `optimization_goal` | `LANDING_PAGE_VIEWS` (preferred) or `LINK_CLICKS` | FACT: LPV is more qualified than raw link clicks (filters for page loads). |
| `bid_strategy` | `LOWEST_COST_WITHOUT_CAP` | Same as Advantage+ convention. |
| `budget_level` | Campaign (CBO) | Keep CBO even without Advantage+ state — simpler consolidation. |
| `targeting_automation.advantage_audience` | **0** (disabled) | STRONG OPINION: Advantage+ Audience optimizes for conversion patterns; hurts Traffic. |
| Audience strategy | Geo + interest stacks + lookalikes as direct targets | Pre-2024 model still applies; detailed targeting helps here. |
| Ad set count | 1 (unless A/B testing audiences) | Andromeda still rewards consolidation. |
| Ads per ad set | Same budget-tier table as Sales | Creative diversity still matters. |
| Budget floor | `target_cpc × 50 / 7` | Very low — cheap events exit learning fast. |
| Creative | Any format; no 9:16 mandate | Traffic placement mix is broader. |

### Learning-phase math

FACT (Meta): 50 weekly events to exit learning. For Traffic, each "event" is a link click or landing page view.

At a $0.50 CPC → $25/week per ad set to exit learning → $3.60/day floor. Trivial.

### What NOT to do

- Don't wire Phase 3 audience architecture (past customers / value-based seed / LAL). For Traffic, these add complexity without upside. Use interest + country + lookalike-as-direct-targeting.
- Don't apply the Phase 2.7 `computeAdSetCount` retention-gate logic. Retention doesn't apply — Traffic is not a conversion objective.
- Don't set `is_adset_budget_sharing_enabled` expecting Advantage+ state. It won't qualify.

---

## 2. OUTCOME_AWARENESS

### What it actually does

FACT (Meta ODAX): `OUTCOME_AWARENESS` consolidated four legacy objectives: Reach, Brand Awareness, Video Views, Store Location Awareness. Today all four live under sub-goals of this objective.

The four sub-goals:

| Sub-goal | `optimization_goal` | Measures | When to use |
|----------|---------------------|----------|-------------|
| Reach | `REACH` | Unique users reached | Maximize breadth |
| Brand Awareness | `AD_RECALL_LIFT` | Predicted recall at 2 days | Brand building |
| Video Views | `THRUPLAY` or `TWO_SECOND_CONTINUOUS_VIDEO_VIEWS` | Completed or partial views | Video-first campaigns |
| Store Location Awareness | `REACH` (with geo) | Reach near store | Local / multi-location |

FACT: `REACH` is the only sub-goal that supports explicit frequency caps in the auction buying type.

### Blot's handling

**Plan template**:

| Field | Value | Why |
|-------|-------|-----|
| `objective` | `OUTCOME_AWARENESS` | |
| `optimization_goal` | Decided by user's stated sub-intent (brand vs video vs reach) | Different sub-goals, different metrics. |
| `bid_strategy` | `LOWEST_COST_WITHOUT_CAP` (or `COST_CAP` for explicit CPM control) | |
| `budget_level` | Campaign (CBO) | |
| `targeting_automation.advantage_audience` | **0** | STRONG OPINION: broad targeting preferred, Advantage+ Audience not useful for reach/brand. |
| Audience strategy | Broad geo + broad age (unless brand has a specific demographic) | Awareness is a volume play. |
| Ad set count | 1–3 (segmented by geography or broad audience persona) | FACT + STRONG OPINION: Some segmentation OK when budget supports; usually 1 ad set. |
| Ads per ad set | Lower count (3–10 typically); quality over volume | Awareness doesn't benefit from 30-ad diversity; creative fatigue math differs. |
| Budget floor | Low — Meta's $1/day technical min | Cheap events; easy to exit learning. |
| Creative | FACT: Reels / 9:16 vertical is highest-reach placement. Video heavily preferred. | |
| Frequency cap | STRONG OPINION: 1–2 exposures/week optimal; 3+ diminishing returns | Set `frequency_control_specs` on ad set when using REACH sub-goal. |

### Sub-goal-specific variants

**Reach variant**:
- `optimization_goal: REACH`
- Optional `frequency_control_specs: { event: "IMPRESSIONS", interval_days: 7, max_frequency: 2 }`

**Brand Awareness variant**:
- `optimization_goal: AD_RECALL_LIFT`
- Longer run-times preferred (recall builds over weeks)
- Same frequency cap logic

**Video Views variant**:
- `optimization_goal: THRUPLAY` (15s or completion) for storytelling ads
- `optimization_goal: TWO_SECOND_CONTINUOUS_VIDEO_VIEWS` for shorter-form creative
- Blot should default to `THRUPLAY` when creative is ≥15s, else `TWO_SECOND_CONTINUOUS_VIDEO_VIEWS`

**Store Location Awareness variant**:
- `optimization_goal: REACH` with geo radius around physical addresses
- Requires Business Manager locations asset (store-sets)
- Store-sets creation is its own integration — scope out.

### What NOT to do

- Don't try to push Awareness plans through Phase 2's `computeOptimizationEvent` cascade — it assumes conversion events, not reach. Skip that function entirely; pick optimization goal from sub-intent directly.
- Don't compute `target_cpa` from AOV × margin. There is no CPA for Awareness. Use CPM or CPR targets if needed.
- Don't upload customer lists for audience signals. Awareness works on broad reach — custom audience constraints reduce delivery.

---

## 3. OUTCOME_ENGAGEMENT

### What it actually does

FACT (Meta): `OUTCOME_ENGAGEMENT` covers post engagement, page likes, event responses, conversations (messaging), video views, and the newer `MAXIMIZE_INTERACTIONS` optimization that correlates multiple engagement signals with downstream conversions.

### Key insight — messaging is the growth vector

FACT (Meta Q4 2025): Click-to-message ad revenue grew >50% YoY in the US. Consultative / high-ticket businesses (real estate, luxury retail, services) and international markets (WhatsApp-primary regions) increasingly default to messaging over website conversion.

The messaging sub-goals:
- `MESSAGES` / `CONVERSATIONS` — optimize for people likely to start a message conversation
- "Automatic destination" (Meta picks Messenger vs IG Direct vs WhatsApp) — Meta claims 9% lower cost per message, 11% higher conversion than single-platform

### Sub-goal breakdown

| Sub-goal | `optimization_goal` | Use case |
|----------|---------------------|----------|
| Post engagement | `POST_ENGAGEMENT` (legacy) or `MAXIMIZE_INTERACTIONS` | Amplify organic social content |
| Messaging | `CONVERSATIONS` / `REPLIES` | Consultative sales, international, high-ticket |
| Video engagement | `THRUPLAY` | Engagement metric via video completion |
| Page likes | `PAGE_LIKES` | Growing org social presence (declining use case) |
| Event responses | `EVENT_RESPONSES` | Event promotion (Facebook Events) |

### Blot's handling

**Plan template**:

| Field | Value | Why |
|-------|-------|-----|
| `objective` | `OUTCOME_ENGAGEMENT` | |
| `optimization_goal` | Picked from sub-intent | Not auto-derived from budget/CPA. |
| `bid_strategy` | `LOWEST_COST_WITHOUT_CAP` | |
| `budget_level` | Campaign (CBO) | |
| `targeting_automation.advantage_audience` | **0 or 1 depending on sub-goal** | FACT: for messaging / high-intent sub-goals, Advantage+ Audience can help. For broad post-engagement, it can hurt. |
| Audience strategy | Warm retargeting common (video viewers, site visitors) | Engagement is mid-funnel. |
| Ad set count | 1 typically | |
| Budget floor | Low — cheap events | |
| Creative | Format depends on sub-goal. Messaging: conversational creative with clear CTA. Video engagement: ≥15s for ThruPlay. | |

### Messaging-specific fields

When the sub-goal is messaging:
- `destination_type: "MESSENGER"` / `"INSTAGRAM_DIRECT"` / `"WHATSAPP"` / `"AUTOMATIC"`
- `messenger_app_id` or WhatsApp business account integration required
- Auto-reply flows recommended (agency consensus: response time < 5 min boosts conversion significantly)

### Requirements we don't have yet

- WhatsApp Business account integration (not currently in Blot's integrations)
- Messenger / IG Direct receiver account setup (handled by Meta Page)
- Auto-reply flow builder (Meta's own UI or 3rd party)

Messaging sub-goal has an integration gate — Blot can plan for it only after the user has WhatsApp Business connected (if they pick WhatsApp). For V1 of this deferred work, messaging can support Messenger and IG Direct only (both linked to the Facebook Page we already have access to).

### What NOT to do

- Don't upload customer lists as audience constraints. Engagement targets warm, retargetable audiences.
- Don't apply conversion-event cascade logic. Engagement sub-goals are event-type-specific.
- Don't default to Advantage+ Audience across the board — it depends on sub-goal.

---

## 4. Healthcare tier classification

### Why it's its own scope

FACT (Meta policy): Healthcare advertisers face three restriction tiers that depend on the service category. Blot's current `industriesMeta.js` handles broad Special Ad Category mapping (housing, employment, credit, financial) but does NOT currently handle healthcare sub-tiers.

The three tiers:

**Tier 1 — Most restricted:**
- Mental health
- Weight management
- Reproductive / fertility
- Substance use

Restrictions: no health-condition targeting, no targeting interests related to these topics, creative must not reference specific conditions or outcomes, limited conversion event optimization (per Meta's 2025–2026 enforcement wave).

**Tier 2 — Standard restricted:**
- Most primary care / general medical services
- Dentistry (general)
- Physical therapy
- General wellness

Restrictions: no condition targeting, standard creative review. Instant form leads typically work.

**Tier 3 — Authorization-gated:**
- Telemedicine
- Online pharmacy
- Rx products

Requires LegitScript certification + Meta's written authorization before any ads run.

### Implementation need

`industriesMeta.js` currently maps industry → `special_ad_categories` array (e.g. `FINANCIAL_PRODUCTS_AND_SERVICES`). It doesn't handle healthcare sub-classification.

Build requirements when we get to this:

1. Add `healthcare_subniche` to the intake's `sub_niche` step for healthcare users (similar to how financial/housing already branch).
2. Map sub-niche → tier (1 / 2 / 3).
3. Plan template variations per tier:
   - **Tier 1**: block interest targeting entirely, use only geo + Advantage+ Audience, simpler creative review, warn user of conversion event restrictions.
   - **Tier 2**: standard Sales/Leads plan with a note that creative will be reviewed.
   - **Tier 3**: **block campaign push** until user has uploaded proof of LegitScript cert + Meta authorization. Surface manual-review affordance.

### What NOT to do

- Don't auto-categorize a user's industry as "healthcare tier 1" without explicit intake confirmation. Wrong tier leads to ad rejections + policy strikes.
- Don't attempt to infer tier from product description alone — it's Meta's judgment, not ours, and getting it wrong costs the user.

---

## Open questions (resolve before building each)

**Traffic**:
- Does the existing `/api/campaigns/push` already support creating an OUTCOME_TRAFFIC campaign end-to-end? If not, `src/services/meta/campaigns/push.js` needs a Traffic branch.
- Where in the UI does the "use Sales instead" redirect surface? Intake step 1 (objective picker)?

**Awareness**:
- Does Blot support video creative generation? If not, Awareness plans that recommend Video Views sub-goal will fail creative production. Blocked by Phase 6 creative pipeline.
- Store Location Awareness requires Business Manager location sets integration — do we support that?

**Engagement**:
- WhatsApp Business account integration: not in Blot's current integrations layer. Messaging ads that use WhatsApp can't be built until that's added.
- Auto-reply flow builder: out of scope for Blot. Plan should surface to user "you'll need to set up auto-replies on your Messenger/IG Direct after launch" as a TODO item.

**Healthcare**:
- Intake `sub_niche` step logic needs extension for healthcare sub-categorization.
- LegitScript cert upload flow — does user upload a doc? Store where? Who verifies?

---

## Build order when we come back

Suggested sequence (each independent of the others):

1. **Traffic guardrail first (cheap V1 insertion)**: intake-time redirect when pixel + Traffic. Doesn't need a full Traffic plan — just detection + redirect message. Can ship in Phase 4 V1 as a stub ("Traffic not yet supported — running Sales").
2. **Traffic plan proper**: after V1 ships, real Traffic support with the template above.
3. **Awareness plan**: after Phase 6 creative pipeline supports video generation. Without video, Awareness plans don't work.
4. **Engagement plan — Messenger/IG Direct only**: WhatsApp deferred until we have that integration.
5. **Healthcare tier classification**: requires intake rewrite + LegitScript flow. Bigger scope; standalone phase.

---

## Sources

All claims in this document trace to the April 2026 research report. Primary Meta sources:

- [Meta Advantage+ Leads product page](https://www.facebook.com/business/ads/meta-advantage-plus/leads)
- [Meta Advantage+ App Campaigns](https://www.facebook.com/business/ads/meta-advantage-plus/app-campaigns)
- [About Ads for Housing](https://www.facebook.com/business/help/1198401317374558)
- [Meta Traffic objective page](https://www.facebook.com/business/ads/ad-objectives/traffic)
- [About ThruPlay](https://www.facebook.com/business/help/2051461368219124)
- [Meta Special Ad Categories](https://www.facebook.com/business/help/298000447747885)
- [Financial Products & Services restrictions](https://transparency.meta.com/policies/ad-standards/restricted-goods-services/financial-services/)
- [PPC Land — Legacy API deprecation](https://ppc.land/meta-deprecates-legacy-campaign-apis-for-advantage-structure/)

Industry sources:
- [Jon Loomer — How I Actually Approach Targeting in 2026](https://pubcast.jonloomer.com/how-i-actually-approach-targeting-in-2026/)
- [Jon Loomer — Advantage+ Audience best practices](https://www.jonloomer.com/advantage-plus-audience-best-practices-guide/)
- [Flighted — Meta Ads for Telehealth 2026](https://www.flighted.co/blog/meta-ads-strategy-for-telehealth-brands-in-2026)
- [Auditsocials — Meta Ad Policy Updates 2026](https://www.auditsocials.com/blog/meta-ad-policy-updates-2026-guide)
- [WordStream — Every Facebook Ad Objective 2026](https://www.wordstream.com/blog/facebook-ad-objectives)
