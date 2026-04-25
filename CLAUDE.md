# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What is Blot

Blot is an AI ad agency that must outperform human advertisers and traditional ad agencies. It's a chat-first platform where an AI creative director handles the full ads workflow — strategy, campaign creation, creative generation, targeting, budgeting, and performance analysis — with human-in-the-loop approval before execution.

**The bar:** Blot doesn't just automate ads. It must make better strategic decisions than a manual advertiser or a $3k/month agency. Better audience selection, better budget allocation, better creative judgment, better kill/scale/refresh timing. If Blot can't outperform agencies on strategy, it doesn't take off as a product.

## Commands

```bash
npm run dev          # Start dev server (Next.js)
npm run build        # Production build
npm run lint         # ESLint (next/core-web-vitals)
npm start            # Start production server
npm test             # Run vitest tests (one-shot)
npm run test:watch   # Run vitest in watch mode
```

Tests use **vitest**. Test files live alongside source in `__tests__/` directories
(e.g. `src/lib/ads/business/__tests__/*.test.js`). Run a single file with
`npx vitest run path/to/file.test.js`.

## Architecture

### Stack
- **Framework**: Next.js 15 (App Router), React 19, Tailwind CSS 4
- **Database/Auth**: Supabase (Postgres + Auth via Google OAuth / Email)
- **AI**: Vercel AI SDK 6.x → Claude Sonnet 4 (primary), o4-mini, GPT-5.2 (vision) with fallback chains
- **Image Generation**: Fal.ai (Flux models)
- **Web Scraping**: Firecrawl, Exa.ai (search)
- **Ads Platform**: Meta Marketing API
- **Payments**: Stripe
- **Deploy**: Vercel (Pro, 5 min max duration)

### Path Aliases (jsconfig.json)
- `@/*` → `./src/*`
- `@/config/*` → `./config/*`
- `@/playbooks/*` → `./playbooks/*`

### Source Layout

```
src/
├── app/                    # Next.js App Router
│   ├── (platform)/         # Auth-protected route group (home, settings, brand, ads, outreach)
│   ├── api/                # API routes
│   ├── auth/               # OAuth callback
│   └── page.jsx            # Landing page (thin wrapper)
├── components/
│   ├── ui/                 # Reusable primitives (Button, Input, Modal, Chip, etc.)
│   ├── layout/             # CenteredLayout, SideNavLayout
│   └── features/           # Domain feature components (home, chat, ads, brand, landing, etc.)
├── lib/
│   ├── ai/                 # AI system (chat pipeline, prompts, tools, model registry)
│   ├── ads/                # Ad business logic (intent, drafts, guardrails, strategy)
│   ├── brand/              # Brand analysis (colors, logos, visual profile)
│   └── utils/              # Shared utilities (rate limiting, etc.)
├── services/               # External API integrations
│   ├── meta/               # Meta Marketing API (campaigns, adsets, ads, insights)
│   ├── fal/                # Fal.ai image generation & editing
│   ├── firecrawl/          # Web scraping
│   ├── exa/                # Web search
│   ├── database/           # Supabase client
│   └── email/              # Resend
├── hooks/                  # Custom hooks (SWR-based data fetching)
├── contexts/               # React contexts (ImageWorkspace, HomeNav)
├── data/                   # Static data (ad layouts, wireframes, nav config)
├── constants/              # App constants
└── middleware.js            # Auth + allowlist route protection
config/
└── blotGuardrails.js       # Safety constraints (prohibited niches, budget floors)
playbooks/
└── *.js                    # Domain decision logic (budget, creative, placement, strategy)
```

### Key Data Flows

**Chat → Campaign Creation Pipeline:**
1. User message → `POST /api/chat/stream` → auth + rate limit check
2. `intentRouter` classifies intent (campaign_creation, performance_analysis, etc.) and loads knowledge blocks
3. `funnelStateMachine` tracks intake steps: budget → brand_kit → audience_type → product_images
4. AI calls tools sequentially (`ask_budget_confirm`, `ask_audience_type`, `propose_campaign_draft`)
5. Frontend renders ApprovalCards for each proposal step
6. On approval, draft persists to Supabase → syncs to Meta Marketing API

**AI Model System** (`src/lib/ai/core/`):
- `modelRegistry.js` defines models and fallback chains by tier (chat, fast, vision, premium)
- `router.js` orchestrates streaming with automatic model fallback on failure
- `chat.js` provides `chatStreamWithTools()` as the main chat entry point

**Tool System** (`src/lib/ai/tools/`):
- Tools are assembled in `blotCampaignTools.js` based on intent and funnel state
- Each tool returns structured data rendered as specific UI components (ApprovalCards, Choices)
- Tools: `propose_campaign_draft`, `propose_image_request`, `propose_creative_batch`, `ask_audience_type`, `ask_budget_confirm`, `ask_product_images`, `analyze_ad_performance`, `web_search`

**Intent Detection** (`src/lib/ads/business/`):
- `detectCampaignIntent.js` classifies into 10 intents with priority ordering
- `intentRouter.js` loads knowledge blocks and determines if web search is needed
- `funnelStateMachine.js` manages active/paused state for campaign creation flow

