# Architecture Patterns

**Domain:** Multi-agent AI ad platform with image generation pipeline
**Researched:** 2026-03-03
**Confidence:** HIGH (based on existing codebase analysis + domain patterns)

## Current Architecture (As-Is)

The existing system follows a **thin-route, fat-service** pattern with a single SSE streaming endpoint that dispatches to agent-specific tool sets. Understanding what exists is critical before recommending extensions.

```
Client (React 19)
  |
  useChat hook (SSE consumer, optimistic updates)
  |
  POST /api/chat/stream (route.js — thin: auth, context load, dispatch)
  |
  streamHandler.js (SSE producer, DB persistence)
  |
  chatStreamWithTools() (chat.js — Vercel AI SDK streamText + tool loop)
  |
  buildAgentTools(agentType) --> blottie | plan | analyst tool sets
  |
  Model Router (fallback chains: Claude Sonnet -> GPT-5.2 -> Gemini 2.5 Pro)
```

### Existing Component Map

| Component | Location | Role |
|-----------|----------|------|
| Chat Route | `app/api/chat/stream/route.js` | Auth, context loading, agent routing |
| Stream Handler | `app/api/chat/stream/streamHandler.js` | SSE encoding, DB writes, metadata |
| Chat Core | `lib/ai/chat/chat.js` | streamText with tool loop, SSE yields |
| Agent Router | `lib/ai/agentRouter.js` | Client-side regex agent switching |
| Tool Builder | `lib/ai/tools/blotCampaignTools.js` | Agent-type-based tool composition |
| Model Router | `lib/ai/core/router.js` | Fallback chains, provider abstraction |
| Model Registry | `lib/ai/core/modelRegistry.js` | Model definitions, tier chains |
| Intent Router | `lib/ads/business/intentRouter.js` | Intent detection + knowledge injection |
| Plan Tool | `lib/ai/tools/proposePlanDocument.js` | Deterministic plan creation |
| Image Request Tool | `lib/ai/tools/proposeImageRequest.js` | Image request pipeline (HITL) |
| Creative Batch | `lib/ads/creative/generateCreativeBatch.js` | Copy generation via generateObject |
| Campaign Context | `services/meta/campaignContext.js` | Meta data fetch + prompt assembly |
| Fal Service | `services/fal/generate.js` | Image generation (3 models) |
| Brand Kit | `lib/brand/` | Brand analysis, visual profile |
| Playbooks | `playbooks/*.js` | Deterministic strategy rules |

### Existing Data Flow

```
User Message
  --> route.js: auth + load brandKit + businessProfile + conversation metadata
  --> route.js: intent detection (routeIntent) + knowledge block injection
  --> route.js: web search (if triggered)
  --> route.js: build system prompt (per agent type)
  --> streamHandler.js: create SSE stream
  --> chat.js: streamTextWithFallback + tool execution
  --> tool result: yields SSE events (thinking, chunk, plan_document, prompt_for_choice, done)
  --> streamHandler.js: persist message + update conversation metadata
  --> client: useChat processes SSE, updates React state
```

---

## Recommended Architecture (To-Be)

### Design Principles

1. **Extend the existing streaming pipeline** -- do not create parallel chat systems. Every new capability routes through the same `POST /api/chat/stream` endpoint.
2. **Context is injected at route-level, not tool-level** -- keep tools lean by loading context in `route.js` and threading it through system prompts, not by giving each tool its own data-fetching logic.
3. **Deterministic over AI** -- playbooks compute campaign structure, budget tiers, creative mix. AI writes copy and makes strategic decisions. This existing boundary must be maintained.
4. **Plan document is the single source of truth** for campaign state, carrying data from planning through execution and optimization.

---

## Component Architecture: New Capabilities

### 1. Image Generation Pipeline

The existing image flow is: `proposeImageRequest` (tool) --> approval card --> client-side Fal.ai call. This needs to evolve into a multi-stage server-side pipeline.

#### Architecture

