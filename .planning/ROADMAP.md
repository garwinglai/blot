# Roadmap: Blot

## Overview

Blot's v1 milestone transforms the existing chat-first prototype into a complete campaign delivery pipeline: from a 4-question intake through an expert plan document, collaborative creative generation with quality validation, to a campaign page with ongoing performance analysis and creative refresh. The plan document is the single shared state across all three agents (Planner, Agent, Analyst), threading through every phase as the canonical record of strategy, creative history, and campaign performance.

## Phases

**Phase Numbering:**
- Integer phases (1, 2, 3): Planned milestone work
- Decimal phases (2.1, 2.2): Urgent insertions (marked with INSERTED)

Decimal phases appear between their surrounding integers in numeric order.

- [ ] **Phase 1: Foundation** - Meta API compliance audit, pixel detection, and Brand Kit product data
- [ ] **Phase 2: Simplified Intake** - 4-question intake flow with automated campaign decisions
- [ ] **Phase 3: Expert Plan Document** - Full-page plan with trust builders, business language, and living document schema
- [ ] **Phase 4: Creative Concept Exploration** - Concept proposals with angle, hook, visual direction before image generation
- [ ] **Phase 5: Image Generation Pipeline** - Prompt improvement, model routing, quality validation, and brand consistency
- [ ] **Phase 6: Creative Variations & Ad Assembly** - Structured A/B variations, copy compliance, and final ad packaging
- [ ] **Phase 7: Campaign Page Chat** - New conversation on campaign page with plan + performance context
- [ ] **Phase 8: Analyst Performance & Optimizations** - Plain English analysis, one-tap optimization approvals, Meta actions via chat
- [ ] **Phase 9: Creative Refresh & Ad Recovery** - Fatigue detection, coordinated agent handoff, and auto-fix rejected ads

## Phase Details

### Phase 1: Foundation
**Goal**: Meta API integration is verified against current spec, pixel status drives campaign strategy, and Brand Kit supports product-level pricing for AOV/margin calculations
**Depends on**: Nothing (first phase)
**Requirements**: BRND-01, BRND-02, BRND-03, BRND-04, BRND-05
**Success Criteria** (what must be TRUE):
  1. User can add price and profit margin per product in Brand Kit
  2. Brand Kit setup scrapes product prices from user's website automatically
  3. Meta Pixel status (active, cold start, stale, missing) is detected during Meta account connection and displayed in integration settings
  4. Campaign creation against the current Meta API version succeeds without deprecation errors
  5. Strategy engine reads pixel status to choose conversion vs. traffic optimization
**Plans**: 3 plans

Plans:
- [ ] 01-01-PLAN.md -- DB migration, product pricing UI, Brand Kit schema, Meta API v25.0 upgrade
- [ ] 01-02-PLAN.md -- Meta Pixel detection, status badge UI, strategy engine wiring
- [ ] 01-03-PLAN.md -- Price scraping pipeline for Brand Kit import

### Phase 2: Simplified Intake
**Goal**: Users answer 4 plain-language questions (goal, budget, products, margin) and Blot handles every campaign structure decision as the expert
**Depends on**: Phase 1
**Requirements**: INTK-01, INTK-02, INTK-03, INTK-04, INTK-05, INTK-06, INTK-07, INTK-08, INTK-09
**Success Criteria** (what must be TRUE):
  1. User states a business goal in plain language and Blot acknowledges it without exposing Meta objectives or ad ops terminology
  2. User provides a total budget and sees a recommended daily budget, campaign duration, and estimated reach with reasoning
  3. User selects products from their asset library or drops images into chat and Blot identifies them
  4. User confirms profit margin and sees AOV computed from selected product prices
  5. Blot recommends a start date and pulls the landing page URL from Brand Kit without the user needing to find it
  6. Blot silently decides campaign structure, targeting, placements, and bid strategy without surfacing any of it to the user
  7. If user describes a local business, Blot informs them this capability is being worked on
