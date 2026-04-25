# Phases 5–9 — Remaining Roadmap

**Status**: Planning doc for the next sessions. Phase 4 (strategy rewrite) shipped 2026-04-23 — see `PHASE-4-SHIPPED.md`.
**Branch**: `gar/full-agency-platform`
**Source of truth for sequencing**: `BLOT-PLAN.md` (this doc is the Phase 4+ detail layer)

## How this doc is organized

Each phase below lists:
- **Goal** — the single user-visible outcome
- **Inputs it reads** — what's already on disk (from prior phases)
- **Outputs it produces** — new files/tables/Meta artifacts
- **Decisions that need explicit sign-off** before writing code
- **Hand-off** — the contract the next phase depends on

When picking up a new session, start by re-reading `PHASE-4-SHIPPED.md` and the v4.0 schema at `src/lib/ads/plan/planDataSchema.js`. Then read the target phase's section here.

---

## Phase 5 — Plan Brief UI (reads v4.0)

### Goal
Replace the existing `PlanBriefView` with a v4.0-aware renderer that shows a user the strategy Blot built: single campaign, 1 or 2 ad sets, economics, cohort reasoning, and the audit trail.

### Inputs it reads
- `campaign_plans.plan_data` where `plan_version === "4.0"`
- Specifically: `campaign`, `ad_sets_v4`, `economics`, `cohort.ad_set_count_decision`, `audit.entries`, `constraint_regime`, `special_ad_categories`, `product`

### Outputs it produces
- Rewritten `src/components/features/home/PlanBriefView/PlanBriefView.jsx` (top-level switch on `plan_version`)
- New sub-components (one file each, 50–80 lines):
  - `PlanBriefHeader.jsx` — campaign name, objective, budget, schedule, Advantage+ state pill
  - `AdSetSummaryCard.jsx` — per ad set: role, targeting, audiences, optimization event, ads-per-ad-set
  - `EconomicsPanel.jsx` — target CPA math + projected weekly conversions, "Show the math" expander
  - `CohortDecisionCard.jsx` — why 1 vs 2 ad sets (reads `cohort.ad_set_count_decision`)
  - `AuditTrailDrawer.jsx` — collapsible list of all audit entries, plain-language explanations
  - `ConstraintBanner.jsx` — renders only when `constraint_regime === "SPECIAL_AD_CATEGORY"`
- Legacy fallback branch: if `plan_version` is missing/not "4.0", render the current legacy layout. Delete in Phase 8 cleanup.

### Decisions that need sign-off
1. **Information density**: is the default collapsed (header + ad set cards, audit/economics hidden behind expanders) or fully expanded? Default is "inevitable, not bolted on" — lean collapsed.
2. **Retention ad set callout**: when count=2, how prominent is the retention framing? One card per ad set, or a "Retention supplement" sub-section under the main prospecting card?
3. **Audit trail visibility**: always-visible drawer, or "Show Blot's reasoning" button at the bottom?

### Hand-off
Phase 8 (push) reads the same fields — no UI/push dependency. This phase only blocks the user-visible "what's the plan" story.

### Known gotchas
- `ad_sets_v4` (not `ad_sets`) holds the new shape. Legacy `ad_sets` is preserved for backward-compat readers. UI must branch on `plan_version`, not on presence of either field.
- `cohort.match_count` is `null` at plan-draft time (Meta match is async). Don't render "0 matches" — render "Matching in progress…" when null.
- SAC regime strips lookalikes. `ConstraintBanner` should explain what was disabled (read the `constraint_regime` audit entry).

---

## Phase 6 — Creative Pipeline

### Goal
Turn a plan into actual ads: angles, hooks, image generation, copy drafts, ready to approve. This is net-new; there's no existing creative flow beyond the uploaded-image path.

### Inputs it reads
- `plan_data.ad_sets_v4[].ads_per_ad_set` — how many distinct ads per ad set to produce
- `plan_data.product` — product image, name, price, margin, landing page
- `plan_data.economics.target_cpa_cents` — sets the creative quality bar (higher CPA → fewer, higher-production ads)
- Brand kit — voice, logo, primary colors
- Past `product_learnings` (Phase 4C) — winning angles from prior campaigns on this product

### Outputs it produces
- New `src/lib/ads/creative/` module:
  - `generateAngles.js` — LLM call producing N angles keyed to product + objective + past learnings
  - `generateHooks.js` — per-angle hook/copy variants
  - `generateImages.js` — Fal.ai orchestrator (existing `services/fal/` already has primitives)
  - `creativeCapacity.js` (already exists in `src/lib/ads/business/`) — gates how many ads to actually produce vs plan
