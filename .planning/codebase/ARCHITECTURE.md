# Architecture

**Analysis Date:** 2025-03-03

## Pattern Overview

**Overall:** Multi-agent agentic AI system with streaming tool-based chat pipeline

**Key Characteristics:**
- **Agent-based architecture**: Multiple specialized AI agents (Blottie, Planner, Analyst, Strategy) route different intents to appropriate tools
- **Streaming SSE (Server-Sent Events)**: All chat responses stream to client in real-time with structured events (text chunks, tool calls, thinking, pipeline steps)
- **Tool-driven execution**: AI calls tools that return structured proposals rendered as approval cards — enforces human-in-the-loop before action
- **Fallback model chains**: Automatic retry across 6 models (Claude Sonnet/Haiku, GPT-5.2/o4-mini, Gemini 2.5 Pro/Flash) if one fails
- **Intent-driven context injection**: Message content classifies intent → loads domain knowledge blocks → triggers optional web search
- **Deterministic + AI hybrid**: Layout math and pixel transforms are deterministic; creative, strategy, and copy generation use AI

## Layers

**Presentation Layer:**
- Purpose: React 19 client components rendered via Next.js App Router
- Location: `src/components/features/` (feature domains: home, chat, ads, brand, landing, settings) and `src/components/ui/` (primitives)
- Contains: Page shells, layout wrappers, chat UI, approval cards, image editors
- Depends on: Hooks (data/chat), contexts (navigation/agent), Tailwind CSS
- Used by: Next.js routes in `src/app/(platform)/` and `src/app/`

**Route Layer:**
- Purpose: Thin Next.js route handlers — auth check, context gathering, delegation
- Location: `src/app/api/chat/stream/route.js` (entry point), `src/app/(platform)/home/[[...id]]/page.jsx` (page route)
- Contains: Auth middleware, request validation, rate limiting, context assembly
- Depends on: Services, middleware, utilities
- Used by: Client-side fetch calls, middleware protection

**Chat/Stream Controller:**
- Purpose: Orchestrates streaming response — coordinates AI model calls, tool execution, SSE event emission
- Location: `src/app/api/chat/stream/streamHandler.js`
- Contains: Stream loop, SSE event formatting, tool result handling, conversation persistence
- Depends on: AI chat functions, tools, rate limiter, thinking phrase picker
- Used by: `route.js` POST handler

**AI/Model Layer:**
- Purpose: Unified model interface with automatic fallback and provider-specific config
- Location: `src/lib/ai/core/`
  - `modelRegistry.js`: 6 models (Anthropic, OpenAI, Google) with provider options and reasoning config
  - `router.js`: `generateTextWithFallback()`, `streamTextWithFallback()` with chain retry logic
  - `context.js`: Helper to build system prompt context from mentions
- Depends on: Vercel AI SDK (`ai` package), provider SDKs
- Used by: Chat functions, tool executors

**Chat Pipeline:**
- Purpose: Streaming chat with optional tool support
- Location: `src/lib/ai/chat/chat.js`
- Contains:
  - `chatStream()`: Non-tool streaming
  - `chatStreamWithTools()`: Tool-enabled streaming with thinking step control
  - Thinking phrase selection based on intent
- Depends on: Model router, system prompt builders, tool definitions
- Used by: `streamHandler.js`

**Intent & Knowledge Layer:**
- Purpose: Classify user message intent → load domain knowledge → decide if web search needed
- Location: `src/lib/ads/business/`
  - `intentRouter.js`: Single entry point: detect intent → get knowledge block → determine web search need
  - `detectCampaignIntent.js`: 10-intent classifier (campaign_creation, strategy, performance_analysis, etc.)
  - `knowledgeBlocks.js`: Domain-specific text blocks injected into system prompt by intent
  - `funnelStateMachine.js`: Tracks campaign creation funnel progress (budget → brand_kit → audience → product_images)
- Depends on: Business profile builder, guardrails
- Used by: `route.js`, `streamHandler.js`

**Tools & Execution Layer:**
- Purpose: Structured tool definitions + implementations that AI can call
- Location: `src/lib/ai/tools/`
  - `blotCampaignTools.js`: Tool assembler — selects tools based on agent type + context
  - `proposalTools.js`: Meta campaign/adset/ad proposals
  - `proposeImageRequest.js`: Request image generation via Fal.ai
  - `proposePlanDocument.js`, `updatePlanDocument.js`: Plan Agent tools for structured campaign plans
  - `proposeCreativeBatch.js`: Bulk creative generation
  - `executeDirectImageEdit.js`: Fal inpainting/editing
  - `analyzeAdPerformance.js`: Pull performance metrics from Meta
  - `webSearch.js`: Exa.ai or Tavily search
- Depends on: External services (Meta, Fal, Exa, database)
- Used by: `chatStreamWithTools()`