```
Image Generation Pipeline (server-side)
  |
  [1] Prompt Improvement
  |     lib/ai/image/improvePrompt.js
  |     Uses "fast" tier model to expand vague prompts into
  |     detailed, model-optimized prompts with brand context
  |
  [2] Model Selection
  |     lib/ai/image/selectModel.js
  |     Deterministic routing (not AI): style hint -> Fal model
  |     Already exists in services/fal/generate.js (STYLE_TO_MODEL)
  |     Extend with "text_overlay" -> recraft-v3 (best text rendering)
  |
  [3] Generation
  |     services/fal/generate.js (existing)
  |     generateImage() or generateWithReferences()
  |
  [4] Quality Validation
  |     lib/ai/image/validateImage.js
  |     Vision model check: text legibility, text area ratio (<20%),
  |     brand color presence, composition quality
  |     Returns: { pass: boolean, issues: string[], score: number }
  |
  [5] Enhancement Loop (conditional)
        If validation fails on text ratio or legibility:
          Regenerate with adjusted prompt (max 2 retries)
        If validation fails on quality:
          Try upscaling via services/fal/edit.js
```

#### Where It Lives

| New File | Purpose | Depends On |
|----------|---------|------------|
| `lib/ai/image/improvePrompt.js` | Prompt enhancement with brand context | `lib/ai/core/router.js`, brand kit |
| `lib/ai/image/selectModel.js` | Deterministic model routing | `services/fal/generate.js` constants |
| `lib/ai/image/validateImage.js` | Vision-based quality check | `lib/ai/core/router.js` (vision tier) |
| `lib/ai/image/generateWithPipeline.js` | Orchestrator: improve -> select -> generate -> validate -> retry | All above |

#### Integration Point

The pipeline orchestrator is called from within the existing tool execution, not as a separate API route. When `proposeImageRequest` executes and the user approves, the approval handler calls `generateWithPipeline()` instead of directly calling `generateImage()`.

```
proposeImageRequest tool (existing)
  --> user approves via approval card
  --> approval API route calls generateWithPipeline()
  --> pipeline emits SSE progress events via emitSSE callback
  --> result stored in Supabase, returned to client
```

#### SSE Progress Events (New)

The pipeline communicates progress via the existing `emitSSE` pattern already used in `proposeImageRequest`:

```javascript
emitSSE({ type: "pipeline_step", stepIndex: 0, label: "Improving prompt...", status: "active" });
emitSSE({ type: "pipeline_step", stepIndex: 1, label: "Generating image...", status: "active" });
emitSSE({ type: "pipeline_step", stepIndex: 2, label: "Checking quality...", status: "active" });
// If retry needed:
emitSSE({ type: "pipeline_step", stepIndex: 3, label: "Regenerating (attempt 2)...", status: "active" });
```

The client already handles `pipeline_plan` and `pipeline_step` SSE events in `useChat.js` -- no frontend SSE parsing changes needed.

---

### 2. Living Plan Document

The `campaign_plans` table already stores `plan_data` as JSONB. The "living document" architecture adds performance history, action logs, and creative refresh tracking without schema changes.

#### Data Structure (within existing plan_data JSONB)

```jsonc
{
  // ... existing fields (campaign_name, objective, budget_cents, etc.) ...

  // NEW: Performance history (appended by Analyst)
  "performance_snapshots": [
    {
      "date": "2026-03-10",
      "source": "analyst_check",
      "metrics": {
        "spend_cents": 15000,
        "impressions": 8200,
        "clicks": 340,
        "ctr": 4.15,
        "conversions": 12,
        "cpa_cents": 1250,
        "roas": 2.4
      },
      "assessment": "Learning phase complete. CTR above benchmark.",
      "recommended_actions": ["Scale budget 20%", "Test new creative angle"]
    }
  ],

  // NEW: Action log (appended when actions are taken)
  "action_log": [
    {
      "date": "2026-03-11",
      "action": "budget_increase",
      "detail": "Increased daily budget from $50 to $60",
      "triggered_by": "analyst_recommendation",
      "approved_by": "user"
    }
  ],

  // NEW: Creative refresh history
  "creative_versions": [
    {
      "version": 1,
      "created_at": "2026-03-05",
      "angles": ["benefit", "social_proof"],
      "hooks": ["Your skin deserves better", "10,000 customers agree"],
      "performance_note": null
    },
    {
      "version": 2,
      "created_at": "2026-03-15",
      "angles": ["curiosity", "promo"],
      "hooks": ["What dermatologists won't tell you", "48-hour flash sale"],
      "performance_note": "V1 CTR dropped below 2% after day 10. Refreshed with new angles.",
      "triggered_by": "fatigue_detection"
    }
  ],

  // NEW: Meta campaign association
  "meta_campaign_id": "120212345678901234",
  "meta_push_date": "2026-03-05T14:30:00Z"
}
```