- New table `creative_assets` (schema TBD — needs explicit approval):
  - `id`, `plan_id`, `ad_set_role`, `angle`, `hook`, `headline`, `primary_text`, `cta`, `image_url`, `status` (drafted / approved / rejected / launched)
- `POST /api/plans/[id]/generate-creative` endpoint that fans out LLM + Fal calls
- UI: `CreativeGenerationStatus.jsx` — streaming progress while creatives generate

### Decisions that need sign-off
1. **Angle count**: does Blot always produce N angles (say 5) and pick the best M, or produce exactly `ads_per_ad_set` and trust the deterministic math?
2. **Image diversity**: one image per angle, or N images per angle then select?
3. **Copy variants**: one headline/body per image, or multiple? Implication for `ads_per_ad_set` — the math assumes each ad set holds N unique ads, not N × variants.
4. **User-uploaded images**: do user uploads bypass generation entirely, or get a hook/copy pass?
5. **Schema change**: `creative_assets` is a new table. Approval required per the no-schema-changes rule in CLAUDE.md.

### Hand-off
Phase 7 (approval UX) reads `creative_assets` rows. Phase 8 (push) reads approved creatives and constructs Meta ad creatives.

### Known gotchas
- Fal.ai latency: image gen is 10–30 seconds per image. `ads_per_ad_set` of 25 = 5+ minutes per ad set. The generation endpoint needs to stream progress (Vercel 5-min limit is a real constraint).
- SAC regime: certain copy is disallowed (e.g. "approved for this mortgage"). `generateHooks` must receive `constraint_regime` and pass it into the LLM system prompt.
- Brand voice adherence: Blot has brand kit data but no automated voice check. This phase should add a rough voice-similarity gate or defer to Phase 7 user review.

---

## Phase 7 — Creative Approval UX

### Goal
The user sees the generated creatives in a grid, approves/rejects per creative (or in bulk), requests edits via chat, and reaches a "ready to launch" state.

### Inputs it reads
- `creative_assets` rows for the current plan
- `plan_data.ad_sets_v4` — to group creatives by ad set role

### Outputs it produces
- New `src/components/features/creative/CreativeReviewPanel/` folder:
  - `CreativeReviewPanel.jsx` — grid container, bulk-action toolbar
  - `CreativeCard.jsx` — single creative tile with image + copy + approve/reject controls
  - `CreativeEditChat.jsx` — chat handle per creative for "make the hook punchier" type edits
  - `BulkActionBar.jsx` — select-all / approve-all / reject-all
- New chat tools (extend `blotCampaignTools.js`):
  - `edit_creative` — takes creative_id + user instruction, re-generates copy (or image, if instructed)
  - `approve_all_creatives` — fast path from chat
  - `reject_creative` — with optional reason, triggers re-gen
- `PATCH /api/creative-assets/[id]` — status updates from UI

### Decisions that need sign-off
1. **Bulk approve pattern**: is bulk approve the default (big button) or exception (hidden in menu)? Lean big-button per "Real artists ship" + user's "DFY is product testing" feedback memory.
2. **Edit flow**: does the user edit in-place (click text, type) or always through chat ("make this more urgent")? Chat-first matches the design philosophy.
3. **Regeneration budget**: does each re-gen cost against a per-plan cap (Fal credits)? Need sign-off on "unlimited for now" vs. gated.
4. **Visual review layout**: 3-col grid per ad set? Carousel? Side-by-side A/B? The CEO-review skill should weigh in here before build.

### Hand-off
Phase 8 (push) only launches creatives where `status === "approved"`.

### Known gotchas
- Creatives span two ad sets (prospecting + retention). UI must group visually so users understand why certain creatives go to retention (past-customer-tone messaging, e.g.) vs. prospecting.
- A rejected creative without a replacement blocks push. Phase 8 must verify `approved_count >= ads_per_ad_set` per ad set before allowing push.
- Live creative edits during a running campaign is Phase 9 scope, not Phase 7. Phase 7 is pre-launch only.

---

## Phase 8 — Push to Meta (v4 rewrite)

### Goal
Replace `POST /api/plans/[id]/push` with a path that consumes v4.0 plan_data and creates Meta campaign + ad set + creatives per the new shape. Fixes the known `source_audience_id` bug that strips lookalikes on launch.

### Inputs it reads
- `plan_data` where `plan_version === "4.0"`
  - `campaign.*` → Meta campaign creation payload
  - `ad_sets_v4[].targeting.*` → Meta ad set creation payload (custom_audiences, excluded_custom_audiences, targeting_automation, age_range)
  - `special_ad_categories` → passed through to campaign creation
- `creative_assets` rows with `status === "approved"` → Meta ad creative creation