## Non-Negotiable Constraints

From `.claude/PRODUCTION-GRADE.md`:

- **Human-in-the-loop**: Require user approval before launching campaigns, changing budgets, modifying targeting, or killing campaigns. Never introduce autonomous execution.
- **Deterministic over AI**: Use deterministic systems for layout math, pixel positioning, and transformations. AI is for reasoning, creative direction, and copy generation.
- **No schema changes** without explicit instruction.
- **No new libraries** without explicit approval.
- **No business logic in client components** — keep it server-side.
- **Extend existing patterns** rather than inventing new ones.

## Design Philosophy

Blot's design bar is set by Steve Jobs and Dieter Rams. Apply these principles to every UI decision — chat, ApprovalCards, dashboards, settings, marketing pages.

**Jobs principles:**
1. **Design is how it works.** Aesthetics and function are the same thing. If it looks beautiful but the interaction is confusing, the design failed. Judge a component by what the user can do with it, not just how it renders.
2. **Simple is harder than complex.** Work hard to make thinking clean. The first version is usually too complex — strip it down until only the essential remains, then strip again.
3. **Start with the customer experience, work backward to the technology.** Never let what's easy to build dictate what the user sees. Decide the ideal interaction first, then figure out how to implement it.
4. **Say no to a thousand things.** Focus is a design discipline. Every feature, button, setting, or option you add is a tax on the ones that matter. Default to removing, not adding.
5. **Care about the parts nobody sees.** Loading states, empty states, error states, hover states, the spacing inside a card no one inspects. Quality is the sum of details users never consciously notice.
6. **Real artists ship.** Perfection that never ships is worth zero. Bias toward landing it, then iterating.

**Rams principles (the ones Jobs/Ive built on):**
- **Good design is as little design as possible.** Less, but better. Concentrate on the essential, omit the nonessential.
- **Good design is unobtrusive.** UI should be neutral and restrained — leave room for the user's own work and content.
- **Good design is honest.** Don't make a product appear more innovative, powerful, or valuable than it is. No fake gradients pretending to be depth, no skeuomorphic lies.
- **Good design is thorough down to the last detail.** Nothing arbitrary. Every pixel is a decision.
- **Good design is long-lasting.** Avoid trends. Trendy design is dated tomorrow.

**How to apply this in Blot specifically:**
- Chat is the primary surface — every ApprovalCard, every intake question, every notification must feel inevitable, not bolted on
- Prefer fewer, denser, more intentional components over more options
- When in doubt: remove a button, shrink a label, delete an explanation
- No AI slop patterns: no purposeless gradients, no excessive emoji, no decorative icons, no "AI shimmer" effects
- Plain language over jargon (this is already in feedback memory — applies here too)
- When you're tempted to add a tooltip, fix the label instead

## Code Conventions

From `.cursor/rules/architecture.mdc`:

- **50–80 lines max per file**. Break into sub-components when longer.
- **Component folders**: `ComponentName/ComponentName.jsx` with optional sub-components and `index.js` barrel export.
- **Routes are thin wrappers** — no layout/padding logic in `app/` route files.
- **Check `components/ui/` and `components/layout/`** before building new UI primitives.
- **Data hooks in `hooks/`**, external API calls in `services/`.
- **Use layout components** (`SideNavLayout`, `CenteredLayout`) — never add custom `px-*`, `py-*`, `max-w-*` directly to pages.
- All hooks use SWR for data fetching and caching.

## gstack

Use the `/browse` skill from gstack for all web browsing. Never use `mcp__claude-in-chrome__*` tools.

Available skills:
- `/plan-ceo-review` — CEO-perspective plan review
- `/plan-eng-review` — Engineering-perspective plan review
- `/review` — Code review
- `/ship` — Ship code
- `/browse` — Web browsing (use this instead of any chrome MCP tools)
- `/qa` — QA testing
- `/setup-browser-cookies` — Set up browser cookies for authenticated browsing
- `/retro` — Retrospective

## Environment Variables

Required in `.env.local`: Supabase URL + keys, OpenAI key, Anthropic key, Google AI key, Fal key, Firecrawl key, Exa key, Stripe keys + webhook secret, Meta app credentials, app URL.

## Skill routing

When the user's request matches an available skill, ALWAYS invoke it using the Skill
tool as your FIRST action. Do NOT answer directly, do NOT use other tools first.
The skill has specialized workflows that produce better results than ad-hoc answers.

Key routing rules:
- Product ideas, "is this worth building", brainstorming → invoke office-hours
- Bugs, errors, "why is this broken", 500 errors → invoke investigate
- Ship, deploy, push, create PR → invoke ship
- QA, test the site, find bugs → invoke qa
- Code review, check my diff → invoke review
- Update docs after shipping → invoke document-release
- Weekly retro → invoke retro
- Design system, brand → invoke design-consultation
- Visual audit, design polish → invoke design-review
- Architecture review → invoke plan-eng-review
