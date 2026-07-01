# BLOT — Analysis Continuity & Executable Recommendations

Source of truth for the analyst-continuity build. Written 2026-06-24 (branch `gar/adaptive-strategist`).
Read [project_analysis_continuity], [project_analyzer_llm_first], [feedback_surface_the_llm] first.

## The one loop that matters

> A user clicks **Next** on a recommendation → talks to Blot → goes through with it →
> the campaign gets better → next time Blot **remembers** it worked.

Today that loop closes for **zero** levers: budget moves throw at runtime (`proposed_value`
is always `{}`), `refresh_creative` is a stub, the report cards execute nothing (Next only
opens chat), and the continuity tables read back nothing (`product_learnings`/`ad_outcomes`
are empty). We prove the loop on ONE lever end-to-end before widening.

## Strategy (agreed)

Build the **contract wide, the muscle deep on one thing.** Don't wrap the whole Meta API or
revive cross-campaign learning before one recommendation works end to end and is dogfooded.

The moat is not lever count (an agency pulls them too). In priority order:
1. **Right + safe** — honors Meta best practice, never does something dumb.
2. **Explained better than an account manager** — the Next / Ask-Blot conversation is genuinely consultative.
3. **Remembered** — "I told you to cut Ad 2 Tuesday, you did, CPA dropped 30%." The agency-killer.
4. Lever breadth — last; accretes behind real usage.

## Spine scope (this build)

1. **Action registry** — single source of truth: every lever's level, execution class,
   executability, best-practice metadata, params, executor, confirm-probe. The analyzer and
   guard both read it. Wide contract; only v1 levers get real executors.
2. **Minimal continuity ledger** — read back the last N `campaign_health_scores` snapshots
   into the next analysis, and resolve the prior recommendation by detecting Meta state.
   **Schema-free** (history already accumulates; outcome rides `signal_data`/`executed_at`).
3. **Budget-scaling vertical (the proof)** — `scale_budget`/`reduce_budget` all the way:
   `proposed_value` magnitude fix → chat-consent execution → ≤20% guard + CBO gate → Meta
   read-back confirm → outcome capture. Lights up every layer.
4. **Ask-Blot context fix** — feed the persisted fact sheet + the specific recommendation
   into the pinned chat so the conversation is not a blind gate.

### Why budget scaling is the proof lever
Signature media-buyer move (high delight), executable today via `updateCampaign` (read-back
verified), and it exercises the entire stack: magnitude fix, the 20%/learning-reset
best-practice clamp, CBO-vs-ABO gating, the cadence check (needs the ledger), chat-consent,
Meta confirm, and outcome capture. Pause is safe but low-value; creative refresh is the
hardest. Budget is the right place to validate.

## Deferred (the "resolve everything we discussed" phase after the spine)
- Stateful info-checks (advisories with id/status/satisfied_at) + the info-card "Next" loop.
- Not-now confirmation modal (Remove-with-reason / Ask Blot).
- The full lever executors (creative refresh, new audience/angle, consolidate, spend-cap write,
  opt-event/bid wrappers) — wrapped lazily as Blot starts recommending them.