#### Architecture

The living document pattern is NOT a separate service. It is a set of utility functions that tools and API routes call to append to `plan_data`.

```
lib/ads/plan/
  appendPerformanceSnapshot.js  -- Called by Analyst after pulling Meta data
  appendActionLog.js            -- Called by any tool that modifies campaign
  appendCreativeVersion.js      -- Called by creative batch tool after refresh
  linkMetaCampaign.js           -- Called after push-to-Meta
  getPlanSummaryForContext.js   -- Formats plan_data for system prompt injection
```

#### Integration Points

- **Analyst Agent**: After `analyze_ad_performance` returns data, a new post-processing step appends a snapshot to the plan if one is linked.
- **Agent Blot**: After any Meta action (budget change, pause, push), appends to action_log.
- **Planner Agent**: After creative refresh proposal, appends to creative_versions.
- **route.js**: When loading plan context, uses `getPlanSummaryForContext()` to format the full history for the system prompt.

---

### 3. Campaign Page Chat with Loaded Context

Currently, campaign-specific chat uses `fetchCampaignContext()` which builds a text summary from Meta API data. The new architecture loads BOTH the plan document AND Meta data into a fresh conversation.

#### Architecture

```
Campaign Page Chat Flow
  |
  Client: Opens campaign page, clicks "Chat about this campaign"
  |
  Client: Creates new conversation with metadata:
    { campaign_id: "meta_123", plan_id: "uuid-456" }
  |
  POST /api/chat/stream (route.js)
    |
    [1] Detect campaign_id in conversation.metadata
    [2] Fetch campaign context from Meta (existing fetchCampaignContext)
    [3] Fetch linked plan document from campaign_plans table
    [4] Build composite system prompt:
        - Base agent prompt (agent/analyst/planner)
        - Campaign performance data (existing)
        - Plan document summary (new: getPlanSummaryForContext)
        - Creative history from plan (new)
        - Action log from plan (new)
    [5] All 3 agents available (tools built per agentType)
```

#### Key Design Decision: New Conversation, Not Continued

The PROJECT.md states: "New conversation on campaign page. Original planning convo could be hundreds of messages. Plan document IS the distilled context."

This means the campaign page chat does NOT load history from the planning conversation. The plan document carries all relevant context forward. The conversation starts fresh with the plan + campaign data injected into the system prompt.

#### Integration Point (route.js changes)

The existing `campaignId` branch in `route.js` (lines 99-102) currently only loads Meta data and uses `buildCampaignAnalystPrompt`. This needs to expand:

```javascript
// In route.js, the campaignId branch becomes:
if (campaignId) {
  const [{ summary }, plan, kit, brandContext] = await Promise.all([
    fetchCampaignContext(campaignId, {}),
    fetchPlanByCampaignId(supabase, user.id, campaignId), // NEW
    buildBrandKit(supabase, user.id),
    fetchBrandContext(supabase, user.id),
  ]);
  brandKit = kit;

  const planContext = plan ? getPlanSummaryForContext(plan.plan_data) : "";

  // Build prompt based on active agent type (not just analyst)
  if (agentType === "analyst") {
    systemPromptOverride = buildAnalystAgentPrompt(brandContext);
  } else if (agentType === "plan") {
    systemPromptOverride = buildPlanAgentPrompt(brandContext);
  } else {
    systemPromptOverride = buildHomeActionsPrompt(brandContext, { businessProfile });
  }

  systemPromptOverride += `\n\n${summary}`;
  if (planContext) systemPromptOverride += `\n\n${planContext}`;
}
```

#### New Files

| File | Purpose |
|------|---------|
| `lib/ads/plan/fetchPlanByCampaignId.js` | Query campaign_plans where plan_data->meta_campaign_id matches |
| `lib/ads/plan/getPlanSummaryForContext.js` | Format plan_data (including history) for system prompt |

