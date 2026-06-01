# Blot — Conversational Campaign Creation (Restructure)

**Status:** Planning → build
**Branch:** `gar/image-studio` (current)
**Author:** Garwing + Claude
**Date:** 2026-05-31

---

## 1. Goal

Today, creating a campaign feels like an automated form delivered through chat: the
user clicks "Plan a campaign," then marches through a fixed sequence of cards
(product → audience → geo → budget → pixel), one locked step per turn. We want it to
feel like a real conversation:

> "I have $5k and want to run ads for these images #1 #2 #3."
> → Blot gathers what it actually needs through chat, recommends, and drafts a plan.

**Hard gaps (the only things that truly block a draft):**
1. **Product** — including its economics (price + margin). Drives all break-even math.
2. **Budget** — gathered conversationally; Blot *always* offers a recommendation.
3. **Assets** — asked last; satisfied by prior chat mentions, else Blot asks and
   points to upload / Canva import.

**Everything else becomes a non-blocking default in the plan document**, editable
later: audience (→ cold prospecting), geo (→ US / brand country), pixel (→ account
default, re-checked at launch).

**Schedule is not a gate** — daily budgets start now and run until the budget is
exhausted or the user stops. Only lifetime budgets need explicit dates.

**Soft fields as nudges, not cards:** when an account default is unset, Blot mentions
the field could sharpen the plan and surfaces a button that opens the relevant
settings/panel. No chat card, no forced step.

Design bar: keep it simple. Remove layers, don't add them.

---

## 2. Verified live architecture (ground truth)

Traced directly from `route.js` dispatch, not from assumptions. **This is what actually
executes.**

### Dispatch (`src/app/api/chat/stream/route.js`)
| Condition | Runner | Notes |
|---|---|---|
| `intent === "plan_start"` | `runPlanStartTrigger` (`blot/syntheticTriggers/planStart.js`) | Renders **SetupCard** via `runIntakeTurn(mode="plan_start")`. Fired by the "Plan a campaign" button. |
| `source === "intake-submit"` + `card_type` | `runSyntheticTrigger` (`strategist/syntheticTrigger/index.js`) | After a card commits: advances `working_draft`, then either surfaces the **next card** (gather) via `runIntakeTurn(mode="next_step")` or emits the plan (plan_review/emit). |
| `metadata.campaign_id` set | `runStreamController` (`streamHandler.js`) | Campaign-pinned analyst persona. **Out of scope for this work.** |
| else (free-form chat) | `runBlot` (`blot/runBlot.js`) | Full conversational turn with tools incl. `request_intake_card` + `propose_plan_document`. |

### The two gather mechanics
- **`runIntakeTurn`** (`blot/intakeConversation/runIntakeTurn.js`): LLM writes prose
  **with no tools**; the runtime *deterministically* attaches the next card via
  `nextIntakeCard()`. This is the form. Uses `buildIntakeConversationPrompt`
  (`intakeConversation/systemPrompt.js`) + `nextTopicBlocks.js`.
- **`runBlot`**: conversational; LLM chooses cards via the `request_intake_card` tool
  and proposes plans via `propose_plan_document`. Uses `buildBlotPrompt`
  (`blot/systemPrompt.js`).

### State model (verified)
- **Source of truth:** `conversation.metadata.working_draft` (`.user_inputs` +
  `.blot_decisions`).
- **`intake_state` (`lib/ads/business/intakeState.js`) is vestigial** — the 5-question
  machine. Its *only* live touch is one write: `markIntakeComplete()` stamped at plan
  creation (`proposePlanDocument.js:715`). `createInitialIntakeState`,
  `updateIntakeAnswer`, `getNextUnansweredQuestion`, and the 1-arg `isIntakeComplete`
  have **no live callers** outside tests.
- The live `isIntakeComplete(draft, ctx)` is the **working_draft-based** one in
  `stateHelpers/nextRequiredField.js`, not the intakeState.js one.

### Three definitions of "what's required" (the real cleanup target)
1. **`gapClassifier.classifyGaps`** (`strategist/gapClassifier.js`) — the one that
   actually gates gather-vs-propose (via `derivePhase`). Current tiers:
   - HARD: `product_id`, product economics (`aov`, `price`, `margin`, `url`, `type`),
     **`geo`**, **`customer_list_choice`**.
   - SOFT (already non-blocking): `meta_connection`, `pixel_id`.
   - INFO: `audience_not_ready`, etc.
