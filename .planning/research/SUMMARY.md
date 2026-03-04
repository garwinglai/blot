# Project Research Summary

**Project:** Blot -- Creative Generation Pipeline & Quality Validation
**Domain:** Agentic AI marketing platform (Meta ads for eCommerce SMBs)
**Researched:** 2026-03-03
**Confidence:** HIGH

## Executive Summary

Blot is building a subsequent milestone on top of a solid foundation: upgrading the image generation pipeline, adding quality validation, introducing upscaling, detecting Meta Pixel status, and adding product catalog scraping. Research confirms the entire capability expansion can be delivered with zero new npm dependencies — every feature maps to existing packages (`@fal-ai/client`, Vercel AI SDK, `@mendable/firecrawl-js`, Meta Graph API) via endpoint upgrades and new system prompts. The recommended approach follows three phases: (1) simplified intake with plan documents and pixel detection as foundational context, (2) the collaborative creative pipeline with quality validation and compliance checking built in from day one, and (3) campaign lifecycle management with the Analyst-to-Planner-to-Agent creative refresh loop tied together via the living plan document.

The central architectural recommendation is to treat the plan document as the single shared state across all three agents. Context loss during agent handoffs is the primary failure mode in multi-agent systems — research shows 41-86.7% failure rates when agents cannot share structured context. The fix is already implied in the existing architecture: every agent reads from and writes to the plan document, making it the canonical record of intent, performance history, creative versions, and action logs. This eliminates the need for any agent-to-agent message passing infrastructure while satisfying the non-negotiable human-in-the-loop constraint.

The two highest-risk areas are Meta API compliance and image quality consistency. Meta's Advantage+ API changed significantly in v25.0 (Q1 2026), deprecating legacy campaign creation methods that may still be in the codebase. This must be audited before any new phase work begins — broken campaign creation makes everything else irrelevant. On the creative side, AI image generation fails predictably in ways that damage SMB trust: wrong product colors, garbled text rendering, and lighting inconsistency across a batch. The defense is a server-side image pipeline (improve prompt -> select model -> generate -> vision validate -> retry) combined with a pre-submission copy compliance checker, both feasible without new libraries.

---

## Key Findings

### Recommended Stack

The milestone requires no new package.json dependencies. The only required changes are minor version bumps: `@fal-ai/client` from 1.8.1 to 1.9.4 (same API surface, new model endpoint support) and `@mendable/firecrawl-js` from 4.10.0 to 4.15.0 (same API surface, adds `.agent()` for domain-wide product discovery). Every new capability is delivered through endpoint string changes, new system prompts, and new utility modules within the existing architecture.

**Core technology additions:**