---

### 4. Cross-Agent Handoff Patterns

The existing system has client-side agent detection (`agentRouter.js` with regex patterns) and a manual agent switcher (`AgentContext.jsx`). Cross-agent handoffs need to be formalized for the creative refresh flow.

#### Current Handoff Model

```
Current: Client-side only
  1. User types message
  2. agentRouter.detectSuggestedAgent() runs regex patterns
  3. If match: show AgentSwitchCard suggesting the other agent
  4. User clicks to switch (or ignores)
  5. Next message goes to new agent with fresh tool set
```

This is sufficient for user-initiated transitions. The creative refresh flow needs a **server-driven handoff recommendation**.

#### Recommended: Structured Handoff via Tool Result

Do NOT build autonomous agent-to-agent communication. The human-in-the-loop constraint means the user must approve transitions. Instead, tools can RECOMMEND handoffs as part of their output.

```
Creative Refresh Handoff Flow
  |
  [1] User asks Analyst: "How are my ads doing?"
  [2] Analyst calls analyze_ad_performance
  [3] Tool result includes fatigue signals (CTR drop + rising frequency)
  [4] Analyst system prompt instructs:
      "When you detect creative fatigue, recommend switching to Planner Blot
       for a creative refresh. Explain what the data shows."
  [5] Analyst says: "Your CTR dropped 40% in 5 days with frequency at 3.2.
      Creative fatigue is likely. I recommend switching to Planner Blot
      for a creative refresh -- they'll see your performance data and
      know what worked and what didn't."
  [6] Client detects "switch to Planner" pattern -> shows AgentSwitchCard
  [7] User switches to Planner
  [8] Planner's system prompt already has plan_data with performance_snapshots
      and creative_versions (loaded by route.js from plan document)
  [9] Planner proposes new creative angles informed by what performed
  [10] User approves -> switches to Agent Blot -> executes
```

#### Architecture

No new infrastructure needed. The handoff is purely a **prompt engineering + context loading** pattern:

1. **Analyst prompt**: Add instructions to detect fatigue and recommend Planner switch with specific data points.
2. **Planner prompt**: When `creative_versions` exist in plan context, instruct Planner to reference past performance and avoid repeating underperforming angles.
3. **Agent Blot prompt**: When `creative_versions` show multiple versions, instruct Agent to reference the latest version's angles.
4. **Client-side**: The existing `agentRouter.js` regex patterns already catch "switch to Planner/Agent" language. May need a few additional patterns for fatigue-specific phrasing.

#### What NOT To Build

- No server-side agent orchestrator (violates HITL constraint)
- No automatic agent switching (user must approve)
- No shared "handoff context" object -- the plan document IS the shared context
- No message passing between agent instances -- each agent reads the same plan document

---

### 5. Meta Pixel Detection and Status Tracking

Meta Pixel detection is a one-time check during Meta account connection, with status stored for the strategy engine to reference.

#### Architecture

```
Meta Pixel Detection Flow
  |
  [1] User connects Meta account (existing integration flow)
  [2] After OAuth success, call Meta Graph API:
      GET /{ad_account_id}/adspixels?fields=id,name,is_unavailable,last_fired_time
  [3] Store pixel status in meta_integrations table (existing)
      or a new pixel_status JSONB column
  [4] Strategy engine reads pixel status to adjust campaign setup:
      - Has pixel + recent data: use conversion optimization
      - Has pixel + no data: cold start strategy
      - No pixel: instruct user to install, use traffic optimization
```

#### Where It Lives

| File | Purpose |
|------|---------|
| `services/meta/pixel.js` | `getAdPixels(token, adAccountId)` -- fetch pixel info from Meta API |
| `lib/ads/business/pixelStatus.js` | `classifyPixelStatus(pixelData)` -- returns "active" / "cold_start" / "missing" |
| Integration page component | UI to show pixel status during Meta setup |

#### Integration Points

- **Meta integration flow**: After OAuth, call `getAdPixels()` and persist status.
- **Plan Agent**: Include pixel status in business profile context. If missing, warn user.
- **Strategy engine**: `buildCampaignStructure()` adjusts optimization event based on pixel status.
- **Intake flow**: When pixel is missing, Planner mentions this limitation and suggests traffic optimization instead of conversion optimization.