- Snapshot-history dropdown UI (ship small; history's real value is feeding the LLM).
- Cross-campaign per-product learning revival (`product_learnings`/`ad_outcomes`).

## Schema posture
The spine is **zero-schema-change**: the `lifecycle_actions.action_type` CHECK already admits
the full lever vocabulary; `proposed_value`, `executed_at`, `signal_data` already exist;
`campaign_health_scores` is append-only and already accumulating (~22 rows/campaign). The
deferred phase (stateful info-checks + a clean outcome ledger) is where SQL comes in — provided
then, not now.

## Verified ground truth (from the audit)
- Execution path `PATCH /api/lifecycle-actions` (status=approved) → `runLifecycleAction` is
  wired and works for `kill_ad`/`kill_adset` only; `scale/reduce/promote` throw on empty
  `proposed_value`; `refresh_creative` is a stub. The report's Next button reaches NONE of it.
- `is_cbo` is already computed (`gatherFacts.js:473`) and the CBO no-reallocate rule is already
  in the policy prompt (`metaBestPractices.js:36`) — but prompt-only; guard must enforce it.
- Meta API DOES allow editing opt-event/bid/targeting (learning resets) and writing account
  `spend_cap` — those are wrapper gaps, not API limits. ABO↔CBO toggle and creative swap are
  genuine API hard-limits (rebuild a new entity).

## Best-practice conformance (the safety model)
Three layers, one source (the registry):
- **L1 Knowledge** — `metaBestPractices.js` (cited, dated, living) teaches the LLM the do/don'ts
  per lever. Expanded to cover every registry lever.
- **L2 Guard** — `guard.js` deterministically enforces the 0%-miss rules: clamp scale ≤20%,
  drop reallocate on CBO, no kill/scale in learning, no spend-up on unconfirmed profit, cadence.
- **L3 Research-when-unsure** — reuse `researchBenchmarkBands`/`benchmarkCache`/`webSearch` to
  keep the living policy current (policy-maintenance step, not an inline per-turn tool call).

## Two execution systems (reconciled 2026-06-24 — KEY FINDING)
Tracing up/down found the budget execution muscle is ALREADY BUILT, on the chat side:

- **System 1 (chat ApprovalCard) — sophisticated, works.** Pinned chat → `scale_budget` tool
  (`agents/analyst/tools/scaleBudget.js`) → `CampaignActionApprovalCard` → `POST
  /api/campaign-actions/execute` (executes `scale` via `updateCampaign`/`updateAdSet`, logs
  `scaling_history` with baseline CPA + previous budget). Carries the 20%/50%/cooldown/learning
  WARNINGS (not blocks — `feedback_no_hard_blocks`), adaptive cooldown math, and a revert
  watcher (`recommend_revert_scale`). Reachable from the pinned analyst:
  `chatStreamWithTools` → `buildAnalystTools("analyze", ctx)` gated on `hasCampaignContext`.
- **System 2 (report cards → `lifecycle_actions` → `runLifecycleAction`) — broken for budget**
  (empty `proposed_value`) AND the report's Next button never calls it (only opens chat).

DECISION: route the report card's Next into **System 1**. Do NOT fix `runLifecycleAction`'s
budget path or build a new execute tool — that would duplicate a better system. The vertical is
INTEGRATION + context-plumbing, not new execution code. Drops the `proposed_value`/reason.js
schema change from the budget vertical entirely.

THE LINCHPIN GAP: the pinned analyst's context (`fetchCampaignContext` summary in
`campaignContext.js` + the health block in `buildCampaignContext.js`) carries **no current
budget and no `is_cbo`**, and not the persisted fact-sheet body. So today the analyst can't
reliably call `scale_budget` (needs `current_budget_cents` + the right entity: campaign for CBO,
ad set for ABO) and can't speak to the exact analysis. Closing this enables the whole vertical.

## Build order
0. Registry contract module (wide, budget deep). ✅ DONE
1. **Pinned-context fix (the linchpin):** surface into the pinned analyst — (a) the persisted
   fact-sheet body/funnel/advisories, (b) current budget per entity, (c) `is_cbo`, (d) the
   specific recommendation the user clicked (carry `focus_recommendation_id` from card → chat).
2. **Report Next → System 1:** the Next/Ask-Blot handoff opens the pinned chat with that context;
   the analyst proactively offers the move and calls the EXISTING `scale_budget` tool on consent.
3. **Minimal ledger read-back:** last N `campaign_health_scores` snapshots + `scaling_history`
   outcomes into the next analysis (so "I scaled Tuesday, CPA dropped" closes the loop).
4. Dogfood on a live campaign. Then widen levers.

## Shipped since (2026-06-25)
- **Account spend-cap lever** (read → offer → raise/remove, all HITL). `get_account_spend_status`
  read tool + `set_account_spend_cap` write tool + `executeSetSpendCap`. Surfaces blast radius
  (other active campaigns that resume). Compound requests ("pause that and raise the cap") via the
  runtime's multi-action bundling.
  - **DANGEROUS unit quirk fixed:** Meta account `spend_cap` READS in cents but WRITES in whole
    dollars (writing 22000 set a $22,000 limit). `setAccountSpendCap` converts cents→dollars;
    `executeSetSpendCap` reads-back-and-verifies (±1%) and REVERTS + throws on mismatch — a wrong
    unit can never silently set a dangerous limit.
  - **Account status injected into BOTH chat contexts** (`assembleCampaignContext` runBlot +
    `fetchCampaignContext` pinned) so "what's my spend cap?" answers from data, not a tool call
    (the model wouldn't reliably call the read tool — campaign chats inject-data-skip-read-tools).
  - **`getMetaIntegration()` multi-row fix** in the chat route (was `.maybeSingle()` → null for
    users with >1 active meta integration, starving runBlot tools of the token).
- **`[BLOT DOGFOOD]` logs gated** behind `BLOT_DOGFOOD_LOGS` env (`lib/utils/dogfoodLog.js`).

## Immediate next test
The account cap is now clearable, so the **card → pinned-path test** is finally unblocked: get a
live delivering campaign with a real recommendation card, click **Next** (budget scale) and verify
**System 1** (`scale_budget` → ApprovalCard → execute) fires through the pinned analyst, plus the
account-cap card. Both `scale_budget` and `set_account_spend_cap` are proven from the type-in path;
the **card-Next** entry into the pinned analyst is the remaining untested handoff.