### Outputs it produces
- Rewritten `src/services/meta/campaigns/push.js` (or parallel `pushV4.js` during the transition)
- New helpers:
  - `buildMetaCampaignPayload.js` — maps `plan_data.campaign` → Meta API shape
  - `buildMetaAdSetPayload.js` — maps `plan_data.ad_sets_v4[i]` → Meta API shape (preserves `custom_audiences`, `excluded_custom_audiences`, `targeting_automation.advantage_audience`)
  - `verifyAdvantagePlusState.js` — reads Meta's campaign after creation, compares `expected_advantage_state` vs actual, logs delta
- One-time backfill script `scripts/backfill-v4-plans.js` — re-runs `prefillPlanFields` for any pre-4.0 plans whose campaign hasn't launched yet (optional; old plans can just stay legacy)

### Decisions that need sign-off
1. **Parallel path vs. in-place rewrite**: push is live code serving current users. Safer to ship `pushV4.js` and route by `plan_version`; delete `push.js` once traffic is 100% v4.
2. **Backfill scope**: migrate all pre-4.0 plans, or leave legacy plans on legacy push? Backfill only pays off if there are many unlaunched pre-4.0 drafts.
3. **Advantage+ state verification**: block push if state doesn't qualify, or launch anyway and log? Probably launch+log — users already chose to launch, the campaign still runs.

### Hand-off
Phase 9 (iteration loop) reads `campaigns` + `plan_data.audit.entries` to score decisions against post-launch outcomes.

### Known gotchas
- Meta API field names must match exactly: `custom_audiences` (not `custom_audience_ids`), `excluded_custom_audiences`, `targeting_automation: { advantage_audience: 1 }`. The v4 shape already uses the right names — just pass them through.
- Custom audience `id` resolution: v4 stores audience IDs directly (Phase 3 wrote them on `customer_list` records). Push reads them from `ad_sets_v4[].targeting.custom_audiences[].id` without another DB hop.
- **The `source_audience_id` bug** (pre-v4): legacy push stripped lookalikes because it resolved audience IDs via a deprecated path. v4 carries IDs in the plan itself — the bug disappears when we route by `plan_version`.
- Meta dev-mode gate: creative creation still blocked until app goes Live. Campaign + ad set creation works. Test against sandbox accounts until Live approval.
- Plan brief UI (Phase 5) may ship before push rewrite. Users can generate v4 plans today — launching them just falls back to the legacy push path, which skips v4 audiences. Flag this clearly in the pre-launch UI.

---

## Phase 9 — Post-Launch Iteration Loop

### Goal
After a campaign launches, Blot monitors performance, detects winners/losers/fatigue, and proposes actions (scale, kill, refresh) with reasoning linked back to the original `plan_data.audit` decisions.

### Inputs it reads
- `campaigns` table (Meta sync runs every 6 hours; see Phase 1F)
- `insights_daily` or equivalent per-ad performance rows
- `plan_data.audit.entries` — compare "what Blot decided" to "what actually happened"
- `plan_data.economics.target_cpa_cents` — the CPA bar; post-launch outcomes get scored against it

### Outputs it produces
- `src/lib/ads/iteration/` module:
  - `detectWinners.js` — statistical significance on per-ad performance
  - `detectFatigue.js` — CTR decay + frequency rise pattern recognition
  - `scoreDecisions.js` — writes `audit_outcomes` rows comparing `expected_cpa_cents` to actual
  - `proposeActions.js` — generates recommendation cards (scale, kill, refresh) with cited audit references
  - `appendJournalEntry.js` — writes an entry to `plan_observation_log` per cron pass (see "Living journal" below)
- New table `audit_outcomes` (needs approval):
  - `audit_entry_id`, `expected_value`, `actual_value`, `delta`, `scored_at`, `confidence`
- New table `plan_observation_log` (needs approval) — Blot's living monitoring journal (see Phase 5 sign-off — Phase 5 ships a "Coming once your campaign launches" hint under the timeline section that promises this surface):
  - `id` (UUID), `plan_id` (FK → campaign_plans), `campaign_id` (FK → campaigns, nullable for pre-launch), `timestamp`, `observation_type` ("cron_metrics" | "phase_change" | "user_action" | "system_detection" | "recommendation_surfaced"), `summary` (text — one-line plain-language entry), `reasoning` (JSONB), `metrics_snapshot` (JSONB), `linked_audit_entry_key` (text, nullable — points back to `plan_data.audit.entries[].key` so the UI can show "Blot decided X on day 0; here's what happened on day 7"), `user_visible` (bool — internal observations stay collapsed by default), `created_at`. Indexed on `(plan_id, timestamp DESC)`.