---

## Component Boundaries

### Who Talks To What

```
                    +-----------------+
                    |   route.js      |  <-- Auth, context loading, agent dispatch
                    | (orchestrator)  |
                    +--------+--------+
                             |
              +--------------+-------------+
              |              |             |
     +--------v---+  +------v------+  +---v--------+
     | Plan Agent |  | Agent Blot  |  | Analyst    |
     | Tools      |  | Tools       |  | Tools      |
     +--------+---+  +------+------+  +---+--------+
              |              |             |
              +--+---+-------+------+------+
                 |   |              |
         +-------v-+ +---v---+  +--v---------+
         | Plan    | | Image | | Meta        |
         | Utils   | | Pipeline | Campaign  |
         |         | |       |  | Context    |
         +---------+ +---+---+  +---+--------+
                          |         |
                    +-----v---+ +---v--------+
                    | Fal.ai  | | Meta API   |
                    | Service | | Service    |
                    +---------+ +------------+
```

### Boundary Rules

1. **route.js** is the ONLY place that loads context (brand kit, business profile, plan, campaign data). Tools receive context via parameters, never fetch it themselves.
2. **Tools** compute results and return structured JSON. They never emit SSE directly (they use the `emitSSE` callback passed from the stream handler).
3. **Playbooks** are deterministic -- no AI calls. They compute structure from inputs.
4. **Services** (`services/`) are thin wrappers around external APIs. No business logic.
5. **lib/ai/image/** is a new boundary for image pipeline logic. It calls `services/fal/` but adds prompt improvement, model selection, and quality validation.
6. **lib/ads/plan/** is a new boundary for plan document utilities. Pure functions that read/write plan_data JSONB fields.

---

## Data Flow Summary

### Planning Flow (Phase 1)

```
User message --> route.js (load brand kit, build Planner prompt)
  --> Planner asks questions (ask_plan_questions tool)
  --> User answers via structured cards
  --> Planner calls propose_plan_document
  --> Tool: AI fields + deterministic playbook computation
  --> Supabase: campaign_plans row created
  --> SSE: plan_document event --> client shows plan overlay
  --> User reviews, edits via chat or form
  --> User approves plan
```

### Creative Flow (Phase 2)

```
Plan approved --> Planner proposes 2-3 creative concepts (text only)
  --> User picks concepts --> switch to Agent Blot
  --> User chooses image source (uploaded photos or generate)
  --> Agent calls propose_image_request
  --> On approval: Image Generation Pipeline runs
      (improve prompt --> select model --> generate --> validate --> retry if needed)
  --> User reviews generated images
  --> Agent pairs images with copy from creative batch
  --> User approves final ad creative set
```

### Campaign Page Chat Flow (Phase 3)

```
User opens campaign page --> clicks chat
  --> New conversation: { campaign_id, plan_id }
  --> route.js: load Meta data + plan document (with history)
  --> System prompt contains: performance data + plan + creative history + action log
  --> All 3 agents available
  --> Analyst detects fatigue --> recommends Planner switch
  --> Planner proposes refresh (references performance data in plan)
  --> User approves --> Agent generates new creative
  --> Plan document updated with creative_versions entry
```

### Meta Pixel Flow (Brand Kit Updates)

```
User connects Meta account
  --> OAuth success
  --> services/meta/pixel.js: fetch pixel data
  --> lib/ads/business/pixelStatus.js: classify status
  --> Store in meta_integrations or business_profile
  --> Strategy engine reads on next plan creation
  --> Planner prompt includes pixel status context
```

---

## Suggested Build Order

Dependencies flow top-down. Each row depends on rows above it.

```
Layer 0 (no dependencies, can build in parallel):
  [A] lib/ads/plan/ utilities (appendPerformanceSnapshot, appendActionLog, etc.)
  [B] services/meta/pixel.js + lib/ads/business/pixelStatus.js
  [C] lib/ai/image/improvePrompt.js + lib/ai/image/validateImage.js

Layer 1 (depends on Layer 0):
  [D] lib/ai/image/generateWithPipeline.js (depends on C)
  [E] lib/ads/plan/getPlanSummaryForContext.js (depends on A)
  [F] Pixel detection integration in Meta setup flow (depends on B)

Layer 2 (depends on Layer 1):
  [G] Updated route.js: campaign page loads plan + Meta data (depends on E)
  [H] Image pipeline integration in approval flow (depends on D)
  [I] Planner prompt updates for pixel awareness (depends on F)

Layer 3 (depends on Layer 2):
  [J] Analyst fatigue detection + handoff prompts (depends on G -- needs plan context)
  [K] Creative refresh flow: Analyst -> Planner -> Agent (depends on G, H, J)

Layer 4 (depends on Layer 3):
  [L] Living plan document updates during campaign lifecycle (depends on J, K)
```

### Phase Mapping

Based on the PROJECT.md phases and dependency order:

| Phase | Build Items | Rationale |
|-------|-------------|-----------|
| Phase 1 (Simplified Intake) | A, B, E, F, I | Plan utilities, pixel detection, context formatting. Foundation for everything else. |
| Phase 2 (Creative Generation) | C, D, H | Image pipeline is self-contained. Can build after plan utilities exist. |
| Phase 3 (Campaign Pages + Chat) | G, J, K, L | Requires plan context loading (E) and image pipeline (D). Most complex integration. |

---

## Anti-Patterns to Avoid

### Anti-Pattern 1: Separate Chat Endpoint per Agent
**What:** Creating `/api/chat/planner`, `/api/chat/analyst`, `/api/chat/agent` routes.
**Why bad:** Duplicates auth, context loading, streaming infrastructure. Already solved by `buildAgentTools(agentType)`.
**Instead:** Keep single `POST /api/chat/stream` with `agentType` parameter (current pattern).

### Anti-Pattern 2: Agent-to-Agent Message Passing
**What:** Building infrastructure for agents to send messages to each other.
**Why bad:** Violates human-in-the-loop constraint. Creates opaque decision chains.
**Instead:** Agents share context through the plan document. Handoffs are user-approved transitions.

### Anti-Pattern 3: Client-Side Image Pipeline
**What:** Running prompt improvement and quality validation in the browser.
**Why bad:** Exposes API keys, no retry logic, timeout issues, cannot emit SSE progress.
**Instead:** Server-side pipeline orchestrator called from approval API route.

### Anti-Pattern 4: Autonomous Creative Refresh
**What:** Background job that detects fatigue and auto-refreshes creative.
**Why bad:** Violates human-in-the-loop constraint. User must approve all changes.
**Instead:** On-demand: user asks Analyst about performance, Analyst recommends refresh, user approves.

### Anti-Pattern 5: Separate "History" Table for Plan Updates
**What:** Creating a `plan_history` or `plan_events` table for change tracking.
**Why bad:** Adds schema complexity. JSONB arrays within plan_data are simpler and queried alongside the plan.
**Instead:** Append to `plan_data.performance_snapshots`, `plan_data.action_log`, `plan_data.creative_versions` arrays.

---

## Scalability Considerations

| Concern | Current (10 users) | Growth (1K users) | Scale (10K+ users) |
|---------|--------------------|--------------------|---------------------|
| Plan document size | JSONB fine, <50KB | Fine, indexes on id/user_id exist | Monitor JSONB size; consider archiving snapshots older than 90 days |
| Image pipeline duration | Synchronous in request, 5-30s | Fine within Vercel 5-min limit | May need queue (but deferred -- not needed at 1K) |
| Meta API rate limits | No issue | Meta has per-app limits; implement token bucket in `services/meta/` | Required. Rate limit by ad account. |
| SSE connection duration | Fine | Fine on Vercel Pro | May hit connection limits; consider batching updates |
| AI model costs | ~$0.10-0.50/conversation | Monitor per-user; fast tier for utility calls | Implement per-user token budgets (rate limiting exists) |

---

## Sources

- Existing codebase analysis (`gar/chat-funnel` branch, 2026-03-03)
- Vercel AI SDK patterns (streaming, tool calling, generateObject)
- Meta Marketing API documentation (pixel detection, campaign management)
- Fal.ai documentation (model capabilities, image generation/editing)
- Existing `CLAUDE.md` project constraints and conventions
