# Requirements: Blot

**Defined:** 2026-03-03
**Core Value:** An eCommerce SMB can go from "I want more sales" to a live, optimized Meta ad campaign — with expert-quality creative and strategy — through a single chat conversation, without understanding ad ops.

## v1 Requirements

Requirements for this milestone. Each maps to roadmap phases.

### Intake

- [x] **INTK-01**: User can state their business goal in plain language ("drive more sales") and Blot translates it to the correct Meta objective behind the scenes
- [x] **INTK-02**: User provides total budget and Blot recommends daily budget + campaign duration with reasoning ("$280 over 2 weeks → estimated 5,000-12,000 reach")
- [x] **INTK-03**: User selects products to promote from asset library or drops images into chat
- [x] **INTK-04**: User provides or confirms profit margin; AOV computed from selected product prices
- [x] **INTK-05**: Blot pulls landing page URL from Brand Kit and verifies with user; uses product page URLs for specific products
- [ ] **INTK-06**: Blot recommends campaign start date with reasoning (day-of-week patterns, learning phase)
- [x] **INTK-07**: Blot silently decides campaign structure (CBO, Advantage+), targeting (broad default), placements, bid strategy, A/B testing setup, attribution windows, audience expansion, optimization schedule — never surfaces these to user
- [ ] **INTK-08**: Blot detects and adapts strategy based on Meta Pixel status (active, cold start, stale, missing)
- [x] **INTK-09**: Local business detection: if detected, inform user this capability is out of scope for v1 and being worked on

### Plan Document

- [x] **PLAN-01**: Plan presented as full-page document overlay above chat with "Back to chat" button
- [x] **PLAN-02**: Plan Goal section shows business outcome ("Get more online orders") not Meta objective ("OUTCOME_SALES")
- [x] **PLAN-03**: Plan Audience section shows human-readable description ("Women in their late 20s to early 40s who care about skincare") not targeting parameters
- [x] **PLAN-04**: Plan Budget section shows what-you-get framing ("$280 over 2 weeks → estimated 5,000-12,000 people will see your ads")
- [x] **PLAN-05**: Plan includes trust builder: post-launch commitment ("I'll test multiple versions, cut what's not working within 48 hours, shift budget to what performs best")
- [x] **PLAN-06**: Plan includes trust builder: projected outcome range based on similar businesses ("expect to pay $2-5 per click")
- [x] **PLAN-07**: Plan includes trust builder: one smart business-specific insight ("Since you sell premium skincare, we'll lead with imagery over text")
- [x] **PLAN-08**: Plan includes trust builder: continuation plan — what Blot will analyze and optimize as campaign runs
- [x] **PLAN-09**: Plan includes learning phase expectations ("Days 1-7 are the learning period — resist the urge to change anything. Meta's algorithm needs this time to find your best audience.")
- [x] **PLAN-10**: Each plan section has a "Chat more about this" link that returns to chat with that section's context
- [x] **PLAN-11**: Plan is a living document — JSONB schema includes fields for performance_snapshots, action_log, creative_versions, meta_campaign_id from day one
- [x] **PLAN-12**: Every automated decision in the plan includes a one-sentence "why" in business language

### Creative Generation

- [ ] **CRTV-01**: After plan approval, Blot proposes 2-3 creative concepts — each with angle, sample hook, visual direction, and "why this works for your business"
- [ ] **CRTV-02**: Creative concepts are dynamically curated per user/business case using playbooks + web search for current best practices; never hallucinated
- [ ] **CRTV-03**: Blot handles both cases: user knows what they want (holiday, promo, brand campaign) AND user wants Blot to recommend
- [ ] **CRTV-04**: User picks 1-2 concepts to develop into full ads
- [ ] **CRTV-05**: User chooses image source: use their product photos (with edits) OR generate new images via Fal.ai
- [ ] **CRTV-06**: Prompt improvement model enhances user's prompt before sending to Fal.ai for better, more consistent output
- [ ] **CRTV-07**: Consistent JSON schema for all image generation requests with proper model routing (Recraft V4 for design/text, FLUX.2 Pro for photorealistic, Kontext for product editing)
- [ ] **CRTV-08**: Image quality validation: auto-enhance uploaded photos (upscaling via ESRGAN), vision model post-check for quality
- [ ] **CRTV-09**: Product photo editing: background removal, text overlay, compositing into lifestyle scenes
- [ ] **CRTV-10**: Text overlay enforcement: <20% text on images — enforce in generation prompt AND post-check with vision model; regenerate if over limit
- [ ] **CRTV-11**: Brand consistency: Brand Kit colors, fonts, logo placement reflected in generated images and copy tone
- [ ] **CRTV-12**: Multiple creative variations per concept (3-5) with structured A/B testing axes (vary one thing: hook angle, image style, CTA)
- [ ] **CRTV-13**: Pre-submission copy compliance checker: scan generated copy against Meta ad policies (no superlatives, personal attributes, misleading claims) before reaching Meta
- [ ] **CRTV-14**: Static image ads only for v1; generated creatives paired with hooks, headlines, primary text, and CTAs per campaign type
- [ ] **CRTV-15**: Creative generation wired correctly across agents: Planner proposes concepts, Agent Blot generates images/copy

