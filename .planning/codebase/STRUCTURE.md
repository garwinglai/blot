# Codebase Structure

**Analysis Date:** 2025-03-03

## Directory Layout

```
blot/
├── src/                          # Source code
│   ├── app/                      # Next.js App Router
│   │   ├── (platform)/           # Auth-protected route group
│   │   │   ├── home/[[...id]]/   # Main chat page (conversationId optional)
│   │   │   ├── ads/              # Campaign management (analysis, gallery, generator, etc.)
│   │   │   ├── brand/            # Brand kit, assets, competitors
│   │   │   ├── settings/         # User settings (Brand Kit, Assets, OAuth)
│   │   │   ├── outreach/         # Lead generation
│   │   │   └── layout.jsx        # Platform wrapper (nav, auth check)
│   │   ├── api/                  # API routes
│   │   │   ├── chat/stream/      # POST /api/chat/stream (main chat endpoint)
│   │   │   ├── plans/            # POST/GET /api/plans (plan CRUD)
│   │   │   ├── ads/              # Ad generation, editing, Meta sync
│   │   │   ├── conversations/    # Conversation CRUD
│   │   │   └── ...               # Other API routes
│   │   ├── auth/callback/        # OAuth callback
│   │   └── page.jsx              # Landing page (/)
│   │
│   ├── components/
│   │   ├── ui/                   # Reusable primitives
│   │   │   ├── Button/           # Button.jsx, SelectableChip.jsx, etc.
│   │   │   ├── Input/            # Input.jsx, TextArea.jsx, SearchInput.jsx
│   │   │   ├── Modal/            # Modal dialogs
│   │   │   ├── Icons/            # Icon components
│   │   │   ├── GradientTile/     # Gradient backgrounds
│   │   │   └── ...               # 30+ UI primitives
│   │   │
│   │   ├── layout/               # Layout wrappers
│   │   │   ├── CenteredLayout.jsx
│   │   │   └── SideNavLayout.jsx
│   │   │
│   │   └── features/             # Domain feature components
│   │       ├── home/             # Home page + chat interface
│   │       │   ├── HomePage.jsx
│   │       │   ├── HomePageLayout.jsx
│   │       │   ├── ChatInterface.jsx
│   │       │   ├── IdleView.jsx, ActiveView.jsx
│   │       │   ├── PlanBriefView/ (plan document display)
│   │       │   └── useHomePage.js (state + logic)
│   │       │
│   │       ├── chat/             # Chat-specific components
│   │       │   ├── ChatHistory/           # Message list
│   │       │   ├── ChatMessage/           # Message renderer (text, tool result)
│   │       │   ├── ChatInput/             # Input bar + toolbar
│   │       │   ├── ApprovalCard/          # Proposal approval UI
│   │       │   ├── PlanCard.jsx           # Plan document inline display
│   │       │   ├── PlanQuestionsCard/     # Plan questions UI
│   │       │   ├── AgentSwitchCard.jsx    # Agent suggestion
│   │       │   ├── ImageOptionsChoice.jsx # Image layout selector
│   │       │   └── ...Choice/             # Budget, audience, product image selectors
│   │       │
│   │       ├── ads/              # Ad management features
│   │       │   ├── CampaignGallery/
│   │       │   ├── AdEditor/
│   │       │   ├── PerformanceAnalysis/
│   │       │   └── ImageRecommendations/
│   │       │
│   │       ├── brand/            # Brand kit features
│   │       │   ├── BrandKitEditor/
│   │       │   ├── ColorPalette/
│   │       │   ├── LogoUpload/
│   │       │   └── VisualProfile/
│   │       │
│   │       ├── settings/         # Settings panels
│   │       │   ├── BrandKitPanel/
│   │       │   ├── AssetsPanel/
│   │       │   ├── OAuthSettings/
│   │       │   └── AccountSettings/
│   │       │
│   │       ├── landing/          # Landing page
│   │       │   ├── LandingPage.jsx
│   │       │   ├── Hero.jsx
│   │       │   ├── Features.jsx
│   │       │   └── CTASection.jsx
│   │       │
│   │       └── platform/         # Platform-wide
│   │           └── PlatformNav/  # Top navigation
│   │
│   ├── lib/                      # Shared logic
│   │   ├── ai/                   # AI system
│   │   │   ├── core/             # Model registry, router, context builder
│   │   │   │   ├── modelRegistry.js (6 models + fallback chains)
│   │   │   │   ├── router.js (generateTextWithFallback, streamTextWithFallback)
│   │   │   │   └── context.js (mention context builder)
│   │   │   │
│   │   │   ├── chat/             # Chat pipeline
│   │   │   │   ├── chat.js (chat, chatStream, chatStreamWithTools, generateTitle)
│   │   │   │   └── prompts.js (system prompt builder)
│   │   │   │
│   │   │   ├── prompts/          # Specialized prompt builders
│   │   │   │   ├── homeActionsPrompt.js (Blottie default)
│   │   │   │   ├── planAgentPrompt.js (Plan Agent)
│   │   │   │   ├── analystAgentPrompt.js (Analyst)
│   │   │   │   ├── campaignAnalysisPrompt.js (deep review)
│   │   │   │   └── index.js (exports)
│   │   │   │
│   │   │   ├── tools/            # AI tool definitions + implementations
│   │   │   │   ├── blotCampaignTools.js (tool assembler by agent type)
│   │   │   │   ├── proposalTools.js (campaign/adset/ad proposals)
│   │   │   │   ├── proposeImageRequest.js
│   │   │   │   ├── proposePlanDocument.js
│   │   │   │   ├── updatePlanDocument.js
│   │   │   │   ├── askPlanQuestions.js
│   │   │   │   ├── proposeCreativeBatch.js
│   │   │   │   ├── executeDirectImageEdit.js
│   │   │   │   ├── analyzeAdPerformance.js
│   │   │   │   ├── webSearch.js
│   │   │   │   └── buildPendingAction.js (pending action structure)
│   │   │   │
│   │   │   ├── agentRouter.js    # Agent switching suggestions
│   │   │   ├── thinkingPhrases.js (intent-based thinking messages)
│   │   │   ├── brand/            # Brand analysis (text, visual, logos)
│   │   │   ├── generation/       # Ad copy generation
│   │   │   ├── leads/            # Lead search query refinement
│   │   │   └── index.js (AI module exports)
│   │   │
│   │   ├── ads/                  # Ad business logic
│   │   │   ├── business/         # Campaign creation funnel + intent
│   │   │   │   ├── intentRouter.js (detect intent → knowledge → web search)
│   │   │   │   ├── detectCampaignIntent.js (10-intent classifier)
│   │   │   │   ├── funnelStateMachine.js (budget → brand → audience → images)
│   │   │   │   ├── knowledgeBlocks.js (domain-specific context by intent)
│   │   │   │   ├── BusinessProfile.js (user profile builder)
│   │   │   │   └── extractBusinessMetrics.js
│   │   │   │
│   │   │   ├── creative/         # Creative generation pipelines
│   │   │   │   ├── headlines.js
│   │   │   │   ├── descriptions.js
│   │   │   │   ├── imageCopy.js
│   │   │   │   └── creativeBatchGenerator.js
│   │   │   │
│   │   │   ├── draft/            # Campaign draft generation
│   │   │   │   ├── campaignDraftBuilder.js
│   │   │   │   ├── draftValidator.js
│   │   │   │   └── draftMergePlan.js
│   │   │   │
│   │   │   ├── strategy/         # Strategy selection
│   │   │   │   ├── strategyEngine.js
│   │   │   │   └── placementStrategy.js
│   │   │   │
│   │   │   ├── guardrails/       # Compliance + safety
│   │   │   │   ├── nicheGuardrails.js (prohibited niches)
│   │   │   │   ├── budgetGuardrails.js (minimum budgets)
│   │   │   │   └── complianceChecks.js
│   │   │   │
│   │   │   ├── pipeline/         # Multi-step workflows
│   │   │   ├── constraint/       # Ad constraints
│   │   │   ├── imageRequestSchema.js (Fal image request schema)
│   │   │   ├── layouts.js (ad layout definitions)
│   │   │   ├── typography.js (ad font/weight rules)
│   │   │   └── gradients.js (ad gradient palettes)
│   │   │
│   │   ├── brand/                # Brand analysis
│   │   │   ├── brandAnalyzer.js
│   │   │   ├── colorAnalyzer.js
│   │   │   ├── logoExtractor.js
│   │   │   └── buildBrandKit.js
│   │   │
│   │   └── utils/                # Shared utilities
│   │       ├── withAuth.js (auth check helper)
│   │       ├── rateLimit.js (token counter)
│   │       ├── sse.js (SSE formatting)
│   │       └── ...
│   │
│   ├── services/                 # External API integrations
│   │   ├── database/             # Supabase
│   │   │   ├── server.js (Supabase server client)
│   │   │   └── client.js (Supabase browser client)
│   │   │
│   │   ├── meta/                 # Meta Marketing API
│   │   │   ├── campaigns/        # Campaign CRUD
│   │   │   ├── adsets/           # Ad Set CRUD
│   │   │   ├── ads/              # Ad CRUD
│   │   │   └── insights/         # Performance metrics
│   │   │
│   │   ├── fal/                  # Fal.ai image generation
│   │   │   ├── generateImage.js
│   │   │   ├── inpaint.js (image editing)
│   │   │   ├── editLayer.js (text/layer editing)
│   │   │   └── queue.js (task tracking)
│   │   │
│   │   ├── exa/                  # Exa web search
│   │   ├── tavily/               # Tavily web search (alternative)
│   │   ├── firecrawl/            # Web scraping
│   │   ├── email/                # Resend email
│   │   ├── integrations/         # High-level workflows
│   │   │   └── meta/ (campaign push, sync)
│   │   │
│   │   ├── data-context.js       # Fetch user/brand/campaign context
│   │   ├── campaigns/            # Campaign persistence helpers
│   │   ├── masks/                # Image masking utilities
│   │   └── notion/               # Notion integration (experimental)
│   │
│   ├── hooks/                    # React hooks (SWR-based)
│   │   ├── chat/
│   │   │   ├── useChat.js (message state, SSE parsing)
│   │   │   └── useConversation.js (conversation switching)
│   │   │
│   │   ├── ads/                  # Campaign hooks
│   │   │   ├── useAds.js (campaign list, filter)
│   │   │   ├── useCampaignDraft.js
│   │   │   └── useAdInsights.js
│   │   │
│   │   ├── usePlan.js            # Plan document state
│   │   ├── useBrandKit.js        # Brand context
│   │   ├── useAuth.js            # Auth state
│   │   └── actions/ (SWR-based data fetching)
│   │
│   ├── contexts/                 # React contexts
│   │   ├── HomeNavContext.jsx (goHome() callback)
│   │   ├── AgentContext.jsx (active agent type)
│   │   └── ImageWorkspaceContext.jsx (image editor state)
│   │
│   ├── data/                     # Static data
│   │   ├── adLayouts.js (ad layout templates)
│   │   ├── adWireframes.json (wireframe definitions)
│   │   ├── navigation.js (nav config)
│   │   ├── integrations.js (integration config)
│   │   └── ...
│   │
│   ├── constants/                # App constants
│   │   ├── agents.js (agent definitions)
│   │   └── ...
│   │
│   ├── content/                  # CMS-like content
│   │   └── [domain]/             # Content by domain
│   │
│   ├── utils/                    # Misc utilities
│   │   └── [utility files]
│   │
│   └── middleware.js             # Auth + allowlist middleware
│
├── playbooks/                    # Domain decision logic (outside src)
│   ├── budgetStrategyPlaybook.js
│   ├── creativeDirectionPlaybook.js
│   ├── strategicAdvicePlaybook.js
│   ├── platformBestPracticesPlaybook.js
│   ├── productBudgetPlaybook.js
│   ├── educationPlaybook.js
│   └── ecommerceStrategyPlaybooks.js
│
├── config/                       # App config (outside src)
│   └── blotGuardrails.js (prohibited niches, budget floors)
│
├── supabase/                     # Database migrations
│   └── migrations/
│       └── 20260301_create_campaign_plans.sql
│
├── public/                       # Static assets
│   ├── images/
│   ├── logos/
│   └── textures/
│
├── .cursor/                      # Cursor IDE rules
├── .claude/                      # Claude context
├── docs/                         # Documentation
└── [config files]                # jsconfig.json, next.config.mjs, package.json, etc.
```

