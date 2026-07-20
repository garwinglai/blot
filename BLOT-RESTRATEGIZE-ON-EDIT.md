# BLOT-RESTRATEGIZE-ON-EDIT

**Status:** Planned (not started)
**Owner:** Garwing
**Created:** 2026-07-18

## Problem

When a user edits a generated plan (manually or via chat), Blot does not re-reason
about the plan. It runs a hardcoded deterministic recompute that is **silent, partial,
degraded, and inconsistent**:

- Trigger is a field→flags map, `REGEN_RULES` in
  `src/lib/ads/business/applyPlanEdit.js:33-49`. Budget → recompute "structure";
  region / optimization_event → refresh `decision_whys` prose only, structure frozen.
- When structure *does* regen, `buildSalesPlan` is called with `cohort: null` and
  generic brand defaults (`src/lib/ads/draft/buildCampaignStructure.js:60-75`) — so
  cohort/retention decisions can't re-evaluate.
- Nothing is surfaced to chat. `CascadeWarning`
  (`src/components/features/chat/PlanEditApprovalCard/CascadeWarning.jsx`) shows static
  severity labels, not a re-strategized diff.

Result: lower the budget and the plan may keep 2 ad sets and the same ad count even
though the strategist would have chosen fewer.

## Goal

Make the edit path share the same strategist as initial generation. When a user changes
a strategically-loaded field, Blot re-reasons about the whole plan with the edit as a new
constraint, produces a **reasoned diff** of recommended follow-on changes, and surfaces it:

- **Manual edit → suggest only.** Blot mutates only the field the user touched, then posts
  a chat message describing what it would change and why. Nothing else changes until the
  user asks. (Decision: never auto-apply.)
- **Chat-requested edit → bundle + approve.** Blot re-reasons, then bundles the original
  edit + all follow-on changes into ONE approval card the user approves at once.
- **If no follow-on changes are needed, say nothing / change nothing.** The plan was
  already sound.

## Decisions (locked)

1. **Suggest only, never auto-apply** on manual edits. Blot touches only the user's field;
   everything else is a suggestion.
2. **LLM strategist re-reasons** the diff (not deterministic recompute). Feed the full plan
   + edit constraint to the strategist; it returns a reasoned diff. Aligns with the
   LLM-Decides sweep (`project_llm_decides_sweep`) and Surface-the-LLM
   (`feedback_surface_the_llm`).
3. **Guardrail-warning, not hard block** (`feedback_no_hard_blocks`). If the rethink finds
   the plan unsound (e.g. budget below learning-phase floor), warn on the card; user decides.

## Scope: which edits trigger a rethink

Only high/medium strategic-impact fields. Cosmetic fields skip the rethink entirely.

**High impact (rethink):** budget, objective, duration, AOV, margin, audience type,
optimization event, region, test_angles, test_ads, add_ad_set.

**Medium impact (rethink):** target CPA/ROAS, per-ad-set budget (ABO), destination
(form vs website), customer list / custom audiences, spend cap.

**No rethink (cosmetic):** campaign name, ad-set rename, tracking params, pixel/page
identity, languages, dayparting, attribution window, placements, creative copy/asset fields.

The scope list replaces the ad-hoc `REGEN_RULES` map with an explicit
`EDIT_TRIGGERS_RESTRATEGY` set.

## Architecture

Three layers, mirroring the plan generation pipeline (facts → LLM decides → faithful
translator → HITL):

1. **`restrategizeOnEdit({ plan, edit })`** — new server module. Assembles the FULL real
   inputs (cohort metrics, brand, economics, live ad-set state — not the null path),
   builds the constraint ("user set budget to $X"), and calls the strategist LLM. Returns a
   structured diff: `[{ field, from, to, reason }]` + optional `warnings[]`. No numbers the
   LLM can't ground; guardrails validate the diff after (learning-phase floor, budget floors).
2. **Faithful translator** — maps the accepted diff back into a `PATCH /api/plans/[id]`
   payload using existing `applyPlanEdit` transforms. The LLM decides *what* changes; the
   translator applies it exactly, fail-loud on unknown fields.
3. **HITL surface**:
   - Manual: async rethink after the field PATCH commits → chat suggestion message.
   - Chat: rethink runs inside the tool call → bundled `PlanEditApprovalCard` with the
     original edit + follow-on diff. Extend `CascadeWarning` to render the real diff and
     reasons instead of static labels.

## Build slices

- **Slice 1 — Real-input strategist entry. ✅ SHIPPED 2026-07-18.** `restrategizeOnEdit`
  re-runs `runAdaptiveStrategist` with REAL inputs (cohort/brand/economics via
  `loadStrategistContext` + the original `working_draft` from
  `conversations.metadata.working_draft`, reached through `campaign_plans.conversation_id`) —
  not the degraded `cohort:null` path. Returns a reasoned diff
  `[{ field, from, to, reason }]` (ad_set_count / ad_count / optimization_event), reasons
  pulled from `structure.audit.entries` with `choice.bet` fallback. Wired into
  `PATCH /api/plans/[id]` behind `RESTRATEGIZE_ON_EDIT_ENABLED` (default OFF — logs only,
  no latency in prod, non-fatal). Files: `src/lib/ads/business/restrategizeOnEdit.js`,
  `restrategizeDiff.js` (pure guard/sync/diff), `__tests__/restrategizeDiff.test.js` (7 tests).
  NOT YET DONE: the old `REGEN_RULES` structure recompute still runs — Slice 4 removes it once
  the diff is surfaced and trusted.