### Campaign Lifecycle

- [ ] **LIFE-01**: Campaign page chat: new conversation loaded with plan document + campaign performance data + campaign settings as context
- [ ] **LIFE-02**: All 3 agents available in campaign page chat (Agent, Planner, Analyst)
- [ ] **LIFE-03**: Plan document associated with and accessible from campaign page; handles legacy campaigns without plans gracefully
- [ ] **LIFE-04**: Analyst presents performance in plain English ("You spent $150 this week and got 12 sales worth $680. That's $4.53 back for every dollar.")
- [ ] **LIFE-05**: Analyst recommends optimizations with one-tap approval: pause underperforming ads, scale winners, adjust budget, shift placement budget
- [ ] **LIFE-06**: Analyst detects creative fatigue from performance signals (CTR decline, rising CPM, frequency > 2.5-3.0) and triggers creative refresh
- [ ] **LIFE-07**: Creative refresh: coordinated handoff — Analyst detects → auto-switch to Planner with performance context (what worked/didn't) → Planner proposes new concepts → Agent generates → push to Meta
- [ ] **LIFE-08**: Creative refresh extends original plan (new creative_versions entry), doesn't create separate plan
- [ ] **LIFE-09**: Pause + edit for small campaign changes; new campaign option for major pivots
- [ ] **LIFE-10**: Blot can execute any Meta API action via chat (pause, scale, kill, budget change) with one-tap user approval
- [ ] **LIFE-11**: Auto-fix rejected ads: Blot diagnoses rejection reason, generates compliant version, asks user to approve the fix
- [ ] **LIFE-12**: Analyst checks learning phase status (`effective_status: LEARNING`) before recommending any optimization changes

### Brand Kit & Integration

- [x] **BRND-01**: Brand Kit: add product price and margin per product
- [x] **BRND-02**: Brand Kit: scrape website for product prices during setup
- [x] **BRND-03**: Meta integration page: detect and verify Meta Pixel during account connection
- [x] **BRND-04**: Store pixel status (active, cold_start, stale, missing) for strategy engine consumption
- [x] **BRND-05**: Upgrade Meta API version from v21.0 to v22.0+ as maintenance

## v2 Requirements

Deferred to future release. Tracked but not in current roadmap.

### Advanced Creative

- **CRTV-V2-01**: Predictive creative scoring — score creatives against known patterns before launch
- **CRTV-V2-02**: Carousel ad generation — multi-image format
- **CRTV-V2-03**: Video/motion ad creation — short-form video or animated content
- **CRTV-V2-04**: Programmatic text compositing on images — deterministic text overlay instead of AI-generated

### Platform Expansion

- **PLAT-V2-01**: Google Ads support
- **PLAT-V2-02**: TikTok Ads support
- **PLAT-V2-03**: Product catalog/feed integration (Shopify, WooCommerce APIs)

### Intelligence

- **INTL-V2-01**: Proactive Analyst notifications — automated check-ins and alerts
- **INTL-V2-02**: Cross-campaign portfolio view and budget optimization
- **INTL-V2-03**: Competitor ad analysis via Facebook Ad Library
- **INTL-V2-04**: Seasonal campaign recommendations based on calendar and industry trends

### Infrastructure

- **INFR-V2-01**: Local business geo-targeting support
- **INFR-V2-02**: White-label / agency features
- **INFR-V2-03**: Mobile-optimized experience

## Out of Scope

| Feature | Reason |
|---------|--------|
| Dashboard-first interface | Chat-first is the differentiator — dashboards are what overwhelms SMBs. Campaign page has simplified data view, not a dashboard. |
| Manual audience targeting controls | Meta Andromeda: broad + Advantage+ outperforms manual interest targeting by 7-23%. Exposing controls creates false sense of control while hurting performance. |
| Multi-platform ad management | Each platform has different APIs, creative specs, optimization logic. Doing one excellently beats three poorly. Meta-only for v1. |
| Autonomous campaign optimization | Blot's core value is human-in-the-loop trust. Autonomous actions terrify SMBs who feel they're losing control of money. Always suggest, never act alone. |
| Complex analytics/reporting | SMBs need "Is it working?", "What should I do?", "How much did I make?" — not 15-tab analytics. |
| Video/carousel ads | 10x complexity; static images are bread-and-butter of Meta eCommerce ads. |
| Proactive push notifications | Creates anxiety without actionable context for SMBs. On-demand analysis first, proactive later once trust established. |
| Product catalog feed integration | Couples Blot to specific platforms. Platform-agnostic approach (upload images, provide URLs) works with any eCommerce platform. |

## Traceability

Which phases cover which requirements. Updated during roadmap creation.

| Requirement | Phase | Status |
|-------------|-------|--------|
| INTK-01 | Phase 2: Simplified Intake | Complete |
| INTK-02 | Phase 2: Simplified Intake | Complete |
| INTK-03 | Phase 2: Simplified Intake | Complete |
| INTK-04 | Phase 2: Simplified Intake | Complete |
| INTK-05 | Phase 2: Simplified Intake | Complete |
| INTK-06 | Phase 2: Simplified Intake | Pending |
| INTK-07 | Phase 2: Simplified Intake | Complete |
| INTK-08 | Phase 2: Simplified Intake | Pending |
| INTK-09 | Phase 2: Simplified Intake | Complete |
| PLAN-01 | Phase 3: Expert Plan Document | Complete |
| PLAN-02 | Phase 3: Expert Plan Document | Complete |
| PLAN-03 | Phase 3: Expert Plan Document | Complete |
| PLAN-04 | Phase 3: Expert Plan Document | Complete |
| PLAN-05 | Phase 3: Expert Plan Document | Complete |
| PLAN-06 | Phase 3: Expert Plan Document | Complete |
| PLAN-07 | Phase 3: Expert Plan Document | Complete |
| PLAN-08 | Phase 3: Expert Plan Document | Complete |
| PLAN-09 | Phase 3: Expert Plan Document | Complete |
| PLAN-10 | Phase 3: Expert Plan Document | Complete |
| PLAN-11 | Phase 3: Expert Plan Document | Complete |
| PLAN-12 | Phase 3: Expert Plan Document | Complete |
| CRTV-01 | Phase 4: Creative Concept Exploration | Pending |
| CRTV-02 | Phase 4: Creative Concept Exploration | Pending |
| CRTV-03 | Phase 4: Creative Concept Exploration | Pending |
| CRTV-04 | Phase 4: Creative Concept Exploration | Pending |
| CRTV-05 | Phase 5: Image Generation Pipeline | Pending |
| CRTV-06 | Phase 5: Image Generation Pipeline | Pending |
| CRTV-07 | Phase 5: Image Generation Pipeline | Pending |
| CRTV-08 | Phase 5: Image Generation Pipeline | Pending |
| CRTV-09 | Phase 5: Image Generation Pipeline | Pending |
| CRTV-10 | Phase 5: Image Generation Pipeline | Pending |
| CRTV-11 | Phase 5: Image Generation Pipeline | Pending |
| CRTV-12 | Phase 6: Creative Variations & Ad Assembly | Pending |
| CRTV-13 | Phase 6: Creative Variations & Ad Assembly | Pending |
| CRTV-14 | Phase 6: Creative Variations & Ad Assembly | Pending |
| CRTV-15 | Phase 4: Creative Concept Exploration | Pending |
| LIFE-01 | Phase 7: Campaign Page Chat | Pending |
| LIFE-02 | Phase 7: Campaign Page Chat | Pending |
| LIFE-03 | Phase 7: Campaign Page Chat | Pending |
| LIFE-04 | Phase 8: Analyst Performance & Optimizations | Pending |
| LIFE-05 | Phase 8: Analyst Performance & Optimizations | Pending |
| LIFE-06 | Phase 9: Creative Refresh & Ad Recovery | Pending |
| LIFE-07 | Phase 9: Creative Refresh & Ad Recovery | Pending |
| LIFE-08 | Phase 9: Creative Refresh & Ad Recovery | Pending |
| LIFE-09 | Phase 8: Analyst Performance & Optimizations | Pending |
| LIFE-10 | Phase 8: Analyst Performance & Optimizations | Pending |
| LIFE-11 | Phase 9: Creative Refresh & Ad Recovery | Pending |
| LIFE-12 | Phase 8: Analyst Performance & Optimizations | Pending |
| BRND-01 | Phase 1: Foundation | Complete |
| BRND-02 | Phase 1: Foundation | Complete |
| BRND-03 | Phase 1: Foundation | Complete |
| BRND-04 | Phase 1: Foundation | Complete |
| BRND-05 | Phase 1: Foundation | Complete |

**Coverage:**
- v1 requirements: 53 total
- Mapped to phases: 53
- Unmapped: 0

---
*Requirements defined: 2026-03-03*
*Last updated: 2026-03-04 — Phase 2 (INTK) and Phase 3 (PLAN) marked complete*