## Directory Purposes

**`src/app/(platform)/`:**
- Purpose: Auth-protected routes
- Contains: Page components, layout wrappers
- Key files: `layout.jsx` (PlatformNav wrapper), route pages

**`src/app/api/`:**
- Purpose: Backend API routes
- Contains: Request handlers, streaming endpoints, CRUD operations
- Key pattern: Thin validation wrapper → delegate to services + business logic

**`src/components/features/`:**
- Purpose: Domain-specific feature components
- Contains: Page shells, feature-level UI, logic per domain
- Organization: One folder per domain (home, chat, ads, brand, etc.)

**`src/components/ui/`:**
- Purpose: Reusable UI primitives
- Contains: Button, Input, Modal, Chip, Icon, and 30+ other components
- Rule: Each primitive lives in a folder; use before building custom

**`src/lib/ai/`:**
- Purpose: AI system (models, chat, tools, prompts)
- Contains: Model registry, streaming router, tool definitions, prompt builders
- Core: `core/` has models + fallback logic; `tools/` has executable tools

**`src/lib/ads/`:**
- Purpose: Ad-specific business logic
- Contains: Intent detection, funnel state, creative generation, guardrails
- Pattern: Pure functions + domain rules; no UI coupling

**`src/services/`:**
- Purpose: External API wrappers
- Contains: Supabase, Meta, Fal, Exa, Tavily, Firecrawl clients
- Rule: Services are thin wrappers around external SDKs; business logic lives in lib/

