# Blot — Agentic AI Marketing Platform

## What This Is

Blot is an agentic AI marketing platform — "Claude Code for marketing" — that helps eCommerce small business owners run paid ads on Meta. It features a chat-first interface where three specialized AI agents (Planner, Agent, Analyst) guide users through campaign planning, creative generation, and performance optimization. Users approve just enough to feel in control, see just enough to feel trust, and not one thing more.

## Core Value

An eCommerce SMB can go from "I want more sales" to a live, optimized Meta ad campaign — with expert-quality creative and strategy — through a single chat conversation, without understanding ad ops.

## Requirements

### Validated

- ✓ Multi-agent chat system (Agent Blot, Planner Blot, Analyst Blot) with streaming SSE — existing
- ✓ Agent routing with client-side regex detection and switch suggestions — existing
- ✓ Plan Agent intake with structured question cards (PlanQuestionsCard) — existing
- ✓ Plan document creation/update via `propose_plan_document` / `update_plan_document` tools — existing
- ✓ Deterministic campaign structure from playbooks (budget tiers, CTAs, creative mix, success metrics) — existing
- ✓ Creative batch generation (hooks, headlines, primary text, CTAs) via Ogilvy/Hormozi/Schwartz frameworks — existing
- ✓ Fal.ai image generation integration (Recraft v3, Flux Pro, Nano-banana-pro) with 4 aspect ratios — existing
- ✓ ImageRequest schema for structured image generation/editing — existing
- ✓ Meta Marketing API integration (campaigns, ad sets, ads, creatives) — existing
- ✓ Brand Kit with business profile, visual identity, and brand analysis — existing
- ✓ Web scraping (Firecrawl) and search (Exa, Tavily) — existing
- ✓ Intent detection with 10-intent classifier and knowledge block injection — existing
- ✓ Human-in-the-loop approval cards before any Meta action — existing
- ✓ Campaign pages with Meta performance data display — existing
- ✓ Asset library for product images (upload/drag into chat) — existing
- ✓ Model fallback chains across Claude, GPT, Gemini — existing

### Active

**Phase 1 — Simplified Intake & Expert Plan:**

- [ ] Reduce intake to ~4 user-facing questions: Goal (business outcome framing), Total Budget, Products (from assets/chat), Margin
- [ ] Blot silently decides campaign structure, targeting (broad default), placements, bid strategy, Advantage+ setup, A/B testing, attribution windows, audience expansion, optimization schedule
- [ ] Blot recommends campaign duration and daily budget from total budget with reasoning
- [ ] Blot recommends start date with reasoning
- [ ] Landing page URL: pull from Brand Kit, verify with user; use product page URLs for specific products
- [ ] AOV computed from selected product prices in Brand Kit; confirm with user
- [ ] Meta Pixel detection during Meta integration setup; Blot verifies pixel status in intake, adapts strategy for cold start vs existing data
- [ ] Plan presented as full-page document overlay with "Back to chat" button
- [ ] Per-section "Chat more about this" links in plan document — clicking returns to chat with section context
- [ ] Plan sections: Goal (business outcome, not Meta objective), Audience (human-readable description, not targeting params), Budget (what-you-get framing: "$280 over 2 weeks → estimated 5,000-12,000 reach"), Trust builders
- [ ] Trust builder: post-launch commitment ("I'll test multiple versions, cut what's not working within 48 hours, shift budget to what performs")
- [ ] Trust builder: projected outcome range based on similar businesses
- [ ] Trust builder: one smart business-specific insight showing Blot understands them
- [ ] Trust builder: continuation plan — what Blot will analyze and optimize as campaign runs
- [ ] Plan is a living document — updated throughout campaign lifecycle with performance data, actions taken, creative refreshes
- [ ] Local business detection: if detected, inform user this is out of scope for v1 and being worked on

**Phase 2 — Collaborative Creative Generation:**

- [ ] After plan approval, Blot proposes 2-3 creative concepts (angle + sample hook + visual direction + "why this works for you")
- [ ] Creative concepts dynamically curated per user/business case — search web for current best practices, use playbooks, never hallucinate
- [ ] Handle both cases: user knows what they want (holiday campaign, promo, brand awareness) AND user wants Blot to recommend
- [ ] User picks 1-2 concepts to develop
- [ ] User chooses image source: use their product photos (with edits) OR generate new images via Fal.ai
- [ ] Prompt improvement pipeline: model improves user's prompt before sending to Fal.ai models
- [ ] Consistent JSON schema for all image generation requests
- [ ] Right model selection: route to appropriate Fal model (Recraft for design/text, Flux for photorealistic, etc.)
- [ ] Image quality validation pipeline: auto-enhance uploaded photos (upscaling, lighting), reject unsalvageable
- [ ] Product photo editing: background removal, text overlay, compositing into lifestyle scenes
- [ ] Text overlay enforcement: <20% text on images — enforce in prompt AND post-check with vision model, regenerate if over limit
- [ ] Brand consistency: Brand Kit colors, fonts, logo placement reflected in generated images
- [ ] Static image ads for v1 (carousel, video deferred)
- [ ] Wire creative flow correctly across agents: Planner proposes concepts, Agent Blot generates images/copy
- [ ] Generated creatives (hooks, headlines, primary text, CTAs) paired with value statements that drive pain, benefit, urgency per campaign type

**Phase 3 — Campaign Pages & Connected Chat:**