**Agent Router:**
- Purpose: Suggest agent switches based on message content (client-side)
- Location: `src/lib/ai/agentRouter.js`
- Contains: Regex patterns for Plan Agent (strategy/planning), Analyst (performance), Blottie (execution)
- Depends on: None (pure logic)
- Used by: Chat UI component to display "Switch to [Agent]" cards

**Business Logic Layer:**
- Purpose: Domain-specific rules and constraints
- Location: `src/lib/ads/`
  - `business/`: Intent, business profile, budget guardrails
  - `draft/`: Campaign draft generation and validation
  - `creative/`: Ad copy/image generation pipelines
  - `strategy/`: Budget strategy, placement strategy from playbooks
  - `guardrails/`: Prohibited niches, budget floors, compliance checks
- Depends on: External services, playbooks
- Used by: Tools, route handlers, prompt builders

**Playbooks:**
- Purpose: Domain decision logic — encapsulates strategic rules
- Location: `playbooks/` (root level, outside src)
  - `budgetStrategyPlaybook.js`: Budget allocation logic
  - `creativeDirectionPlaybook.js`: Creative direction by industry
  - `strategicAdvicePlaybook.js`: Strategic advice by objective
  - `platformBestPracticesPlaybook.js`: Meta platform best practices
  - `productBudgetPlaybook.js`: Product tier → budget mapping
- Depends on: None (pure logic)
- Used by: Tools, AI prompts, route handlers

**Services Layer:**
- Purpose: External API integrations and data persistence
- Location: `src/services/`
  - `database/`: Supabase client wrappers (server/browser)
  - `meta/`: Meta Marketing API (campaigns, adsets, ads, insights)
  - `fal/`: Fal.ai image generation and editing
  - `exa/`, `tavily/`: Web search APIs
  - `firecrawl/`: Web scraping
  - `email/`: Resend email service
  - `masks/`: Image masking utilities
  - `integrations/meta/`: High-level Meta workflows
- Depends on: External SDKs
- Used by: Tools, route handlers, hooks

**Data Context Layer:**
- Purpose: Fetch and structure user context for AI prompts
- Location: `src/services/data-context.js`
- Contains: `fetchUserData()`, `fetchBrandContext()`, conversation/campaign context builders
- Depends on: Database, Supabase
- Used by: `route.js` to assemble context before streaming

**Hooks (Client-Side Data):**
- Purpose: React hooks for data fetching and state management using SWR
- Location: `src/hooks/`
  - `chat/useChat.js`: Message state, SSE parsing, streaming content
  - `chat/useConversation.js`: Conversation switching, history
  - `ads/useAds.js`: Campaign list, filtering
  - `usePlan.js`: Active plan document, CRUD operations
  - Various: Brand, integrations, auth hooks
- Depends on: SWR, API routes
- Used by: Page components

**Contexts (Client-Side State):**
- Purpose: Global client-side state management
- Location: `src/contexts/`
  - `HomeNavContext.jsx`: Navigation reset callback (`goHome()`)
  - `AgentContext.jsx`: Active agent type, agent switching
- Depends on: React
- Used by: Chat components, pages

**Prompts:**
- Purpose: System prompt builders for different modes
- Location: `src/lib/ai/prompts/`
  - `homeActionsPrompt.js`: General marketing assistant (Blottie default)
  - `planAgentPrompt.js`: Campaign planning and strategy (Plan Agent)
  - `analystAgentPrompt.js`: Performance analysis (Analyst)
  - `campaignAnalysisPrompt.js`: In-depth campaign review
- Depends on: Business logic, playbooks
- Used by: `route.js`, `streamHandler.js`

## Data Flow

**Chat → Campaign Creation Pipeline:**

1. User message → `POST /api/chat/stream` with conversationId, content, agentType
2. Route validates auth, checks rate limit, loads user/brand context
3. `routeIntent()` classifies intent + loads knowledge block + decides web search
4. Assemble system prompt with knowledge block + brand context
5. Select agent's tools via `buildAgentTools(agentType)` (Plan Agent for strategy, Blottie for execution, Analyst for performance)
6. Call `chatStreamWithTools()` which streams via `streamTextWithFallback()`
7. AI emits tool calls (e.g., `propose_plan_document` from Plan Agent)
8. `streamHandler` executes tool, receives structured result (e.g., plan JSON)
9. Handler emits SSE event: `{ type: "plan_document", planDocument: {...} }`
10. Client renders `PlanCard.jsx` inline in chat — user can edit or approve
11. On approval, persist plan to `campaign_plans` table via `/api/plans` POST
12. Plan Agent conversation continues with `update_plan_document` tool for refinements
13. Once plan approved, switch to Agent Blottie for execution tools (image generation, Meta proposals, push live)

**User Message → Streaming Response:**