**`src/hooks/`:**
- Purpose: React hooks for data fetching (SWR)
- Contains: Chat, ads, plan, brand, auth data hooks
- Rule: All data hooks use SWR for caching + revalidation

**`playbooks/`:**
- Purpose: Domain decision logic (outside src for clarity)
- Contains: Strategic rules, budget strategies, creative direction
- Rule: Pure functions; no side effects; referenced by tools + prompts

**`config/`:**
- Purpose: Global configuration (outside src)
- Contains: Guardrails (prohibited niches, budget floors)
- Rule: Loaded at route time for validation

## Key File Locations

**Entry Points:**
- `src/app/page.jsx`: Landing page (/)
- `src/app/(platform)/home/[[...id]]/page.jsx`: Chat interface (/home or /home/[convId])
- `src/app/api/chat/stream/route.js`: Chat streaming API

**Configuration:**
- `jsconfig.json`: Path aliases (@/*, @/config/*, @/playbooks/*)
- `src/middleware.js`: Auth + allowlist routing
- `next.config.mjs`: Next.js config
- `.env.local`: Secrets (Supabase URL, API keys, etc.)

**Core Logic:**
- `src/lib/ai/core/modelRegistry.js`: Model definitions + fallback chains
- `src/lib/ads/business/intentRouter.js`: Intent detection + knowledge injection
- `src/lib/ai/tools/blotCampaignTools.js`: Tool assembler by agent type
- `src/services/data-context.js`: User/brand context loader

**Chat Pipeline:**
- `src/app/api/chat/stream/route.js`: Entry point
- `src/app/api/chat/stream/streamHandler.js`: SSE loop orchestrator
- `src/lib/ai/chat/chat.js`: chatStreamWithTools() implementation

**Plan Documents:**
- `src/lib/ai/tools/proposePlanDocument.js`: Plan document generator
- `src/lib/ai/tools/updatePlanDocument.js`: Plan refinement
- `src/hooks/usePlan.js`: Plan state + CRUD

**Ad Generation:**
- `src/lib/ads/creative/creativeBatchGenerator.js`: Batch creative generation
- `src/lib/ads/draft/campaignDraftBuilder.js`: Draft construction
- `src/lib/ai/tools/proposeImageRequest.js`: Image generation requests

**Testing:** None configured (no test framework)

## Naming Conventions

**Files:**
- **Hooks**: `use[Feature].js` (e.g., `useChat.js`, `usePlan.js`)
- **Components**: `ComponentName.jsx` (e.g., `Button.jsx`, `HomePage.jsx`)
- **Services**: camelCase + suffix (e.g., `generateImage.js`, `fetchCampaigns.js`)
- **Utils**: camelCase + descriptive (e.g., `rateLimit.js`, `sse.js`)
- **Constants**: `CONSTANT_NAME.js` or `[domain]Constants.js`
- **Playbooks**: `[domain]Playbook.js` (e.g., `budgetStrategyPlaybook.js`)

**Directories:**
- **Feature folders**: PascalCase, one per domain
- **Service folders**: camelCase by provider (e.g., `meta/`, `fal/`)
- **Utility folders**: camelCase by function (e.g., `brand/`, `creative/`)

**Exports:**
- **Default export**: Used for page/route components
- **Named exports**: Used for utilities, hooks, services (enables tree-shaking)
- **Barrel files**: `index.js` used for namespace exports (e.g., `src/lib/ai/index.js`)

## Where to Add New Code

**New Feature (end-to-end flow):**
1. **UI Component**: `src/components/features/[domain]/NewFeature/NewFeature.jsx`
2. **Logic**: `src/lib/[domain]/[logic].js` or existing business logic folder
3. **API Route**: `src/app/api/[domain]/route.js` if new endpoint needed
4. **Hook**: `src/hooks/[domain]/useNewFeature.js` for data management
5. **Context**: `src/contexts/NewFeatureContext.jsx` only if global state needed

**New Component (UI-only):**
- If reusable primitive: `src/components/ui/NewPrimitive/NewPrimitive.jsx`
- If feature-specific: `src/components/features/[domain]/NewComponent/`
- Follow folder structure: Component.jsx + optional sub-components + index.js

**New Tool (for AI execution):**
1. Create factory function: `src/lib/ai/tools/createNewTool.js`
2. Export from: `src/lib/ai/tools/blotCampaignTools.js` (register in buildAgentTools)
3. Add to appropriate agent: Blottie, Plan, or Analyst tools
4. Create SSE event handler in: `src/app/api/chat/stream/streamHandler.js` if new result type

**New API Route:**
1. Create: `src/app/api/[domain]/route.js` or `src/app/api/[domain]/[id]/route.js`
2. Import: Auth helper, services, business logic
3. Pattern: Auth check → validation → delegate to services/logic → respond

**Utilities:**
- Shared helpers: `src/lib/utils/[category].js`
- Service wrappers: `src/services/[provider]/[function].js`
- No service logic in utils; keep clear separation

**Playbook (decision logic):**
1. Create: `playbooks/[domain]Playbook.js`
2. Export: Pure functions (no side effects)
3. Use in: Tools, prompts, route handlers via require/import

## Special Directories

**`src/components/layout/`:**
- Purpose: Layout wrapper components (not feature-specific)
- Generated: No
- Committed: Yes
- Contains: `CenteredLayout`, `SideNavLayout`
- Usage: Wrap page content to enforce consistent spacing

**`src/lib/ai/core/`:**
- Purpose: AI infrastructure (models, router, context)
- Generated: No
- Committed: Yes
- Usage: Imported by all AI functions; don't modify model definitions without testing fallback chains

**`supabase/migrations/`:**
- Purpose: Database schema changes
- Generated: No
- Committed: Yes
- Rule: Never edit migrations after creation; create new migrations for schema changes

**`.next/`:**
- Purpose: Next.js build output
- Generated: Yes (by `npm run build`)
- Committed: No (in .gitignore)

**`node_modules/`:**
- Purpose: Installed dependencies
- Generated: Yes (by `npm install`)
- Committed: No (in .gitignore)

**`.env.local`:**
- Purpose: Local environment variables (secrets)
- Generated: Manual setup
- Committed: No (in .gitignore)
- Rule: Never commit; use example `.env.example` for documentation

**`public/`:**
- Purpose: Static assets (images, icons, textures)
- Generated: Manual upload
- Committed: Yes
- Served: At root path (e.g., `/images/logo.png` → `public/images/logo.png`)

---

*Structure analysis: 2025-03-03*