**Plans**: TBD

Plans:
- [ ] 02-01: TBD
- [ ] 02-02: TBD
- [ ] 02-03: TBD

### Phase 3: Expert Plan Document
**Goal**: Users see a full-page expert campaign plan in business language with trust builders that make Blot feel like a $2,000 agency deliverable
**Depends on**: Phase 2
**Requirements**: PLAN-01, PLAN-02, PLAN-03, PLAN-04, PLAN-05, PLAN-06, PLAN-07, PLAN-08, PLAN-09, PLAN-10, PLAN-11, PLAN-12
**Success Criteria** (what must be TRUE):
  1. Plan opens as a full-page overlay above chat with a "Back to chat" button
  2. Plan sections (Goal, Audience, Budget) use business outcomes and human-readable language -- no Meta objectives, targeting params, or ad ops jargon visible
  3. Plan includes all four trust builders: post-launch commitment, projected outcome range, business-specific insight, and continuation plan
  4. Plan includes learning phase expectations explaining why days 1-7 should not be changed
  5. User can click "Chat more about this" on any plan section and return to chat with that section's context pre-loaded
  6. Every automated decision in the plan has a one-sentence "why" in business language
  7. Plan document JSONB schema includes performance_snapshots, action_log, creative_versions, and meta_campaign_id fields from creation
**Plans**: TBD

Plans:
- [ ] 03-01: TBD
- [ ] 03-02: TBD
- [ ] 03-03: TBD

### Phase 4: Creative Concept Exploration
**Goal**: After plan approval, users explore creative directions as text-only concepts before committing to image generation
**Depends on**: Phase 3
**Requirements**: CRTV-01, CRTV-02, CRTV-03, CRTV-04, CRTV-15
**Success Criteria** (what must be TRUE):
  1. After approving the plan, user sees 2-3 creative concepts each with angle, sample hook, visual direction, and "why this works for your business"
  2. Concepts are curated per business using playbooks and web research -- not generic templates
  3. User can describe a specific campaign idea (holiday sale, promo) and Blot builds concepts around it, OR user can ask Blot to recommend
  4. User picks 1-2 concepts to develop and Blot proceeds to image generation for those concepts only
  5. Planner agent proposes concepts and Agent Blot generates the actual images/copy -- each agent stays in their lane
**Plans**: TBD

Plans:
- [ ] 04-01: TBD
- [ ] 04-02: TBD

### Phase 5: Image Generation Pipeline
**Goal**: Users get high-quality, brand-consistent ad images through a pipeline that improves prompts, routes to the right model, validates output, and handles both user photos and AI generation
**Depends on**: Phase 4
**Requirements**: CRTV-05, CRTV-06, CRTV-07, CRTV-08, CRTV-09, CRTV-10, CRTV-11
**Success Criteria** (what must be TRUE):
  1. User can choose to use their own product photos (with edits) or generate new images via AI
  2. User-uploaded photos are automatically upscaled and quality-validated before use in ads
  3. Product photos can have backgrounds removed, text overlaid, or be composited into lifestyle scenes
  4. AI-generated images reflect Brand Kit colors, fonts, and logo placement
  5. Images with more than 20% text coverage are automatically detected and regenerated
  6. Generated images use the right model for the job: Recraft for design/text-heavy, FLUX for photorealistic, Kontext for product editing
**Plans**: TBD

Plans:
- [ ] 05-01: TBD
- [ ] 05-02: TBD
- [ ] 05-03: TBD

### Phase 6: Creative Variations & Ad Assembly
**Goal**: Each selected concept produces multiple ad variations with structured A/B testing, compliant copy, and complete ad packages ready for Meta
**Depends on**: Phase 5
**Requirements**: CRTV-12, CRTV-13, CRTV-14
**Success Criteria** (what must be TRUE):
  1. Each concept produces 3-5 creative variations with one structured difference per variation (hook angle, image style, or CTA)
  2. Generated ad copy is scanned for Meta policy violations (superlatives, personal attributes, misleading claims) before submission and flagged copy is revised
  3. Each variation is a complete ad package: image paired with hook, headline, primary text, and CTA matched to campaign type