- **FLUX.2 [pro]** (`fal-ai/flux-2-pro`): Replaces `flux-pro/v1.1` as primary photorealistic generator — hex color control, enhanced text rendering, multi-reference via `@` symbol, zero-config quality. $0.03/MP.
- **FLUX.1 Kontext [pro]** (`fal-ai/flux-pro/kontext`): New addition for context-aware product photo editing — targeted local edits without affecting surrounding areas, no fine-tuning needed. Compute-based pricing.
- **FLUX.2 [pro] Edit** (`fal-ai/flux-2-pro/edit`): Multi-reference image editing (up to 10 references) — replaces `nano-banana-pro/edit`. $0.03/MP.
- **Recraft V4** (`fal-ai/recraft/v4/text-to-image`): Replaces Recraft v3 for design/marketing graphics — RGB color palette input aligns with Brand Kit, accurate text rendering, clean composition.
- **ESRGAN** (`fal-ai/esrgan`): Primary upscaler for user-uploaded product images — 1-8x scale, 6 model variants, cheapest at $0.001/compute-sec. AuraSR as fallback (fixed 4x). Clarity Upscaler only for premium retry after ESRGAN fails.
- **Vision quality validation**: Existing GPT-5.2 via Vercel AI SDK `generateText()` with image parts — no new library. Checks text overlay ratio (<20%), brand color presence, composition, blur.
- **Meta Graph API `/{adAccountId}/adspixels`**: Existing Meta API client with existing OAuth permissions — detects pixel status (`active`, `cold_start`, `stale`, `missing`) to inform campaign optimization strategy.
- **Firecrawl `/extract` + `/agent`**: Existing integration with product-specific JSON schema. Critical caveat: never pass Zod schemas directly (known `firecrawl` bug #1649); always convert to plain JSON Schema.

See full analysis: `.planning/research/STACK.md`

### Expected Features

Research confirms the competitive landscape requires table stakes features before differentiators. Blot's unique position — the only chat-first, agent-driven platform acting as expert advisor for eCommerce SMBs — is a genuine moat no competitor currently occupies. The risk is diluting it by adding form-based UIs or multi-platform support before the core is rock-solid.

Creative quality drives 70-80% of Meta ad performance (2025 data), and Meta's Andromeda algorithm means creative diversity IS targeting — broad targeting with diverse creatives outperforms manual interest targeting by 7-23%. This validates defaulting to broad/Advantage+ targeting and investing heavily in creative quality.

**Must have (table stakes):**
- Simplified intake: 4 questions max (goal, budget, product, margin) — SMBs abandon anything longer.
- Budget recommendation with contextual reasoning — SMBs' #1 question before starting.
- AI-generated copy (multiple variations) — baseline in 2026, Blot already has this via Ogilvy/Hormozi/Schwartz frameworks.
- AI-generated images with brand consistency — existing Fal.ai integration needs pipeline refinement.
- Multiple creative variations: 3-5 per concept with structured A/B axes.
- One-click Meta publishing with HITL approval — already exists, must stay.
- Ad rejection handling — Meta's AI reviewer rejects frequently; leaving users stranded kills trust.
- Basic performance summary: 4-5 metrics in business language (not ROAS, but "you made $4.52 per $1 spent").
- Campaign lifecycle controls (pause/resume/kill) — already exists.

**Should have (competitive differentiators):**
- Expert plan document with trust builders: projected outcomes, business-specific insight, continuation plan — $2,000 agency deliverable.
- Creative concept exploration before full generation — agency workflow, no competitor does this.
- Learning phase transparency: expectations set upfront in plan document that days 1-7 are investment.
- Performance explained in plain English — translates every metric to business outcomes.
- Living plan document updated with performance, actions, and creative refresh history.
- Analyst-triggered creative refresh with structured handoff to Planner — the full "agency in your pocket" loop.
- Meta Pixel status-aware campaign strategy — drives conversion vs. traffic optimization decision.
- Web-sourced creative intelligence (Firecrawl/Exa integration) — current trends inform concepts.
- Smart campaign duration and start date recommendation — removes another decision from SMBs.

**Defer to v2+:**
- Predictive creative scoring (HIGH complexity, needs training data or sophisticated heuristics).
- Multi-platform ads (different product with different API/creative/optimization logic per platform).
- Video/carousel ads (10x complexity; static still dominates eCommerce Meta).
- Proactive push notifications (needs user trust established before introducing anxiety triggers).
- Product catalog feed integration (couples Blot to specific platforms; contradicts platform-agnostic approach).
- White-label/agency features (different market, different infrastructure requirements).

See full analysis: `.planning/research/FEATURES.md`

### Architecture Approach

The existing thin-route, fat-service architecture with a single SSE streaming endpoint is the right pattern and should be extended, not replaced. Every new capability routes through `POST /api/chat/stream`. Context is loaded at `route.js` (the orchestrator), not inside tools. The plan document is the canonical shared state for all agents — route.js injects the full plan summary (current state + performance snapshots + creative versions + action log) into each agent's system prompt so that every agent has the same picture of campaign reality.

**New major components and their responsibilities:**

1. **Image Generation Pipeline** (`lib/ai/image/`): Four-file boundary — `improvePrompt.js`, `selectModel.js`, `validateImage.js`, `generateWithPipeline.js` (orchestrator). Called from the approval handler, not the chat stream. Emits SSE pipeline step events via the existing `emitSSE` callback. Never run synchronously inside the chat stream — will hit Vercel's 5-minute timeout.

2. **Living Plan Document Utilities** (`lib/ads/plan/`): Pure utility functions — `appendPerformanceSnapshot.js`, `appendActionLog.js`, `appendCreativeVersion.js`, `linkMetaCampaign.js`, `getPlanSummaryForContext.js`. Append to JSONB arrays within `plan_data`, no new DB tables. Called by Analyst after performance pulls, by Agent Blot after Meta actions, by Planner after creative refresh proposals.

3. **Meta Pixel Detection** (`services/meta/pixel.js` + `lib/ads/business/pixelStatus.js`): New thin service using existing Meta API client. Four statuses: `active`, `cold_start`, `stale`, `missing` — determines whether campaigns use conversion or traffic optimization. Called at OAuth completion, stored in `meta_integrations`, read by strategy engine and Planner prompt.

4. **Campaign Page Chat Context Loader** (extension to `route.js`): When `campaign_id` present in conversation metadata, load both Meta data AND the linked plan document. Build composite system prompt with performance data + plan summary + creative history + action log. Fresh conversation — plan document IS the context, not the 500-message planning chat history.

5. **Cross-Agent Handoff via Plan Document**: No new infrastructure. Analyst writes structured `refresh_trigger` to plan document when fatigue detected. Planner reads it as structured JSON input. Existing `agentRouter.js` detects handoff language. User approves the switch. The plan document is the messenger — no agent-to-agent communication infrastructure needed.

**Build order (Layer 0 = no dependencies, can build in parallel):**
- Layer 0: Plan utilities (`lib/ads/plan/`), pixel detection service, image pipeline leaf nodes (improvePrompt, validateImage)
- Layer 1: Image pipeline orchestrator (`generateWithPipeline`), plan context formatter (`getPlanSummaryForContext`), pixel integration in Meta setup flow
- Layer 2: Route.js campaign page context expansion, image pipeline tied into approval flow, Planner prompt pixel awareness
- Layer 3: Analyst fatigue detection + handoff prompts, creative refresh flow end-to-end
- Layer 4: Living plan document updates through full campaign lifecycle

See full analysis: `.planning/research/ARCHITECTURE.md`

### Critical Pitfalls

1. **Meta API v25.0 breaking changes (CRITICAL — pre-phase)** — Legacy Advantage Shopping Campaign API deprecated in v25.0. Any `smart_promotion_type` usage (`AUTOMATED_SHOPPING_ADS`, `SMART_APP_PROMOTION`) will break campaign creation with cryptic errors. Audit `services/meta/` against v25.0 spec before any phase work begins. Replace with the new lever-based Advantage+ system (`targeting_automation`, placement settings, bid strategy).

2. **AI-generated copy triggering Meta rejection (Phase 2)** — Meta's AI reviewer flags superlatives ("best," "guaranteed"), personal attribute language ("struggling with your weight?"), and misleading claims. Blot's Ogilvy/Hormozi/Schwartz frameworks emphasize urgency and pain-point language that triggers these exact flags. Build a pre-submission compliance checker before any copy reaches Meta. Maintain a blocklist updated quarterly from rejection data.

3. **Multi-agent context loss during handoffs (Phase 3)** — Research (arxiv 2503.13657) shows 41-86.7% multi-agent failure rates in production; 79% from coordination issues. For the Analyst-to-Planner creative refresh flow, agents proposing concepts that ignore performance data will destroy trust in the "expert" positioning. Prevention: Analyst writes structured `refresh_trigger` to plan document as JSON. Planner reads it as structured input, not inferring from chat history. Plan document is shared state — not message passing.

4. **Image generation inconsistency and product misrepresentation (Phase 2)** — Wrong product colors, garbled text rendering, lighting inconsistency across a batch, prompt overloading. Prevention: vision model validation comparing generated image to source product photo before presenting to user; route text-heavy creatives exclusively to Recraft V4; generate images WITHOUT embedded text and composite text programmatically (deterministic); use reference images and seed reuse within a batch; never mix Fal.ai models within one campaign batch.

5. **Silent budget waste through Meta's learning phase (Phase 1)** — At $10/day with a $20 CPA, campaigns never exit learning phase (need 50 conversions/week minimum). Users blame Blot. Prevention: calculate estimated daily conversions at user's budget level during intake. Set expectations explicitly in plan document: "Days 1-7 are the learning period — resist the urge to change anything." Query `effective_status` for LEARNING state before any Analyst optimization recommendation.

**Additional moderate pitfalls to manage:**
- Plan document staleness vs. actual Meta campaign state (Pitfall 6) — sync on every campaign page load; show discrepancy warnings.
- SSE stream reliability: persist to DB before emitting SSE for critical events; add client-side heartbeat (Pitfall 7).
- Over-automation eroding SMB trust: every automated decision needs a one-sentence "why" in business language (Pitfall 8).
- Meta API rate limits on batch operations: rate limit tracker + Batch API + aggressive caching (Pitfall 9).
- Vercel 5-minute timeout: never generate images synchronously inside the chat stream (Pitfall 10).

See full analysis: `.planning/research/PITFALLS.md`

---

## Implications for Roadmap

### Phase 0: Meta API Compliance Audit (PRE-PHASE — REQUIRED)
**Rationale:** Must precede all phase work. If campaign creation is broken by v25.0 deprecations, every subsequent phase produces a product that cannot deliver campaigns. Ten hours of audit now prevents weeks of emergency rework under user pressure.
**Delivers:** Verified working Meta API integration against v25.0 spec. Foundation for all campaign push operations.
**Addresses:** Pitfall 1 (Meta API version drift). Consider updating API version from v21.0 to v22.0 in `src/services/integrations/meta/oauth.js` as part of this work.
**Avoids:** Discovering broken campaign creation after building 3 phases of features.
**Research flag:** No additional research needed — PITFALLS.md and STACK.md have the specific deprecation details and migration path.

### Phase 1: Simplified Intake & Plan Document
**Rationale:** Foundational user experience. Everything downstream (creative generation, campaign management, performance analysis) depends on a plan document existing with the right structure. The plan document is also the canonical shared state for all agents — it must be established with the correct JSONB schema from the start (including fields for `performance_snapshots`, `action_log`, `creative_versions`, `meta_campaign_id` that Phases 2-3 will populate).
**Delivers:** Expert campaign plan with trust builders (projected outcomes, business insight, learning phase timeline, pixel-aware optimization strategy). The differentiating "wow moment" that converts users from tool skeptics to loyal users.
**Addresses:**
  - Simplified intake: ~4 questions max (goal, budget, product, margin)
  - Budget recommendation with contextual reasoning and learning phase timeline
  - Campaign duration and start date recommendation
  - Learning phase transparency (set expectations before users are disappointed)
  - Pixel detection driving conversion vs. traffic optimization choice
  - Plan document in business language, not ad ops jargon
**Implements:** Plan document utilities (`lib/ads/plan/`), pixel detection (`services/meta/pixel.js`, `lib/ads/business/pixelStatus.js`), plan context formatter (`getPlanSummaryForContext.js`), JSONB schema that supports future lifecycle appending
**Avoids:**
  - Pitfall 5: Budget/learning phase expectations built into plan document at creation
  - Pitfall 8: Plan presents every automated decision in business language with a one-sentence "why"
  - Pitfall 6: Plan JSONB structure designed for lifecycle updates from the start
**Research flag:** Standard patterns. FEATURES.md and ARCHITECTURE.md have detailed spec. No additional research-phase needed.

### Phase 2: Collaborative Creative Generation Pipeline
**Rationale:** Creative generation is the feature SMBs most associate with "AI for ads." But it is also the highest-risk phase for trust damage — wrong product colors, Meta rejections, and garbled text rendering undo all goodwill from a great plan document. Must be built with quality validation and compliance checking from day one, not retrofitted.
**Delivers:** Creative concept exploration (text-only, cheap iteration) -> user selects direction -> full image generation pipeline with quality validation and compliance checking -> structured A/B creative batch -> ad approval and Meta push.
**Addresses:**
  - Creative concept exploration before generation (agency workflow differentiator)
  - Brand consistency enforcement (colors, tone, logo placement)
  - Text overlay enforcement (<20% Meta threshold — critical for ad approval)
  - Multiple creative variations (3-5, structured A/B by axis)
  - Structured model routing: Recraft V4 for design/text-heavy, FLUX.2 Pro for photorealistic, Kontext for product photo editing
  - Product catalog scraping via Firecrawl for single product URLs
  - User image upscaling pipeline (ESRGAN primary, AuraSR fallback)
**Implements:** Image pipeline (`lib/ai/image/`: improvePrompt, selectModel, validateImage, generateWithPipeline), FLUX.2 Pro + Recraft V4 + Kontext endpoint updates in `services/fal/generate.js`, pre-submission copy compliance checker, Firecrawl product extraction with plain JSON Schema (not Zod)
**Avoids:**
  - Pitfall 2: Pre-submission compliance checker for superlatives, personal attributes, before/after language; image text overlay validation before Meta submission
  - Pitfall 4: Vision model validation against source product photo, reference image anchoring, seed reuse within batch, never mix models per campaign
  - Pitfall 10: Image generation queued as background job, never blocking the chat stream
  - Pitfall 7: Persist image results to DB before emitting SSE event
**Research flag:** Moderate complexity. Fal.ai model endpoints and schemas are well-documented in STACK.md. Firecrawl Zod bug is a known trap — use plain JSON Schema. No additional research-phase needed, but the pipeline orchestration pattern and background job approach for image generation warrant careful implementation planning.

### Phase 3: Campaign Pages, Lifecycle Management & Creative Refresh
**Rationale:** The campaign page with connected chat turns Blot from a campaign creation tool into an ongoing agency relationship. Requires Phase 1 (plan document established with correct JSONB schema) and Phase 2 (creative pipeline operational, `creative_versions` log populated) to be meaningful. The Analyst-to-Planner-to-Agent creative refresh loop is the "agency in your pocket" feature no competitor offers.
**Delivers:** Campaign page chat with full plan + Meta context loaded; Analyst performance analysis in plain English; learning phase gating on optimization recommendations; one-tap optimization approvals (HITL always); creative fatigue detection with structured handoff to Planner; auto-fix rejected ads flow; living plan document updates throughout campaign lifecycle.
**Addresses:**
  - Performance explained in plain English (differentiator)
  - Campaign page chat with composite plan + Meta context
  - One-tap optimization approvals (HITL required for every change)
  - Ad rejection auto-fix (critical retention feature)
  - Creative fatigue detection + refresh handoff (the complete agency loop)
  - Automated budget reallocation suggestions (HITL approval)
**Implements:** Campaign page context loader expansion in `route.js`, living plan document append utilities (performance snapshots, action log, creative versions), Analyst fatigue detection prompts, structured `refresh_trigger` pattern written to plan document, agent handoff via plan document (not message passing), Meta plan sync on campaign page load
**Avoids:**
  - Pitfall 3: Structured `refresh_trigger` in plan document eliminates context loss in Analyst-to-Planner handoff; plan document is shared state for all agents
  - Pitfall 5: Query `effective_status` for LEARNING state before any optimization recommendation
  - Pitfall 6: Sync plan with Meta API on campaign page load; surface discrepancy warnings visually
  - Pitfall 9: Rate limit tracker per ad account; batch API for multi-ad pushes; cache performance reads aggressively
  - Pitfall 12: Server-side agent validation — bias routing toward correct agent based on conversation state (active plan in draft -> Plan Agent)
**Research flag:** This phase needs `/gsd:research-phase` before detailed task planning. Analyst fatigue detection thresholds (CTR decline %, frequency caps), attribution window changes (1-day click/view removed January 2026), and the creative refresh handoff protocol all need validation against current Meta documentation. PITFALLS.md Phase 3 warnings section has dense detail that should be re-read during phase planning.

### Phase Ordering Rationale

- **Phase 0 (audit) is non-negotiable**: v25.0 breakage discovered after three phases of work is a trust-destroying emergency. It takes hours to audit now and could take weeks to debug under user pressure.
- **Phase 1 before Phase 2**: The plan document must exist with the correct JSONB schema before creatives can be generated — it carries brand constraints, hook strategy, ad copy direction, and pixel-aware optimization context that the creative pipeline reads. Building Phase 2 without Phase 1 means generating creatives with no strategic grounding and a schema that may need breaking changes later.
- **Phase 2 before Phase 3**: The Analyst-to-Planner creative refresh loop depends on `creative_versions` in the plan document (Phase 2 output). Campaign page chat with "creative history" context is empty without Phase 2 having run. Performance comparison (Analyst: "V1 CTR dropped 40%, V2 should avoid pain-point language") requires the creative version history.
- **Phase 3 is where the flywheel closes**: Three-agent coordinated lifecycle can only exist after a complete campaign (plan + creative + publish) has run through the system. This sequencing also explains why Phase 3 needs more research — it integrates all three agents, the plan document's full history, Meta's optimization API, and real-time fatigue signals simultaneously.

### Research Flags

**Needs research (`/gsd:research-phase`) before planning:**
- **Phase 3 (Campaign Lifecycle):** Analyst fatigue detection thresholds need validation against 2026 Meta benchmark data. Attribution window changes (1-day click/view removed January 2026) affect conversion counting. The structured `refresh_trigger` pattern needs detailed spec. Rate limiting strategy for batch Meta API operations needs implementation design before code starts.

**Standard patterns (skip research-phase):**
- **Phase 0 (Meta API Audit):** Deprecation details fully documented in PITFALLS.md and STACK.md. Implementation is straightforward field replacement.
- **Phase 1 (Intake + Plan):** Well-specified in existing PROJECT.md and FEATURES.md. ARCHITECTURE.md has detailed JSONB data structure. Only unknowns are product-specific (learning phase CPA benchmarks by vertical).
- **Phase 2 (Creative Pipeline):** Fal.ai endpoints and schemas fully documented in STACK.md. Image pipeline architecture fully specified in ARCHITECTURE.md. Only known trap is the Firecrawl Zod bug (already documented) — use plain JSON Schema.

---

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | HIGH | All model endpoints verified via fal.ai official model pages and npm. Package version details confirmed. Only MEDIUM area: Meta `adspixels` endpoint (confirmed via third-party sources; official Meta docs not directly accessible, but behavior matches existing codebase patterns exactly). |
| Features | MEDIUM-HIGH | Cross-referenced across 20+ competitor sources and industry reports. Competitive landscape verified. Anti-features backed by specific data (Meta Andromeda 7-23% improvement, etc.). |
| Architecture | HIGH | Based on direct analysis of existing codebase on `gar/chat-funnel` branch. Recommendations extend existing patterns, no new paradigms. Component boundaries follow established CLAUDE.md conventions. |
| Pitfalls | HIGH | 9 of 12 pitfalls rated HIGH confidence with official sources. Moderate-confidence pitfalls (plan staleness, SSE reliability, agent routing) based on direct codebase examination — all actionable with specific prevention strategies. |

**Overall confidence:** HIGH

### Gaps to Address

- **Meta `adspixels` endpoint schema**: Medium confidence. Validate with a live test call during Phase 0 audit. Low-risk given the API pattern matches existing codebase conventions exactly.
- **Firecrawl `/agent` endpoint stability**: The FIRE-1 agent (domain-wide product discovery) was added in v4.15.0. Less production-validated than `/extract`. Start with `/extract` for Phase 2 (single product URLs) and treat `/agent` (store-wide catalog) as a stretch goal pending stability confirmation.
- **FLUX.2 Pro hex color control**: Documented in fal.ai model page. Needs an empirical test render against Blot's Brand Kit color format to confirm the hex-in-prompt behavior is as reliable as documented.
- **Learning phase CPA benchmarks by vertical**: PITFALLS.md recommends calculating estimated daily conversions at user's budget. Industry CPA benchmarks vary significantly by eCommerce vertical. Present ranges ("$15-$35 for beauty eCommerce") rather than point estimates until Blot has its own dataset.
- **Attribution window impact on Analyst**: Meta removed the 1-day click/1-day view window in January 2026. The Analyst agent's conversion interpretation logic may need updating. Flag explicitly for Phase 3 research.
- **Predictive creative scoring feasibility**: AdCreative.ai claims 90% accuracy. Whether achievable with heuristics vs. ML for Blot's use case needs phase-specific research if prioritized post-launch.

---

## Sources

### Primary (HIGH confidence)

- [fal.ai FLUX.2 Pro](https://fal.ai/models/fal-ai/flux-2-pro) — Endpoint, pricing, hex color capabilities
- [fal.ai FLUX.2 Models Overview](https://fal.ai/flux-2) — All FLUX.2 variants and pricing
- [fal.ai FLUX Kontext Models](https://fal.ai/flux) — Kontext endpoint IDs and capabilities
- [fal.ai Recraft V4](https://fal.ai/models/fal-ai/recraft/v4/text-to-image) — V4 endpoint, RGB color input
- [fal.ai ESRGAN API](https://fal.ai/models/fal-ai/esrgan/api) — Full API schema, 6 model variants, scale 1-8x
- [fal.ai AuraSR](https://fal.ai/models/fal-ai/aura-sr) — Fallback upscaler endpoint
- [fal.ai Clarity Upscaler](https://fal.ai/models/fal-ai/clarity-upscaler) — Premium upscaling parameters
- [Vercel AI SDK Prompts Docs](https://ai-sdk.dev/docs/ai-sdk-core/prompts) — Image input format for vision
- [Firecrawl Extract Docs](https://docs.firecrawl.dev/features/extract) — Schema-based extraction, /agent endpoint
- [Firecrawl Zod Bug](https://github.com/mendableai/firecrawl/issues/1649) — Known Zod schema issue
- [Why Do Multi-Agent LLM Systems Fail? (arxiv 2503.13657)](https://arxiv.org/html/2503.13657v1) — MASFT taxonomy, 41-86.7% failure rates
- [Meta deprecates legacy campaign APIs v25.0](https://ppc.land/meta-deprecates-legacy-campaign-apis-for-advantage-structure/) — Breaking changes, unified Advantage+ structure
- [Meta API Rate Limits](https://www.adamigo.ai/blog/meta-api-rate-limits-vs-scalability) — Score-based system, batch strategies
- [Meta Ad Policies 2025-2026](https://favfly.com/post/meta-ad-policies) — Policy violations, account health
- [Meta Ads Attribution Window Changes 2026](https://www.dataslayer.ai/blog/meta-ads-attribution-window-removed-january-2026) — 1-day click/view removal
- [Existing codebase (`gar/chat-funnel` branch)](https://github.com/) — Architecture patterns, component map, direct examination
- [Jon Loomer: 19 Rules for Meta Advertising 2026](https://www.jonloomer.com/19-rules-of-successful-meta-advertising/) — Meta best practices

### Secondary (MEDIUM confidence)

- [Meta Ads API Guide (third-party)](https://admanage.ai/blog/meta-ads-api) — `adspixels` endpoint path confirmation
- [Competitive analysis: AdCreative.ai, Plai, Madgicx, Pencil, Predis.ai, Revealbot, Smartly.io](https://ad-times.com/best-ai-ad-creative-tools-ecommerce-2026/) — Feature landscape, positioning gaps
- [WeTracked: Advantage+ for Ecommerce 2026](https://www.wetracked.io/post/advantage-ecommerce) — Advantage+ 7-23% improvement data
- [Multi-Agent System Reliability (Maxim.ai)](https://www.getmaxim.ai/articles/multi-agent-system-reliability-failure-patterns-root-causes-and-production-validation-strategies/) — Stale state, handoff failure patterns
- [Anthropic: Multi-Agent Research System](https://www.anthropic.com/engineering/multi-agent-research-system) — Context engineering patterns
- [SSE Production Reliability](https://dev.to/miketalbot/server-sent-events-are-still-not-production-ready-after-a-decade-a-lesson-for-me-a-warning-for-you-2gie) — Proxy buffering, reconnection issues
- [Flux 2 Prompt Guide](https://fal.ai/learn/devs/flux-2-klein-prompt-guide) — Prompt structure, model-specific patterns
- [AI Brand Management: Maintaining Consistency (Typeface)](https://www.typeface.ai/blog/ai-brand-management-how-to-maintain-brand-consistency-with-ai-image-generators) — Style anchoring, brand kit integration
- [4 Common Marketing Automation Mistakes SMBs Make](https://smallbusinesscurrents.com/2025/10/01/4-common-marketing-automation-mistakes-smbs-make-and-tips-to-avoid-them/) — Over-automation, brand voice dilution

### Tertiary (LOW confidence — validate during implementation)

- Industry CPA benchmarks by eCommerce vertical — for learning phase budget projections; needs Blot's own dataset over time
- FLUX.2 Pro hex color inline prompt reliability — documented, needs empirical testing against Brand Kit colors
- FIRE-1 `/agent` endpoint production stability — v4.15.0 feature, less validated than `/extract`

---
*Research completed: 2026-03-03*
*Ready for roadmap: yes*