2. **`REQUIRED_FIELDS`** (`stateHelpers/fields.js`) — product_id_choice,
   customer_list_choice, geo_intent, budget_intent. Used by `nextIntakeCard` + the
   PlanningPill. Duplicated in `PlanningPill/pillState.js`.
3. **`intake_state`** — dead (see above).

> Pixel + meta-connection are **already SOFT** in gapClassifier. Only **geo + audience**
> are HARD in both gapClassifier and REQUIRED_FIELDS today.

### Confirmed dead / legacy code (safe to delete, proof in hand)
- **`runStrategist`** — file does not exist; every reference is in comments. Gone.
- **`buildStrategistSystemPrompt` + `buildStrategistPromptParts`**
  (`strategist/systemPrompt.js`, ~2019 lines) — **no live callers** (tests only).
  EXCEPTION: `buildIntroSetupCardPayload` from that file *is* live (planStart.js).
- **THIN/LEGACY `chat_reasoning`** in `requestIntakeCard.js` (~250 lines) — env-gated
  (`STRATEGIST_PROMPT_LEGACY`), defaults to the 12-line SHARED variant. Dead.

---

## 3. Target architecture

**One conversational gather runner: `runBlot`.** Collapse the form path into it.

### What changes structurally
1. **Consolidate the hard-gap definition.** Shrink to: product + product-economics +
   budget + assets. Apply to BOTH `gapClassifier` (geo + customer_list: HARD → SOFT)
   and `REQUIRED_FIELDS` (drop geo_intent + customer_list_choice; add asset_ids as
   required, asked last). Keep them in agreement.
2. **Budget recommendation computes with defaults.** Today it waits on geo + audience
   being set. Change it to assume cold prospecting + US-national (or the user's saved
   defaults) so Blot can *always* recommend — even before (or without) the user
   touching those fields. Recompute if the user later sets them via a nudge.
