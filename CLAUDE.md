# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What is Blot

Blot is an AI creative strategist and media buyer that works as a high-performing employee for the user. It handles the full ads workflow — strategy, campaign creation, creative generation, targeting, budgeting, and performance analysis — with human-in-the-loop approval before execution. Functionally it does what an ad agency does, but because the AI sits with the user, they don't need to hire one.

**The bar:** Blot must make better strategic decisions than a manual advertiser or a $3k/month agency. Better audience selection, better budget allocation, better creative judgment, better kill/scale/refresh timing. If Blot can't outperform agencies on strategy, it doesn't take off as a product.

## Who Blot is for (the avatar)

**Owner-operators doing $50k–$200k/month in revenue, product or service, who are already running their own Meta ads and are actively shopping for an alternative.**

- **Already advertising, self-taught, a few years in.** They know CTR, CPA, ROAS, the learning phase. Time-poor, not skill-poor. Never explain the basics at them; it reads as condescension and signals a toy.
- **Product AND service.** The service half runs lead campaigns, where cost per lead is meaningless without a close rate.
- **Why they're here:** too stretched to keep optimizing, rejected by agencies for spending under the ~$10k/mo minimum, or unwilling to pay a $3–5k retainer that is 40–60% of their spend.
- **They are evaluating, not onboarded.** Every early interaction is an audition for "can this thing actually think."

**Spend band: $150–$1,500/day, centered $300–$600/day.** This is not the $20/day beginner, and it decides which advice is even valid. Against the learning bar (daily budget ≈ 7.1 × target CPA) they *can* exit learning, run 2–3 ad sets, and reach per-ad readability in 2–4 weeks; they *cannot* afford incrementality or lift tests; and they *do* have real creative fatigue, so they need creative volume as an ongoing cadence rather than one-off refreshes.

**What earns their trust:** auditable reasoning they can check, catching the thing they missed, grading our own forecast out loud when it misses, and saying "wait, change nothing" when that is the right call.

## Commands

```bash
npm run dev          # Start dev server (Next.js)
npm run build        # Production build
npm run lint         # ESLint (next/core-web-vitals)
npm start            # Start production server
npm test             # Run vitest tests (one-shot)
npm run test:watch   # Run vitest in watch mode
```

Tests use **vitest**. Test files live in `__tests__/` directories alongside source. Run a single file with `npx vitest run path/to/file.test.js`.

## Architecture

### Stack
- **Framework**: Next.js 15 (App Router), React 19, Tailwind CSS 4
- **Database/Auth**: Supabase (Postgres + Google OAuth / Email)
- **AI**: Vercel AI SDK 6.x. Models and fallback chains live in [modelRegistry.js](src/lib/ai/core/modelRegistry.js): Claude Opus 4.8 and Sonnet 4.6 for analysis, Sonnet 4.6 for chat, Haiku 4.5 / o4-mini / Gemini for fast calls, GPT-5.2 and o4-mini via OpenRouter.
- **Image generation**: Fal.ai (nano-banana, Flux, Seedream). Video ads are coming soon; Blot makes none today
- **Web**: Firecrawl (scrape), Exa.ai (search)
- **Ads Platform**: Meta Marketing API
- **Payments**: Stripe
- **Deploy**: Vercel (Pro, 5 min max duration)

### Path Aliases (jsconfig.json)
- `@/*` → `./src/*`
- `@/playbooks/*` → `./playbooks/*`

### Source Layout

```
src/
├── app/
│   ├── (platform)/         # Signed-in app. The layout renders the workspace (rail + panel + chat) itself
│   ├── api/                # API routes. Chat entry: api/chat/stream/route.js
│   ├── start/              # Onboarding, before the account exists
│   ├── admin/              # Admin dashboard
│   └── page.jsx            # Landing page
├── components/
│   ├── ui/                 # Reusable primitives (Button, Input, Modal, Chip, etc.)
│   └── features/           # Domain components (chat, ads, platform panels, landing-v2, tutorial, etc.)
├── lib/
│   ├── ai/
│   │   ├── agents/         # blot (runBlot + simple/ tools and prompts), analyst, converse,
│   │   │                   # strategist, brand, titler
│   │   ├── core/           # modelRegistry, router
│   │   └── shared/         # chatRuntime/chatStreamUnified, voice, webSearch, etc.
│   ├── ads/                # Business logic (plan, creative, guardrails, strategy, research)
│   ├── billing/            # Credits, trial, plans
│   └── utils/              # Shared utilities
├── services/               # External APIs and server work (meta, fal, firecrawl, analysis, database, email)
├── hooks/                  # SWR-based data hooks
├── contexts/               # React contexts (Workspace, Tutorial, Canvas, Theme, Currency)
├── content/                # Copy and static content (landing, onboarding script, ad templates)
├── data/, constants/       # Static option lists and constants
└── middleware.js           # Auth + route protection
playbooks/*.js              # Domain reference data (benchmarks, compliance, placement, formats)
```

