# Blot Unified Agent + Button-Driven Intake — Plan

**Status:** Draft (2026-05-18) — pending review
**Estimated effort:** 2-3 weeks
**Rollout:** Behind `BLOT_UNIFIED_AGENT` env flag, eval-gated

---

## The two problems this solves

1. **Voice drift across agents.** Three system prompts (strategist, analyst, converse) means three potential voices. Maintaining consistency is manual and rots over time.
2. **Brittle mode routing.** The classifier-as-router pattern needs deterministic overrides (`hasProductMention` → PLAN, `midPlanLock` → PLAN, `campaign_id` → ANALYZE, etc.) because cross-mode questions don't fit one mode. Every new edge case adds another override. "Compare these 2 products, which should I run first" still mis-routes today.

## The shape of the fix

- **One Blot agent identity.** One system prompt, one voice. Behavior changes via conditional context blocks injected per turn, not via different agents.
- **Explicit user-driven plan entry.** A "Plan a campaign" button (inline + toolbar) replaces classifier-guessing for plan intent. User clicks → working_draft is created → state is unambiguous from that moment on.
- **Sticky planning pill.** When working_draft exists, a persistent UI pill ("Planning: Spring Sale · 2 of 5 filled") stays visible. Users can detour mid-flow; state never gets lost. The pill is the durable anchor that lets the agent re-engage planning naturally.
- **Tools, not agents, gate capability.** A flat tool registry with context-gated activation (e.g., `pause_entity` requires campaign context).
- **Classifier downgraded to context selector.** Same LLM call, but its output drives knowledge-block injection, web search, and extended thinking — not which agent runs.

---

## Architecture

### Route handler (slimmed)

`POST /api/chat/stream`:

1. Auth, rate limit, load conversation + history
2. **Synthetic-trigger short-circuit** — intake-submit, button-click, notification deep-link. Deterministic state transition, no LLM. (Pattern already exists; expand it to cover button click.)
3. **Context classifier** (renamed from mode classifier) — picks knowledge topics, flags web search / extended thinking / data consult / help response, extracts discovery signals. **No longer returns a mode.**
4. **Assemble context** in layers, only what's relevant this turn:
   - `[VOICE]` — immutable preamble
   - `[BEHAVIOR]` — immutable rules
   - `[BRAND]` if brand kit exists
   - `[PRODUCTS]` if catalog non-empty
   - `[ACTIVE PLAN]` if `working_draft` exists ← carries the strategist's job
   - `[CAMPAIGN CONTEXT]` if `campaign_id` set
   - `[PAGE CONTEXT]` if panel open
   - `[KNOWLEDGE]` from classifier topics
   - `[WEB RESULTS]` from search promise
   - `[NOTIFICATION]` if entered via notification
5. **Filter tool registry** by present context
6. Call `runBlot(...)`. Stream back.

**Deletions from `route.js`:** the entire three-way routing block (lines ~170-189, 195-316). All `hasProductMention`, `midPlanLock`, `isIntakeSubmit` routing overrides go away. Synthetic-trigger detection stays.

### The Blot agent (`src/lib/ai/agents/blot/`)

```
src/lib/ai/agents/blot/
├── runBlot.js              # main agent loop (replaces runStrategist, replaces streamHandler tool loop)
├── systemPrompt.js         # buildBlotPrompt() — one prompt, conditional sections
├── toolRegistry.js         # flat registry with activation rules
├── contextBlocks/
│   ├── voice.js            # [VOICE] — shared with classifier prompts for consistency
│   ├── behavior.js         # [BEHAVIOR] — guardrails, human-in-the-loop, plain language
│   ├── activePlan.js       # [ACTIVE PLAN] — renders working_draft as explicit checklist
│   ├── campaignContext.js  # [CAMPAIGN CONTEXT] — campaign state + recent metrics
│   ├── brand.js, products.js, knowledge.js, etc.
└── stateHelpers/
    ├── advanceWorkingDraft.js   # pure: (state, input) → state
    ├── nextRequiredField.js     # pure: state → field | null
    ├── isIntakeComplete.js      # pure: state → bool
    └── detectPlanIntent.js      # pure: heuristic for inline button surfacing
```

`runBlot` is one tool loop. No more "strategist owns plan turns, analyst owns campaign turns." The agent reads `[ACTIVE PLAN]` when present and uses planning tools; otherwise it uses analyst/converse tools naturally.

### Tool registry

Flat registry, each tool declares activation context:

| Tool | Activation |
|---|---|
| `read_brand_kit` | always |
| `read_products` | always |
| `read_campaigns` | always |
| `read_active_plan` | when `working_draft` exists |
| `read_past_outcomes` | always |
| `compute_budget_recommendation` | always |
| `compute_audience_attention` | always |
| `surface_intake_card(field)` | when `working_draft` exists |
| `update_working_draft(patch)` | when `working_draft` exists |
| `propose_plan_document` | when `working_draft` exists + complete |
| `propose_creative_batch` | when plan approved |
| `scale_budget`, `pause_entity`, `resume_entity`, `duplicate_campaign`, `archive_entity` | when `campaign_context` |
| `analyze_ad_performance` | when `campaign_context` OR user provides campaign_id |
| `ask_campaign_for_action` | when user asks for an action without specifying campaign |
| `generate_ad_copy` | always (delegates to adCopy subagent) |
| `web_search` | when classifier flags |
| `check_guardrails`, `flag_niche_concern` | always |

**Key consolidation:** one `surface_intake_card(field: "budget" | "audience" | "geo" | "customer_list" | "product" | "pixel")` replaces the per-field intake tools. The model must consult `[ACTIVE PLAN]` checklist to pick the field. Smaller registry, forced state reading.

### Deterministic state machine (no LLM)

Pure helpers called by tools and the route handler:

- `advanceWorkingDraft(state, input)` — apply a field update
- `nextRequiredField(state)` — compute next intake card
- `isIntakeComplete(state)` — gate for plan proposal
- `composePrefilled(state, brandKit)` — auto-fill from brand kit (geo, niche)
- `incrementDetourCount(state)` — route handler bumps when user message is not plan-related (heuristic: agent didn't call any plan tool this turn)

`propose_plan_document` tool's server handler calls `isIntakeComplete`. If false, returns `{ error: "missing_field", field: "audience" }`. The model sees this and re-surfaces the intake card. **Determinism rescues the model from premature proposal.**

---

## Frontend changes

### 1. "Plan a campaign" buttons

**Inline (post-response):**
- Agent can emit an `[plan_intent_detected]` annotation in its tool_call metadata
- ChatMessage renders a button below the response: "Plan a campaign for this"
- Click → POSTs `/api/chat/stream` with `source: "plan_button_inline"` + optional product context
- Server creates `working_draft`, runs synthetic trigger, surfaces first intake card

**Toolbar (persistent):**
- New entry in `ChatInputToolbar`: "+ Plan campaign"
- Click → same synthetic trigger path (`source: "plan_button_toolbar"`)
- Always available, discoverable

### 2. Sticky planning pill

**New component:** `src/components/features/chat/PlanningPill/PlanningPill.jsx`
- Renders when `conversation.metadata.working_draft` exists
- Compact: `🎯 Spring Sale · 2/5` → expandable to show fields
- Position: floating just above ChatInput (always visible, doesn't scroll away)
- Actions:
  - Click → synthetic trigger to re-surface next intake card
  - "Pause" → no state change, just hides pill until plan event
  - "Cancel plan" → confirm dialog → clears `working_draft`

**Data source:** read from existing conversation metadata via SWR hook (no schema change).

### 3. Intake card refactor

Keep all existing intake card components (`StrategistIntakeCustomerList`, `StrategistIntakeGeo`, `StrategistBudgetScheduleCard`, `StrategistProductPricingCard`). Add a `StrategistIntakeCard` wrapper that routes by `field` prop, so the backend tool `surface_intake_card(field)` maps cleanly to a single UI primitive.

### 4. Detour count + check-in

When `detour_count >= 3`, the route handler injects a directive into `[ACTIVE PLAN]`:
> "The user has had 3+ off-plan turns. If this turn is also off-plan, consider asking if they want to pause planning or pick it back up."

Soft — never forced. The agent decides if the moment is right.

---

## Eval harness (the gate)

**New:** `src/lib/ai/__evals__/`

```
__evals__/
├── runner.js                # replay fixture through runBlot, assert
├── fixtures/
│   ├── 01-plan-intent.json
│   ├── 02-product-comparison.json
│   ├── 03-midintake-budget-change.json
│   ├── 04-midintake-education-detour.json
│   ├── 05-midintake-offtopic.json
│   ├── 06-detour-checkin.json
│   ├── 07-cancel-plan.json
│   ├── 08-pause-without-campaign-id.json
│   ├── 09-scale-best-campaign.json
│   ├── 10-greeting.json
│   ├── 11-replace-plan-confirm.json
│   ├── 12-toolbar-button-click.json
│   ├── 13-notification-deep-link.json
│   ├── 14-pure-education.json
│   └── 15-propose-incomplete-rejected.json
└── README.md
```

Each fixture: `{ input_message, conversation_metadata, expected_tool_calls (loose order), forbidden_tool_calls, response_assertions }`.

**CI gate:** refactor doesn't ship until all 15 pass. Replay-and-diff tool compares new prompt vs. old on the same fixtures to catch unintended drift.

---

## Phasing

### Week 1 — Backend foundation

| Day | Deliverable |
|---|---|
| 1 | `toolRegistry.js` skeleton, activation gating, all existing tools mapped in |
| 2 | `buildBlotPrompt()` with all conditional context blocks; `runBlot.js` loop |
| 3 | Deterministic state helpers (`advanceWorkingDraft`, `nextRequiredField`, `isIntakeComplete`, `composePrefilled`) |
| 4 | Eval harness + 15 fixtures (write fixtures BEFORE iterating on prompt) |
| 5 | Iterate on prompt + tool descriptions until evals pass |

### Week 2 — Frontend + integration

| Day | Deliverable |
|---|---|
| 6 | `PlanningPill` component + SWR hook for working_draft |
| 7 | Inline "Plan a campaign" button + ChatMessage annotation handling |
| 8 | Toolbar "+ Plan campaign" button |
| 9 | Synthetic trigger wiring for both button paths; detour count increment in route handler |
| 10 | Wire `BLOT_UNIFIED_AGENT` env flag; route forks between old and new path |

### Week 3 — Ramp + cleanup

| Day | Deliverable |
|---|---|
| 11 | Internal ramp (10% of internal users via flag) |
| 12 | Monitor evals + production logs; fix surprises |
| 13 | Full internal ramp; external opt-in |
| 14 | Delete legacy: `runStrategist.js`, `buildAnalystSystemPrompt.js`, `buildConverseSystemPrompt.js`, three-way route block |
| 15 | Buffer / docs update |

---

## Decision points (need user input)

These are forks I'd want to settle before/during build:

1. **Auto-create vs. button-only on obvious intent.** When user says "I have $100, let's run ads," should the agent auto-create `working_draft` and surface the first intake card, OR always require a button click first? My lean: **button click always**, even when intent is obvious — preserves explicit consent, single entry pattern.
2. **Pill placement.** Floating above input (always visible) or sticky at top of chat history (scroll-anchored)? My lean: **floating above input**.
3. **Multi-plan support.** Can a conversation hold multiple plans in progress, or one at a time? My lean: **one at a time**; starting a new one shows confirm-save-or-replace.
4. **Plan-intent button surfacing logic.** What triggers the inline button? Options:
   - (a) Agent emits annotation when it detects intent
   - (b) Server-side heuristic on the agent's response
   - (c) Always show after responses that mention products + ads
   My lean: **(a) agent-driven**, with a clear instruction in `[BEHAVIOR]` about when to suggest planning.

---

## What stays unchanged

- Approval card UX (already strong, no changes)
- Synthetic trigger pattern (deterministic state transitions bypass LLM — keep)
- Notification lifecycle (creation, dedup, dismissal, re-surface)
- Meta sync, cron jobs, push to Meta API
- Deterministic computations: budget math, attention math, projection calibration, sanity checks, sacResolver, phase derivation — all preserved as tools/helpers
- Conversation metadata schema (working_draft shape unchanged; new fields are additive)
- SSE streaming pattern
- All existing intake card UI components

---

## Risks + mitigations

| Risk | Mitigation |
|---|---|
| Intake flow regression — unified agent skips cards, jumps to plan early, loses state mid-detour | Eval set with 10 intake-focused fixtures; deterministic completeness gate on `propose_plan_document`; explicit checklist render in `[ACTIVE PLAN]` block |
| Voice drift between agent and classifier prompts | Both pull `[VOICE]` from `contextBlocks/voice.js` — single source |
| Tool selection drift across larger registry | Context-gated activation shrinks live registry per turn; clear tool descriptions; eval coverage on tool-selection cases |
| Pill UX confusion (users don't know what it means) | Internal usability test before external ramp; copy iterations |
| Synthetic trigger mismatch with new state shape | Working_draft shape unchanged; button click is a new synthetic-trigger type with isolated handler |
| Production regression on cutover | Env-flag rollout (10% → 50% → 100%); both paths coexist; instant rollback by flipping flag |

---

## Out of scope (explicitly)

- Vector store of past campaign outcomes (mentioned in greenfield design — defer, current strategist works without it)
- Replay-and-diff tooling beyond the eval runner (nice-to-have, not blocking)
- Subagent delegation pattern for parallel work (defer; adCopy already delegates fine)
- Removing the `titler`, `brand`, `adCopy`, `leads` agents (those are standalone, not part of chat routing — leave alone)
- Campaign-pinned (`metadata.campaign_id`) conversations stay on the dedicated `buildCampaignAnalystPrompt` + `runStreamController` path. Consolidating that into `runBlot` requires reproducing the strict-data-grounding persona — a behavior change that needs its own validation, not a Phase 3 cleanup item. Revisit post-launch.

---

## Open questions for next session

1. Should `[VOICE]` be defined as code (a JS string) or as a markdown file pulled in at build? Markdown is easier to read/edit; code is type-safe.
2. Eval runner — vitest fixtures, or a dedicated runner? Lean: vitest, since it's already the test framework.
3. Where does the planning pill live in the layout — inside `PersistentChatPanel` or as a sibling component in `WorkspaceShell`? Lean: inside `PersistentChatPanel` since the pill is tied to the active conversation.
4. Do we want a "plan history" view (past completed plans) as part of this work, or strictly out of scope? Lean: out of scope.