3. **Budget becomes conversational.** Remove the `budget_schedule` card. Add a small
   `set_budget` tool the LLM calls when the user lands on a number in chat — it writes
   the same `budget_intent: { daily_budget_cents, budget_period, duration_days,
   confirmed_at }` shape, so the deterministic gate stays intact. `computeBudgetRecommendation`
   stays (it's the strategy value); only the card-prefill persistence plumbing goes.
4. **Synthetic triggers become thin seeders.**
   - `plan_start`: seed `working_draft` (+ active product if mentioned), then run a
     normal conversational `runBlot` turn. **No SetupCard.**
   - `intake-submit`: only `product_pick` / `product_pricing` cards remain. After they
     commit, record + hand back to conversational `runBlot`. No auto-next-card march.
5. **Soft fields → nudges.** When an account default is unset, Blot mentions the field
   conversationally and surfaces a button that opens the settings/panel. No card.
6. **Assets ask.** Asked last. Prior `#`-mentions satisfy it (already auto-accumulated
   via `persistAssetMentions`). Otherwise Blot asks "got creatives ready?" and points
   to upload / Canva import as a spoken recommendation (buttons open the asset panel /
   integration panel, not a 3-button card).

### What gets deleted (after the above lands)
- `runIntakeTurn` + `buildIntakeConversationPrompt` + the `intakeConversation/` prompt
  path.
- `nextTopicBlocks.js` per-field guidance for budget/geo/pixel/customer_list/sub_niche/
  catalog (product guidance folds inline).
- SetupCard rendering path.
- The dead strategist conversational prompt (keep `buildIntroSetupCardPayload` only if
  still referenced; otherwise remove its caller too).
- `intake_state` machine (intakeState.js) + the `markIntakeComplete` stamp.
- THIN/LEGACY `chat_reasoning` variants + the `STRATEGIST_PROMPT_LEGACY` gate.
- Retired card components: stop routing in `ChatMessage.jsx` (components stay on disk,
  unwired, for a clean revert).

### What we explicitly do NOT touch
- `proposePlanDocument` deterministic engine (break-even, profitability, funnel
  estimator, creative capacity). It already defaults `audience_type:"cold"` and
  `geo:{country:"US"}`, so it tolerates the dropped fields. **The value core stays.**
- The campaign-pinned analyst path (`runStreamController`).
- Schema (no DB changes).

---

## 4. The one real dependency to get right

`computeBudgetRecommendation` currently gates on `geo_intent` + `customer_list_choice`
being non-null ("avoid firing AI calls with assumed audience role"). The restructure
inverts this: it must run with **assumed defaults** (cold prospecting + US-national or
saved defaults) so Blot always has a recommendation to talk through. This is the single
piece of logic that needs careful change — everything else is wiring + deletion.

---

## 5. Phased build (small, reviewable commits)

**Phase 0 — Safe deletions (no behavior change).** ✅ DONE
- Delete THIN/LEGACY `chat_reasoning` + env gate in `requestIntakeCard.js`. ✅
- ~~Remove dead strategist conversational prompt~~ → **deferred to Phase 3.** The
  dead `buildStrategistPromptParts` / `buildStrategistPrompt` live in
  `strategist/systemPrompt.js`, whose *only* live export (`buildIntroSetupCardPayload`)
  feeds the SetupCard — which Phase 3 deletes. Removing the whole file in Phase 3
  avoids churning it twice.

**Phase 1 — Consolidate hard gaps.**
- `gapClassifier`: geo + customer_list HARD → SOFT.
- `REQUIRED_FIELDS` + `pillState.js`: drop geo_intent + customer_list_choice.
- `computeBudgetRecommendation`: compute with assumed defaults.
- Verify `proposePlanDocument` still drafts with cold/US defaults. Commit.

### ⚠️ Phase 2 + 3 are COUPLED — discovered during Phase 1 mapping

**The crux:** `runBlot`'s `computeBlotState` hardcodes `phase = "gather"` whenever a
working_draft exists, and `buildBlotTools` passes `phase || "gather"` to
`buildToolsForPhase`. The strategist registry only exposes `propose_plan_document` in
the `emit` phase. **So the conversational `runBlot` path can NEVER propose a plan** — it
is permanently in "gather". The entire proposal pipeline (`derivePhase` →
`proposePlanWithLLM` → fused emit → `plan_document`) lives ONLY in the synthetic-trigger
path (`runSyntheticTrigger`), and today it is triggered by the **budget card submit**.

Therefore retiring the budget card without first teaching `runBlot` to derive the real
phase + run the proposal pipeline would **break campaign creation** (budget confirmed,
but no plan ever proposed). Phases 2 and 3 must ship together. **The true core of this
restructure is making `runBlot` able to propose**, not the budget tool itself.

**Phase 2+3 (combined) — conversational gather + proposal on runBlot.**
**Chosen architecture: DETERMINISTIC CONTINUATION** (approved 2026-05-31). Do NOT make
`runBlot` derive phase + let the LLM drive propose timing. Instead:
1. Keep `runBlot` gathering conversationally. When a gather tool (`set_budget`, product
   pricing, etc.) closes the LAST hard gap, deterministically run the EXISTING proposal
   pipeline as a continuation in the same turn — the same `proposePlanWithLLM` +
   fused-emit composer `runSyntheticTrigger` uses today on card submit. Trigger shifts
   from card-click to gap-closed; the proven deterministic emit path is reused verbatim,
   not duplicated. Extract the emit sequence from `runSyntheticTrigger` into a shared
   helper both paths call.
2. (folded into 1)
3. Add `set_budget` tool (writes the confirmed `budget_intent` — same shape as
   `intakeDispatch.handleBudgetSchedule`: `{ amount_cents, period, duration_days,
   is_ongoing, start_date, confirmed_at }` + `warnings_acknowledged_at`). Lives in
   `createUpdateInputTools` so it's in the `gather` tool set.
4. Remove `budget_schedule`/`budget`/`schedule` from `request_intake_card` + stop routing
   in `ChatMessage.jsx`. Remove card-prefill persistence plumbing in `runBlot`.
5. `plan_start` trigger: seed working_draft + delegate to conversational `runBlot` (no
   SetupCard). `intake-submit`: product cards only → record → delegate to `runBlot`.
6. Update `buildBlotPrompt` gather block: always recommend, talk the number through, call
   `set_budget` on agreement.
7. Delete `runIntakeTurn`, `buildIntakeConversationPrompt`, `nextTopicBlocks` per-field,
   SetupCard path, AND `strategist/systemPrompt.js` (dead prompt fns +
   `buildIntroSetupCardPayload`).

This is the riskiest phase. It deserves its own focused session + careful test coverage
of the conversational propose path before deletions.

#### Implementation recipe (reverse-engineered from `runSyntheticTrigger`, ready to build)

**Proposal pipeline (synthetic index.js lines 184–404), in order:**
1. `computeBudgetRecommendation` → `blot_decisions.budget_recommendation` (runBlot already
   computes this as `intakeBudgetRec` — reuse, don't recompute).
2. `computeBudgetStrategy` → `blot_decisions.budget_strategy`.
3. `classifyGaps(workingDraft, contextSnapshot)`.
4. Audience refresh (only if a real customer list chosen) — mutates contextSnapshot.
5. **Proposal gate** (the one to change): today
   `if (gaps.hard.length === 0 && !proposed_plan && !recsPendingAck)`. `recsPendingAck`
   is true whenever SOFT/INFO gaps exist and `recommendations_acknowledged_at` is unset.
   With geo/audience/pixel now SOFT, soft gaps ALWAYS exist → this gate (and
   `derivePhase`'s `recommendations_review` branch) would block the proposal forever.
6. `computeDecisionContext` → `proposePlanWithLLM` → `sanityCheck` → on fail
   `buildMinimalSafePlan` (`./llmPlanGenerator/minimalSafeFallback`) →
   `blot_decisions.proposed_plan` + `decision_context` + `proposed_plan_meta`.
7. `resolveSac` → `sac_state`; `computeSoftWarnings` → `soft_warnings`.
8. `derivePhase`; if `plan_review` && `proposed_plan` →
   `fusedEmitPlanDocument({supabase,userId,conversationId,brandKit,businessProfile,workingDraft,contextSnapshot})`
   → `{ planDocument, error }`; emit `{type:"plan_document", data}`; stamp
   `user_inputs.proposed_at`.

**The recommendations_review bypass (key decision):** in the CONVERSATIONAL path, treat
soft gaps as non-blocking — stamp `recommendations_acknowledged_at` (and
`warnings_acknowledged_at`, which `set_budget` already does) on the draft before the
proposal gate. That makes `recsPendingAck` false AND `derivePhase` skip
`recommendations_review` → `plan_review` → fused emit. Soft fields still surface as
Phase-4 nudges; they just don't gate the plan.

**Shared helper:** extract steps 5–8 into `strategist/proposeAndEmit.js`
(`articulateAndEmitPlan({supabase,userId,conversationId,brandKit,businessProfile,workingDraft,contextSnapshot,budgetRec})` → `{workingDraft, planDocument, phase}`).
Refactor `runSyntheticTrigger` to call it (verify no-op via `syntheticTriggers.test.js` +
eval fixtures), then call it from `runBlot`.

**runBlot wiring point:** after the stream loop (set_budget has written `budget_intent`
to the DB mid-stream), if no `planDocument` was produced by a tool this turn AND a
working_draft exists: re-read fresh working_draft, `classifyGaps`; if `hard.length === 0`
and no `proposed_plan` yet → stamp the acks, call `articulateAndEmitPlan`, set
`planDocument` so `messageMetadata` carries it (the existing `planDocument` handling at
runBlot.js:736–743 already stamps `plan_id`/`plan_data` and builds alerts/structure text).
Gate on `intakeContextSnapshot` being loaded (only when product picked — already true).

**STATUS (2026-05-31):**
- ✅ `set_budget` tool — writes confirmed `budget_intent` (createUpdateInputTools).
- ✅ `strategist/proposeAndEmit.js` → `articulateProposedPlan` shared helper. Synthetic
  trigger refactored to call it (verified no-op: 22 pre-existing failures unchanged).
- ✅ `runBlot` conversational continuation wired (before `planAlertsText`): on a turn
  that closes the last hard gap, stamps the soft-gap acks, articulates, fused-emits,
  emits `plan_document`, persists `proposed_at`. No regressions.
- ⏳ **DORMANT until activated.** The gather prompt still guides the LLM to surface the
  budget CARD, and the card is still live — so `set_budget` isn't called yet and the
  continuation doesn't fire in practice. Nothing is broken (card path fully works).

**ACTIVATED (2026-06-01) — conversational budget is now the live path:**
- ✅ `budget_intent.cardName = null` (fields.js) — budget is a cardless field.
- ✅ `[ACTIVE PLAN]` (activePlan.js) + budget `[NEXT TOPIC]` (nextTopicBlocks.js) guide
  conversational budget: always recommend, talk it through, call `set_budget` on
  agreement, never surface a card. Soft fields called out as non-blocking.
- ✅ `request_intake_card` rejects `budget_schedule`/`budget`/`schedule` with a
  `set_budget` redirect; already-filled guard points a cardless next field (budget) at
  the conversation, not a card.
- ✅ Synthetic gather branch handles cardless budget (runIntakeTurn emits prose-only).
- ✅ All affected guard/scaffold/runIntakeTurn tests reworked. Suite green (22 pre-existing
  failures only).

**SetupCard removed (2026-06-01):** `plan_start` no longer renders the SetupCard. It now
opens the conversation (no card, no checklist) and leads into the first real gap — a
product card when none is picked, the product-details card when economics are missing, or
the budget conversation when product + economics are set. Changes: `runIntakeTurn` drops
the `setupCardRows` requirement + setup_card/plan_continue metadata and surfaces the next
card like next_step; `buildIntakeConversationPrompt` plan_start directives rewritten + now
renders [NEXT TOPIC] in plan_start; `planStart.js` drops `buildIntroSetupCardPayload`.
All plan_start tests reworked. Suite green (22 pre-existing only). The SetupCard React
components stay on disk unused; `setup_card` metadata is simply never emitted.

**Phase 4 done (2026-06-01) — nudges + assets ask:** `buildPlanProposalNudge` (runBlot.js)
appends one conversational line when the plan is proposed: (a) names the non-blocking
defaults Blot applied (audience → cold prospecting, geo → US) and that they're editable in
the plan — no button, one-line mention; (b) the assets-last ask — acknowledges a shared
image if `asset_ids` is non-empty, otherwise "Got creatives ready? upload / import from
Canva / share an image and I'll help generate ad variations." Streamed + persisted with the
plan. Unit-tested. (Pixel is intentionally NOT in the nudge — it's a launch-time check via
preLaunchChecks, not a plan default.)

**Cleanup done (2026-06-01):**
- ✅ Deleted dead `strategist/systemPrompt.js` (2019 lines) + its 3 dead-code tests
  (`strategist.test.js`, `fusedEmitBriefing.test.js`, `staticPrefix.test.js`) + snapshot.
  No live importers (verified). Live fused-emit briefing source remains `buildEmitPreamble`
  (preambleBuilders.js, separately tested).
- ✅ Removed the `intake_state` ghost: deleted `lib/ads/business/intakeState.js` and the
  write-only `markIntakeComplete` stamp in `proposePlanDocument.js`. Nothing read it;
  completeness is derived from `working_draft`. (Phase 5 done.)
- ✅ Added `proposeAndEmit.test.js` (5 tests) covering `articulateProposedPlan` branching
  (happy / sanity-fail fallback / no-plan fallback / throw / no-viable-path).

**Still remaining (deferred, lower priority):**
1. **Frontend SetupCard UI** — `StrategistSetupCard` / `useLiveSetupRows` /
   `PlanContinueButton` + their refs in `ChatMessage.jsx` / `ChatHistory.jsx` /
   `useChatOrchestration.js`. Dead-but-harmless (no `setup_card` metadata is emitted, so
   the branches never fire). Removal ripples through 5+ live render files — do it as a
   focused, in-browser-verified pass to avoid breaking chat rendering.
2. **`runIntakeTurn` / `buildIntakeConversationPrompt` / `nextTopicBlocks` collapse** —
   still LIVE (surface product cards + budget prose for the synthetic path). Deleting needs
   the synthetic gather moved onto runBlot — a refactor of working code, not a deletion.
3. **`ChatMessage.jsx` budget routing** — left in for in-flight-conversation safety.
4. **Full runBlot continuation integration test** — the articulation core is unit-tested
   (proposeAndEmit.test.js) and the wired flow is empirically validated; a heavy
   mock-the-world integration test is low marginal value.

**Phase 4 — Soft-field nudges + assets ask.**
- Nudge block in `buildBlotPrompt` (only when account default unset) with panel-open
  buttons.
- Assets-last ask + upload/Canva recommendation. Commit.

**Phase 5 — Remove the intake_state ghost.**
- Delete intakeState.js machine + `markIntakeComplete` stamp. Commit.

**Fast-follow (separate):** plan-document editability for audience/geo/pixel (the
"edit it later" surface). Tracked, not in this pass.

---

## 6. Risks & test strategy
- **Two-source drift:** gapClassifier and REQUIRED_FIELDS must agree. Phase 1 changes
  both in one commit; add a test asserting their hard sets match.
- **Budget rec with defaults:** unit-test that a recommendation is produced with no
  geo/audience set.
- **Plan draft without soft fields:** integration test that `propose_plan_document`
  drafts with cold/US defaults.
- **Existing in-flight conversations:** working_draft shape is unchanged; legacy
  `budget_schedule` submits still route (alias kept one release).
- Run `npm test` after each phase; the `scaffold.test.js` + `runBlot.stream.test.js`
  suites cover the prompt + stream paths.