### Key Data Flows

**Chat turn:**
1. `POST /api/chat/stream` ([route.js](src/app/api/chat/stream/route.js)) handles auth, credits, context assembly (brand kit, campaign, panel, landing page) and mode classification.
2. [runBlot.js](src/lib/ai/agents/blot/runBlot.js) is the only LLM entry for chat. Per turn it derives state, builds the prompt (`buildSimplePrompt` or `buildSimpleCreativePrompt`) and the tool set (`buildSimpleTools` or `buildSimpleCreativeTools`). A campaign-pinned conversation (`metadata.campaign_id`) runs in analyze mode with the strict analyst block.
3. Streaming uses `chatStreamUnified` (SSE events) and persists assistant messages.

**Plan lifecycle:** Plans persist to the `campaign_plans` table (single source of truth). On push, the plan syncs to the Meta Marketing API.

**Tools** are composed in [buildSimpleTools.js](src/lib/ai/agents/blot/simple/buildSimpleTools.js), which pulls in the analyst, converse, strategist and image tool builders. Each tool returns structured data rendered as a specific UI component (ApprovalCards, Choices).

## Non-Negotiable Constraints

From `.claude/PRODUCTION-GRADE.md`:

- **Human-in-the-loop**: Require user approval before launching campaigns, changing budgets, modifying targeting, or killing campaigns. Never introduce autonomous execution.
- **Deterministic over AI**: Use deterministic systems for layout math, pixel positioning, and transformations. AI is for reasoning, creative direction, and copy generation.
- **No schema changes** without explicit instruction.
- **No new libraries** without explicit approval.
- **No business logic in client components** — keep it server-side.
- **Extend existing patterns** rather than inventing new ones.

## Design Philosophy

Blot's design bar is Jobs + Rams: less, but better. Every UI decision (chat, ApprovalCards, dashboards, marketing) follows these concrete rules:

- **Remove before adding.** Every feature, button, label, or option is a tax on the ones that matter. Default to deleting.
- **No AI slop.** No purposeless gradients, no decorative icons, no excessive emoji, no "AI shimmer" effects, no skeuomorphism.
- **Plain language, not jargon.** No em dashes or semicolons in UI copy. Dollar context on every metric. Explain terms users won't know.
- **Fix the label, not the tooltip.** If a label needs explaining, the label is wrong.
- **Chat is the primary surface.** Every ApprovalCard, intake question, and notification must feel inevitable, not bolted on.
- **Care about the parts nobody sees.** Loading, empty, error, hover states. Spacing inside cards no one inspects.

## Code Conventions

From `.cursor/rules/architecture.mdc`:

- **50–80 lines max per file**. Break into sub-components when longer.
- **Component folders**: `ComponentName/ComponentName.jsx` with optional sub-components and `index.js` barrel export.
- **Routes are thin wrappers** — no layout/padding logic in `app/` route files.
- **Check `components/ui/`** before building new primitives.
- **Data hooks in `hooks/`** (SWR), external API calls in `services/`.
- **No plan or spec files in the repo.** Plans that ship become code and commit messages. Decisions worth keeping go in memory.

## Environment Variables

Required in `.env.local`: Supabase URL + keys, OpenAI key, Anthropic key, Google AI key, OpenRouter key, Fal key, Firecrawl key, Exa key, Stripe keys + webhook secret, Meta app credentials, app URL.

## Skills

When a user request matches an available skill, invoke it via the Skill tool FIRST — don't answer directly or use other tools first.

Key routing:
- Bugs, errors, "why is this broken" → `investigate`
- Ship, deploy, push, PR → `ship`
- Code review → `review`
- QA test the site → `qa`
- Visual audit, design polish → `design-review`
- Architecture review → `plan-eng-review`
- Product brainstorm, "is this worth building" → `office-hours`

For web browsing, use `/browse` from gstack. Never use `mcp__claude-in-chrome__*` tools.