**Plans**: TBD

Plans:
- [ ] 06-01: TBD
- [ ] 06-02: TBD

### Phase 7: Campaign Page Chat
**Goal**: Each campaign has its own chat with fresh context loaded from the plan document and Meta performance data
**Depends on**: Phase 3, Phase 6
**Requirements**: LIFE-01, LIFE-02, LIFE-03
**Success Criteria** (what must be TRUE):
  1. Campaign page opens a new conversation pre-loaded with the plan document, campaign performance data, and campaign settings as context
  2. All 3 agents (Agent, Planner, Analyst) are available and switchable in the campaign page chat
  3. Plan document is accessible from the campaign page; legacy campaigns without plans show a graceful fallback instead of errors
**Plans**: TBD

Plans:
- [ ] 07-01: TBD
- [ ] 07-02: TBD

### Phase 8: Analyst Performance & Optimizations
**Goal**: Users get plain-English performance summaries and can approve optimization actions with one tap, with learning phase guardrails preventing premature changes
**Depends on**: Phase 7
**Requirements**: LIFE-04, LIFE-05, LIFE-09, LIFE-10, LIFE-12
**Success Criteria** (what must be TRUE):
  1. Analyst explains performance in business language ("You spent $150 this week and got 12 sales worth $680. That's $4.53 back for every dollar.")
  2. Analyst presents optimization recommendations (pause underperformers, scale winners, adjust budget) as one-tap approval cards
  3. Analyst checks learning phase status before recommending any changes and explains why no changes should be made during learning
  4. User can pause, scale, kill, or change budget for any campaign through chat with one-tap approval before execution
  5. User can make small campaign edits via pause-and-edit, or start a new campaign for major pivots
**Plans**: TBD

Plans:
- [ ] 08-01: TBD
- [ ] 08-02: TBD
- [ ] 08-03: TBD

### Phase 9: Creative Refresh & Ad Recovery
**Goal**: Blot detects creative fatigue and coordinates a full refresh across all three agents, and automatically diagnoses and fixes rejected ads
**Depends on**: Phase 8, Phase 5
**Requirements**: LIFE-06, LIFE-07, LIFE-08, LIFE-11
**Success Criteria** (what must be TRUE):
  1. Analyst detects creative fatigue from performance signals (CTR decline, rising CPM, frequency above threshold) and surfaces it to the user
  2. Creative refresh triggers a coordinated handoff: Analyst shares what worked and what did not, Planner proposes new concepts informed by performance data, Agent generates new creatives, and the result pushes to Meta with user approval at each step
  3. Creative refresh extends the original plan document (new creative_versions entry) rather than creating a separate plan
  4. When Meta rejects an ad, Blot diagnoses the rejection reason, generates a compliant replacement, and asks the user to approve the fix
**Plans**: TBD

Plans:
- [ ] 09-01: TBD
- [ ] 09-02: TBD

## Progress

**Execution Order:**
Phases execute in numeric order: 1 -> 2 -> 3 -> 4 -> 5 -> 6 -> 7 -> 8 -> 9

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Foundation | 0/3 | Not started | - |
| 2. Simplified Intake | 0/3 | Not started | - |
| 3. Expert Plan Document | 0/3 | Not started | - |
| 4. Creative Concept Exploration | 0/2 | Not started | - |
| 5. Image Generation Pipeline | 0/3 | Not started | - |
| 6. Creative Variations & Ad Assembly | 0/2 | Not started | - |
| 7. Campaign Page Chat | 0/2 | Not started | - |
| 8. Analyst Performance & Optimizations | 0/3 | Not started | - |
| 9. Creative Refresh & Ad Recovery | 0/2 | Not started | - |

---
*Roadmap created: 2026-03-03*
*Last updated: 2026-03-04*