- **Slice 2 — Chat-edit bundling. ✅ SHIPPED 2026-07-18 (surface).** `propose_plan_edit`
  (`src/lib/ai/shared/proposePlanEdit.js`) applies the proposed changes in memory
  (`buildPlanEditPayload` + `deepMergePlanData`), runs `restrategizeOnEdit`, and attaches
  `payload.rethink = { suggestions, bet }` to the pending_action. `CascadeWarning.jsx` gained
  a "Blot also recommends" block rendering each `{ field, from, to, reason }` (event names
  prettified). Gated behind `RESTRATEGIZE_ON_EDIT_ENABLED`, non-fatal. The tool context
  (`runBlot.js:466`) already carries supabase/userId/conversationId.
- **Slice 2b — Follow-ons approvable. ✅ SHIPPED 2026-07-18.** Each suggestion carries an
  `apply` spec (`rethinkSuggestionToApply` in `restrategizeDiff.js`): optimization_event →
  `optimization_event`, ad_count → `test_ads`, ad_set_count DECREASE → new `set_ad_set_count`
  semantic field (`buildSetAdSetCount` drops the trailing/retention set + rebalances, reduction-only;
  wired into `applyPlanEdit` SEMANTIC_FIELDS + REGEN + the structure-strip guard so a bundled
  budget edit can't rebuild the sets from scratch). ad_set_count GROWTH stays advisory (`apply: null`
  — needs its own ads via add_ad_set). The card (`PlanEditApprovalCard` + `CascadeWarning`) renders a
  checkbox per applyable recommendation (default on); Apply sends user changes + checked
  recommendations through the same PATCH, animating/persisting the user's own rows. Tests: 12 diff +
  4 new transform cases (53 total pass).
- **Slice 3 — Manual-edit suggestion. ✅ SHIPPED 2026-07-18.** After a manual strategic
  edit, `PATCH /api/plans/[id]` runs `restrategizeOnEdit` and, if the plan should shift,
  inserts a Blot chat "mention" (`formatRethinkMention`, analyst voice, no card) into the
  plan's conversation. Suggest-only — the user then asks Blot to apply (routes through the
  Slice 2/2b card). Delivery: PATCH returns `rethink_mention`, `usePlan.updatePlan` dispatches
  `blot:chat-message-added`, `useChat` refetches (chat is SWR focus-only, no realtime — same
  pattern as background creative gen). Chat-origin edits pass `edit_source: "chat"` and are
  skipped (already showed the card). `set_ad_set_count` added to `propose_plan_edit`
  ALLOWED_FIELDS + card label so "apply your recommendation" closes the loop. Diff baseline
  switched to `afterPlanData` so a mention never re-suggests what the (still-present) degraded
  regen already did. Behind `RESTRATEGIZE_ON_EDIT_ENABLED`, non-fatal. Test: `rethinkMention.test.js`.
  Note: manual-edit rethink runs synchronously in PATCH (adds an LLM call to the save) — fine
  behind the flag; debounce/async is a productionization follow-up.
- **Slice 4 — Remove degraded regen + guardrail warnings. ✅ SHIPPED 2026-07-18.**
  `shouldSkipDegradedStructureRegen` (in `restrategizeDiff.js`) gates the degraded
  (`cohort:null`) structure recompute in the PATCH route: when the flag is on it's SKIPPED for
  every strategic edit EXCEPT an objective change (which still needs a deterministic rebuild to
  stay pushable — `buildObjectiveUpdate` only rewrites the objective field, never the ad-set
  shape/event). So budget/audience edits no longer silently rebuild the structure; the rethink
  suggests instead. Guardrail (no hard block): `computeRethinkWarnings` runs
  `learningPhaseViabilityCheck` against the strategist's recommended ad-set count at the edited
  budget and returns a soundness warning ("won't clear the learning phase") when risk != healthy.
  Warnings ride `rethink.warnings` → rendered in `CascadeWarning` ("Heads up") on the card and
  appended to the manual-edit mention; the mention/card now fire on warnings-only too (no
  suggestions needed). Tests: gate helper (3) + mention warnings (2). Full suite 3038 pass.

## Status: COMPLETE

All four user-facing behaviors are live. The `RESTRATEGIZE_ON_EDIT_ENABLED` flag referenced in
the slice notes below was RETIRED 2026-07-20 — this is the default and only path:
- Manual edit → Blot posts a chat mention of the follow-ons + any soundness warning.
- Chat-asked edit → follow-ons + warnings bundled onto one approval card, approvable together.
- No changes needed → nothing surfaced (plan was sound).
- The degraded `cohort:null` structure recompute no longer runs (except objective changes).

Productionization follow-ups (not blockers): debounce/async the manual-edit rethink so the
LLM call doesn't sit on the save; consider replacing the objective-change deterministic rebuild
with the real strategist structure too.

## Open questions

- Latency: manual-edit rethink is an extra LLM call per high-impact edit. Debounce? Only
  fire on blur / explicit save, not per keystroke.
- Do multiple rapid manual edits coalesce into one rethink, or one per edit?
- Approval-reset interaction: today `planRequiresReapproval` resets to draft on material
  edits (`src/app/api/plans/[id]/route.js:240-248`). The follow-on diff should ride the same
  reset, not trigger a second one.

## Key files

- `src/lib/ads/business/applyPlanEdit.js` — REGEN_RULES (to replace), semantic transforms.
- `src/app/api/plans/[id]/route.js` — PATCH handler, regenerate logic, reapproval reset.
- `src/lib/ads/draft/buildCampaignStructure.js` — the degraded null-input regen to fix.
- `src/lib/ads/plan/buildSalesPlan.js` — real strategist the edit path should reuse.
- `src/lib/ai/shared/proposePlanEdit.js` — chat edit tool.
- `src/components/features/chat/PlanEditApprovalCard/CascadeWarning.jsx` — diff surface.