- Cron job or webhook extension hooking into existing Meta sync to score after each sync pass AND append a `plan_observation_log` entry (one entry per sync pass, even if no new recommendation fires — gives the user proof Blot is still watching).
- UI: recommendation cards in chat (extend existing `ChatRecommendationCard`) with "Blot decided X because Y — here's what happened"
- UI: `CampaignJournalPanel.jsx` on the campaign detail page — reverse-chronological timeline of `plan_observation_log` entries grouped by day. User-visible entries expanded, internal entries collapsed. Each entry that has `linked_audit_entry_key` deep-links to that audit entry in the plan brief's Advanced Details.

### Decisions that need sign-off
1. **Recommendation cadence**: one recommendation per sync pass, or batch daily? Notification fatigue is real — lean daily digest.
2. **Auto-actions**: zero autonomous execution per CLAUDE.md ("Human-in-the-loop"). All recommendations require approval. Restate and do not drift.
3. **Audit scoring visibility**: do users see "Blot's decisions had 67% accuracy" in some summary view, or is that internal-only?
4. **Schema change**: `audit_outcomes` is a new table. Needs approval.

### Hand-off
Feeds back into Phase 4's `product_learnings` application — Phase 9's outcomes become next campaign's priors (applyProductLearnings already reads learnings; Phase 9 writes them).

### Known gotchas
- Statistical significance requires real data — the first ~3 days of a launch produce noise, not signal. `detectWinners` should enforce minimum impressions + conversions per variant before firing.
- Never kill the only remaining live creative in an ad set. Guard in `proposeActions`.
- Fatigue detection needs baseline CTR for this product/audience — first-launch campaigns have no baseline. Use industry benchmark as the baseline for the first campaign.
- The CLAUDE.md notification-safety feedback memory applies here: notifications are pointers, not action buttons. The full context must render in the chat panel before any approval.

---

## Cross-cutting concerns

### Coexistence during the rollout
Until Phase 8 ships and all live campaigns are v4-pushed, the codebase holds both shapes:
- Legacy: `plan_data.ad_sets`, `audience_config`, `campaign_name`, `budget_cents`
- v4: `plan_data.ad_sets_v4`, `campaign`, `economics`, `cohort`, `audit`

`plan_version === "4.0"` is the switch. Every downstream reader (UI, push, iteration) must branch on it until cleanup.

### Cleanup phase (post-Phase 8, pre-Phase 9)
Once 100% of live campaigns are v4:
- Delete legacy `ad_sets` slot from new plans
- Delete `audience_config` shim in `audienceStrategy.js`
- Delete legacy `push.js` path
- Delete legacy `PlanBriefView` branch
- Drop `campaign_name` + `budget_cents` from new writes (keep readers for old rows)

### Testing strategy per phase
- Phase 5: visual regression on `PlanBriefView` with realistic v4 plan_data fixtures. No backend tests needed (pure rendering).
- Phase 6: integration test on `generateAngles` + `generateHooks` with recorded LLM responses (no live LLM in CI).
- Phase 7: Playwright test for the grid → approve → push-eligible flow.
- Phase 8: unit tests on `buildMetaCampaignPayload` + `buildMetaAdSetPayload` with fixture plan_data; integration test against Meta sandbox.
- Phase 9: unit tests on `detectWinners` + `detectFatigue` with fixture insight rows; no live cron in CI.

### Dependencies that need to land before Phase 5
Nothing. Phase 4 shipped the full plan_data contract. Phase 5 can start today.

### Dependencies before Phase 8
- Meta app approved to Live mode (currently blocking creative creation)
- `creative_assets` table migration reviewed (Phase 6 prereq)

## Quick-start prompts for next session

### "Start Phase 5"
> Read `PHASE-4-SHIPPED.md`, `PHASE-5-ONWARD-ROADMAP.md` Phase 5 section, and `src/lib/ads/plan/planDataSchema.js`. The current `PlanBriefView` reads legacy fields; rewrite it to switch on `plan_version === "4.0"` and render the v4 shape. Start with just `PlanBriefHeader` + one `AdSetSummaryCard` to validate the branch logic, then flesh out the rest.

### "Start Phase 8"
> Read `PHASE-4-SHIPPED.md`, the Phase 8 section here, and `src/services/meta/campaigns/push.js`. Ship `pushV4.js` as a parallel path routed by `plan_version`. First unit tests on `buildMetaCampaignPayload` + `buildMetaAdSetPayload` from a fixture, then wire the endpoint.

### "Resume Phase 9 groundwork"
> Phases 5–8 must ship first. If starting Phase 9 groundwork only, read the Phase 9 section + existing `src/lib/ads/learning/` module + `product_learnings` table schema.