```
User message
    ↓
rate limit check / auth
    ↓
intent detection + knowledge injection + web search decision
    ↓
assemble context: brand kit, business profile, conversation history
    ↓
select agent tools
    ↓
call chatStreamWithTools()
    ├─ emit "thinking" event (intent-based phrase)
    ├─ stream text_delta events
    ├─ on tool call: pause text, execute tool, emit tool result, resume text
    └─ on complete: emit "done" event with final message + usage
    ↓
save assistant message to conversation
```

**State Management:**

- **Server**: Conversation metadata stored in Supabase (active_plan_id, campaign context, conversation history)
- **Client**: React state in `useChat()` hook:
  - `messages`: Message array from server
  - `streamingContent`: Current text chunk being typed
  - `activePlanId`: Plan document ID from conversation metadata
  - `thinkingContent`: Streamed thinking text (from Claude/Gemini)
  - `pipelineSteps`: Progress events from tool execution (image generation, Meta sync, etc.)
- **Tool Results**: Emitted as SSE events, parsed and rendered as component overlays (ApprovalCard, PlanCard, etc.)

## Key Abstractions

**Tool System:**
- Purpose: Encapsulates AI-callable actions with structured inputs/outputs
- Examples: `proposePlanDocument`, `executeDirectImageEdit`, `analyzeAdPerformance`
- Pattern: Each tool is a factory function exported from `src/lib/ai/tools/` that returns a tool definition with schema + execute handler
- Return format: Structured JSON that maps to React components (e.g., plan object → PlanCard, image edit → preview)

**Approval Cards:**
- Purpose: Render tool results as propositions for user approval before execution
- Examples: `src/components/features/chat/ApprovalCard/` (campaign draft, image request, creative batch)
- Pattern: Tool returns structured data → SSE event → client renders component → user approves/rejects → sends confirmation back

**Proposal Pattern:**
- Purpose: AI proposes action → show card → user approves → persist + execute
- Examples: Campaign draft, plan document, image request, creative batch
- Used to enforce human-in-the-loop: never autonomous execution

**Intent-Driven Context:**
- Purpose: Load only relevant knowledge for the user's intent
- Examples: `detectCampaignIntent()` classifies into 10 intents → `getKnowledgeBlockForIntent()` returns domain text
- Pattern: Reduces prompt size, focuses AI reasoning, enables web search triggers

**Model Fallback Chain:**
- Purpose: Automatic retry across multiple models if primary fails
- Pattern: Define chain (e.g., `["claude-sonnet", "gpt-5.2", "gemini-2.5-pro"]`) → `streamTextWithFallback("chat")` tries each in order
- Supports: Rate limit, payment, quota, service unavailable errors

## Entry Points

**Web Entry:**
- Location: `src/app/page.jsx`
- Triggers: User navigates to `/`
- Responsibilities: Thin wrapper around `LandingPage` component; middleware redirects authenticated users to `/home`

**Platform Entry:**
- Location: `src/app/(platform)/home/[[...id]]/page.jsx`
- Triggers: Authenticated user navigates to `/home` or `/home/[conversationId]`
- Responsibilities: Render home page with optional conversation ID; handles chat UI, agent switching, sidebar

**Chat API Entry:**
- Location: `src/app/api/chat/stream/route.js`
- Triggers: Client POST with message, conversationId, agentType
- Responsibilities: Validate auth, rate limiting, context assembly, delegate to `streamHandler.js` for streaming

**Middleware Entry:**
- Location: `src/middleware.js`
- Triggers: All requests (matched by config)
- Responsibilities: Auth check for platform routes, allowlist enforcement (@blot.dev email), redirect unauthenticated users to landing

## Error Handling

**Strategy:** Try-catch at route level; emit error events via SSE; client shows error toast

**Patterns:**
- **Model failures**: Caught in `router.js` → retry next model in chain → throw if all fail
- **Tool execution**: Try-catch in tool handler → emit `{ type: "tool_error", error }` SSE event → client displays error card
- **Rate limiting**: `checkDailyLimit()` before stream starts → 429 response if exceeded
- **Auth**: Middleware redirects to landing; route returns 401 if no user
- **Validation**: Zod schemas in tool inputs; failed schema → tool error event

## Cross-Cutting Concerns

**Logging:** Console logs in critical paths (model selection, tool execution, errors); no persistent log service configured

**Validation:**
- Input validation: Zod schemas in tool definitions
- Auth: Middleware + route-level checks
- Rate limiting: Daily token counter per email in memory (resets daily)

**Authentication:** Supabase Auth (Google OAuth + Email) → JWT in cookie → middleware + route verification

**Rate Limiting:**
- Per-user daily token limit (checked before streaming)
- Implementation: In-memory counter in `src/lib/utils/rateLimit.js`
- Limits: Hard-coded by email pattern (no dynamic config)

---

*Architecture analysis: 2025-03-03*