- [ ] Campaign page chat: new conversation loaded with plan document + campaign performance data + campaign settings as context
- [ ] All 3 agents available in campaign page chat (Agent, Planner, Analyst)
- [ ] Plan document associated with campaign — persisted and accessible from campaign page
- [ ] Handle legacy campaigns without plans (graceful fallback)
- [ ] Analyst recommends optimizations with one-tap approval (pause underperforming ads, scale winners, adjust budget)
- [ ] Analyst detects creative fatigue from performance signals (CTR drop, rising CPM), triggers creative refresh
- [ ] Creative refresh: coordinated handoff — Analyst detects → auto-switch to Planner with performance context → Planner proposes new concepts informed by what worked/didn't → Agent generates → push to Meta
- [ ] Creative refresh extends original plan (new section/version), doesn't create separate plan
- [ ] Pause + edit for small campaign changes; new campaign option for major pivots
- [ ] Blot can execute any Meta API action via chat (pause, scale, kill, budget change, targeting change) with user approval
- [ ] Auto-fix rejected ads: Blot diagnoses rejection reason, generates compliant version, asks user to approve the fix

**Brand Kit & Integration Updates:**

- [ ] Brand Kit: add product price and margin per product
- [ ] Brand Kit: scrape website for product prices during setup
- [ ] Meta integration page: detect and verify Meta Pixel during account connection
- [ ] Store pixel status for strategy engine to use (cold start vs existing data)

### Out of Scope

- Local business geo-targeting — eCommerce focus for v1; inform user it's being worked on
- Carousel ads — static image ads only for v1
- Video/motion ads — static image ads only for v1
- Deep eCommerce platform integration (Shopify API, WooCommerce API) — platform agnostic, use website URLs
- Proactive Analyst notifications — on-demand only for v1; user asks "how are my ads doing?"
- Multi-campaign master plans — one plan per campaign for v1
- Mobile-native experience — web-first

## Context

- **Existing codebase**: Significant code already built on `gar/chat-funnel` branch including multi-agent system, plan documents, creative pipeline, Meta API integration
- **Current state**: Plan Agent intake works with 7 questions in 2 batches. Plan document creation/update functional. Creative batch generation exists but image approval pipeline is stub. Campaign pages exist with Meta data display.
- **Core tension driving design**: "The user needs to approve just enough to feel in control, see just enough to feel trust, and not one thing more." Blot is the expert — it makes ad ops decisions like an agency would.
- **Meta's Andromeda era (2025-2026)**: Creative diversity IS targeting. Advantage+ broad outperforms manual interest targeting by 7-23%. Campaign structure should be simple (1 campaign, 1 ad set, broad). Creative quality drives 70-80% of ad performance.
- **Proven frameworks**: Ogilvy (copy), Hormozi ($100M Offers), Schwartz (awareness levels), Meta best practices (2025-2026)
- **Agent responsibilities**: Planner = strategy & planning, Agent = execution & image generation, Analyst = performance analysis & optimization recommendations

## Constraints

- **Human-in-the-loop**: Require user approval before launching campaigns, changing budgets, modifying targeting, or killing campaigns. Never autonomous execution.
- **Deterministic over AI**: Budget math, tiers, CTAs, campaign structure, creative mix — always computed from playbooks, never AI-guessed.
- **No schema changes** without explicit instruction.
- **No new libraries** without explicit approval.
- **No business logic in client components** — keep it server-side.
- **50-80 lines max per file** — break into sub-components.
- **Brand Kit required** before campaign planning.
- **Meta account + Pixel** required before campaign execution.
- **Vercel Pro**: 5 minute max function duration.
- **Platform agnostic**: No deep eCommerce platform integration — use website URLs.

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Reduce intake to ~4 questions | SMBs don't know ad ops; Blot is the expert. Only ask what the user uniquely knows (goal, budget, products, margin). | — Pending |
| Broad targeting default for all eCommerce | Meta Andromeda data: Advantage+ broad outperforms interest-based by 7-23%. Creative diversity IS targeting now. | — Pending |
| Plan as living document | Plan persists across campaign lifecycle — updated with performance data, actions, creative refreshes. Becomes the context for campaign page chat. | — Pending |
| One plan per campaign | Clean mental model for SMBs. Portfolio view can come later. | — Pending |
| Creative concepts before full ads | Cheaper iteration (text-only concepts vs image generation), mirrors agency workflow, better output quality when direction is confirmed. | — Pending |
| Prompt improvement before Fal.ai | User prompts are often vague. Improving prompts produces dramatically better image output and consistency. | — Pending |
| Text overlay: enforce + post-check | Meta deprioritizes >20% text on images. Double enforcement (prompt constraint + vision model validation) prevents wasted ad spend. | — Pending |
| Analyst-triggered creative refresh | Fatigue is a data signal, not a calendar date. When user asks about performance, Analyst flags fatigue if detected, triggering creative refresh flow. | — Pending |
| Coordinated agent handoff for refresh | Analyst detects → Planner proposes new concepts with perf context → Agent generates → push to Meta. Each agent stays in their lane. | — Pending |
| Auto-fix rejected ads | SMBs don't understand Meta policies. Blot diagnoses rejection, generates compliant version, asks user to approve. Maintains expert positioning. | — Pending |
| New conversation on campaign page | Original planning convo could be hundreds of messages. Plan document IS the distilled context. Load plan + campaign data into fresh conversation. | — Pending |
| Platform agnostic (no Shopify API) | Products come from asset library or chat uploads. Website URLs for landing pages. Broadest compatibility. | — Pending |
| Static image ads only for v1 | Simplest format, bread-and-butter of Meta ads. Carousel and video deferred. | — Pending |
| Local business out of scope v1 | eCommerce ships everywhere — broad targeting works. Local needs geo-targeting complexity. Inform user it's coming. | — Pending |

---
*Last updated: 2026-03-03 after initialization*
