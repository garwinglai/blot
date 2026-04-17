# BLOT — Unified Plan & Source of Truth

> **Created:** 2026-04-14
> **Status:** Active — update after every phase completion
> **Branch:** `gar/full-agency-platform`
> **Launch Target:** 2026-04-24 (10 days)

## Progress Tracker

| Day | Date | Sub-phases | Focus | Status |
|-----|------|-----------|-------|--------|
| 1 | Apr 15 | 1A, 1B, 1C | Foundation: campaigns table, plan sync, sidebar | done |
| 2 | Apr 16 | 1D, 1E, 1F, 2A | Campaign cards, notifications, Meta sync, Meta push | done |
| 3 | Apr 17 | 2B | Token refresh, campaign sync | done |
| 4 | Apr 16 | 3A, 3B | Chat context injection, fresh data, enriched signals, unified analysis path | done |
| 5 | Apr 17 | 3C, 3D | Webhooks, email notifications, cron tracker | done |
| 6 | Apr 18 | 4A | Playbooks + lifecycle detection + chat injection mechanism | |
| 7 | Apr 19 | 4B, 4C, 4D, 4E | ABO/CBO, learning loop, thresholds, execution tools | |
| 8 | Apr 20 | 5A, 5B, 5C | Intake: single-page form, past campaigns, geo auto-detect | |
| 9 | Apr 21 | 6A, 6B, 6C, 6D | Creative: service templates, Fal.ai, review panel, quality gates | |
| 10 | Apr 22 | 7A, 7B, 7C, 7F | Campaign panel: list, funnel, recommendations, performance orb | |
| 11 | Apr 23 | 7D, 7E, 10A | Living document, post-test review, landing page | |
| 12 | Apr 24 | 10B, 10C, 11A, deploy | Billing gating, payment recovery, integration check, launch | |

**33 sub-phases total. Mark each day: done / partial / blocked / ahead.**

---

## 1. What Blot Is

Blot is an AI ad strategist and operator. It helps businesses strategize on running ads, then executes. Starting with Meta ads, Blot will be the AI that runs ads for businesses across platforms.

**Value proposition:**
- 10x simpler and faster than running ads yourself
- Outperforms ad agencies and solo founders/SMBs on strategy and results

**Why Blot can win:** Real-time data access, no emotional reactions, systematic testing with statistical rigor, compounding cross-user intelligence, instant creative velocity. Every feature serves one intention: helping businesses succeed through ads.

**The bar:** Blot doesn't just automate. It must make better strategic decisions than a human media buyer. Better audience selection, better budget allocation, better creative judgment, better kill/scale/refresh timing. If Blot can't outperform agencies on strategy, it doesn't ship.

### Hook Model (Nir Eyal) — Baked Into Every UI Decision

Blot must become a habit. Users should feel a pull to open Blot daily, not because we nag them, but because the product rewards them every time.

**Trigger → Action → Variable Reward → Investment**

**1. Trigger: "Are my ads wasting money right now?"**
The internal trigger is anxiety about ad spend. Every business owner feels it. Blot becomes the automatic answer.
- External triggers create curiosity, never give the full answer. Notifications say "Day 7 checkpoint: see results" not "Your CPA is $42." Force the open.
- Checkpoint messages vary in tone and content. Different language each time keeps it fresh.
- Email alerts for critical events only (ad rejected, budget exhausted). Don't spam.
- Key phases: 1E (notification pulse), 3D (email alerts), 7C (recommendation cards)

**2. Action: Open Blot → See the Answer Instantly**
Zero friction between trigger and reward. The simplest possible behavior.
- Campaign panel shows health at a glance (green/yellow/red dots). Instant relief or escalation.
- Chat answers in one message, not "let me check" → follow-up. One shot.
- Notification click → lands on the answer. New conversation with analysis pre-loaded + campaign panel open.
- No re-authentication friction. Sessions persist.
- Key phases: 3A (chat context), 7A (campaign list), 1E (notification navigation)

**3. Variable Reward: Something New Every Time**
Static dashboards kill habits. Blot interprets data differently each visit.
- **Tribe (social):** "Your campaign outperforms 78% of similar businesses on Blot." Benchmark comparisons.
- **Hunt (information):** New recommendation each time. Performance changes. Learnings. Insights the user couldn't get alone. "Your 25-34 female audience converts 3x better than 55+."
- **Self (mastery):** Checkpoint progression (Day 1 → 7 → 14 → 21). Campaign scorecard. Improvement trajectory across campaigns.
- Blot's recommendation card always has something to say — even "No changes needed. Your ads reached 12,000 people yesterday."
- Highlight what CHANGED since last visit, not just static numbers.
- Key phases: 7B (funnel with benchmarks), 7C (recommendations), 7D (activity timeline), 4C (learning loop)

**4. Investment: User Makes Blot Smarter**
Every action deepens the hook. More use = better product = harder to leave.
- Run a campaign → product learnings stored → next campaign starts smarter
- Approve/reject creatives → preference data → better generation next time
- Chat history → user signals extracted → Blot learns their priorities
- Campaign 1: full intake. Campaign 2: mostly pre-filled. Campaign 3: "Same setup as last time?"
- Show the investment visibly: "Blot has completed 3 campaigns for you. Average ROAS improving: 1.8x → 2.1x → 2.4x."
- Reference past investment explicitly: "Using your brand colors. Starting with benefit hooks (your best performer). CPA target set from your actual data."
- Key phases: 4C (learnings compound), 5A (pre-filled intake), 6C (creative preferences), 7D (visible learnings)

**Design rule:** Before shipping any UI component, ask: does this create a trigger, reduce action friction, deliver variable reward, or capture investment? If none, reconsider.

---

## 2. What's Built (Codebase Context)

This section documents every major system so future Claude sessions have truth, not assumptions.

### 2.1 Chat Pipeline

**Entry point:** `src/app/api/chat/stream/route.js` (743 lines)
- Auth + rate limit + conversation fetch (parallel)
- Three routing paths: bulk intake (short-circuit to plan gen), campaign analysis (deterministic analyst prompt), normal (mode classification)
- Mode classification: `src/lib/ai/classification/classifyMode.js` — deterministic fast paths (campaign ID → ANALYZE, bulk answers → PLAN, greeting → CONVERSE) + LLM fallback via `generateObjectWithFallback("fast")`
- System prompt: `src/lib/ai/prompts/buildUnifiedPrompt.js` (412 lines) — unified persona, mode-specific sections (plan/analyze/execute/converse), guardrails, brand context, seasonal context, learning signals, knowledge blocks
- Tool system: `src/lib/ai/tools/buildToolsForMode.js` — dynamically constructs tool set per mode. 18 tools total. Key tools: `proposePlanDocument` (plan creation), `proposePlanEdit` (plan editing), `analyzeAdPerformance` (campaign analysis), `confirmCampaignIntent` (intake trigger)
- Streaming: `src/app/api/chat/stream/streamHandler.js` — SSE events (chunk, thinking, plan_document, prompt_for_choice, tool_error), optimistic message emit, background DB persist
- Bulk intake: `src/app/api/chat/stream/bulkIntakeController.js` — when all intake answers submitted at once, skips AI streaming, directly calls `proposePlanDocument` with pre-computed context (calibrated metrics, pixel resolution, retargeting pool, user signals, resolved benchmarks)

**AI core:** `src/lib/ai/core/`
- `modelRegistry.js` — 6 models across 3 providers. Fallback chains: chat (Sonnet → GPT-5.2 → Gemini Pro), fast (o4-mini → Gemini Flash → Haiku), vision (GPT-5.2 → Gemini Pro → Sonnet)
- `router.js` — auto-fallback on 429/402/503/500, retry logic
- `chat.js` — `chatStreamWithTools()` is main entry. Disables thinking when tools present (SDK compatibility). Multi-step fallback if tool calls produce no follow-up text.

**Frontend chat:** `src/hooks/chat/useChat.js` (709 lines) — manages messages, intake state, streaming, plan rendering. SSE event parsing. Intake pause/resume with auto-save to conversation metadata.

### 2.2 Campaign Strategy Engine

**Plan generation:** `src/lib/ai/tools/proposePlanDocument.js`
- All strategic decisions are DETERMINISTIC (not AI-generated):
  - Objective: user-selected during intake
  - Optimization event: PURCHASE if weekly purchases >= 5, else ADD_TO_CART
  - Ad set structure: `buildCampaignStructure()` — 1 broad ad set default, additional lookalike (if 500+ matches) and retargeting (if 1000+ pixel visitors) with budget splits
  - Success metrics: `targetROAS = 100 / margin%`, `targetCPA = AOV × margin%`
  - Profitability: `computeProfitabilityCheck()` — impressions × CTR × CVR pipeline, green/amber/red verdict with 15% buffer
  - Learning phase: `learningPhaseViabilityCheck()` — 50 events/week rule, business-model-aware objective recommendations
  - Creative capacity: `computeCreativeCapacity()` — CPA × 2.5 per creative, capped by tier
  - Game plan: `buildGamePlan()` — checkpoints at day 1/3/7/14/21/28, contingencies (CPA >150%, zero conversions day 5, frequency >3)
  - Decision whys: `buildDecisionWhys()` — structured enums for every decision

**Budget math:** `src/lib/ads/business/`
- `mathHelpers.js` — break-even CPA/ROAS from margin + AOV
- `computeBudgetImpact.js` — full funnel simulation with seasonal multiplier
- `budgetComputation.js` — duration inference from total budget, reach estimation from CPM range
- `profitabilityCheck.js` — ROAS vs break-even with verdict system
- `tiers.js` — tier_0 (<$30/day), tier_1 ($30-100), tier_2 ($100-300), tier_3 ($300+). All currently lock to 1 ad set, ADVANTAGE_PLUS.

**Playbooks:** 30 files in `playbooks/`. All research-backed with PLAYBOOK_META (last reviewed, next review, sources). Key: budgetStrategyPlaybook (Meta 50-event rule, scaling 10-20%), campaignStructurePlaybook (30/70 testing/scaling split — NOT IMPLEMENTED in plan gen), benchmarks (WordStream/Triple Whale 2025), creativeFatiguePlaybook (frequency >3), statisticalSignificancePlaybook (p<0.05, 15% outperformance).

**Guardrails:** `config/blotGuardrails.js` — prohibited content, sensitive niches, must-not-do list. Prompt-level enforcement only (no runtime validator).

### 2.3 Monitoring Pipeline

**Daily cron:** `src/app/api/cron/sync-metrics/route.js` → `src/services/analysis/processUser.js`
- Runs 6am UTC for all active Meta integrations
- Per-user pipeline: refresh token → sync Meta metrics → sync Shopify orders → build profile → per-campaign (score health → diagnose → evaluate ads/adsets/budget → build lifecycle actions → detect phase transitions → create notifications) → evaluate checkpoints → record outcomes

**Health scoring:** `src/services/analysis/scoring/` — 6 signals:
1. Break-even: actual ROAS vs target (±10% tolerance)
2. Benchmark: CTR/CPC/ROAS vs industry (120% above, 50% below)
3. Trajectory: 7-day rolling avg vs prior 7 days (±5% tolerance)
4. Funnel: CTR + CVR vs benchmarks, mid-funnel bottleneck detection
5. Segment: per-breakdown CPA vs reference (1.5x = wasteful, 0.5x = high-performing)
6. Creative: chi-square test across ads (p<0.05, 500+ impressions)
- Composite: healthy (all green), watch (1 bad), warning (2+ bad or break-even below), critical (break-even below AND declining/bottleneck)

**Diagnosis:** `src/services/analysis/diagnosis/` — 10 rules with 3 safety gates (learning gate, minimum data gate, cold start observe-only gate). Rules: learning_hold, statistically_dead, landing_page_problem, checkout_friction, creative_fatigue, audience_saturation, demographic_waste, placement_waste, margin_issue, scale_opportunity.

**Lifecycle actions:** `src/services/campaign/` — 7 action types: kill_ad (chi-square), kill_adset, promote_winner, scale_budget (+15%, requires 1.5x ROAS, 7+ days, 3+ days since last), reduce_budget (revert if CPA +15% post-scale), refresh_creative (brief only), test_new_angle (NOT WIRED).
- Approval: `src/app/api/lifecycle-actions/route.js` — atomic claim, pre-metrics snapshot, execute on Meta, decision_log entry, audit trail append.

**Checkpoints:** `src/services/analysis/evaluateCheckpoints.js` — scheduled (day 1/3/7/14/21/28) + daily contingencies (CPA >150% for 3 days, zero conversions day 5, creative fatigue frequency >3). Variance tolerance widens for young campaigns (day 1: ±36%, day 14+: ±20%).

**Product learnings:** `src/services/analysis/writeProductLearnings.js` — winning/losing angles, actual vs projected variance, CPA/ROAS trajectory vs previous campaign, next recommendation.

### 2.4 Meta Integration

**Service layer:** `src/services/meta/` — Complete CRUD for campaigns, ad sets, ads, creatives. Insights with breakdowns (age, gender, country, placement, device). Custom audiences (customer list + website/lookalike). Async deep copy with polling. Pixel validation.

**CRITICAL GAP:** `src/app/api/plans/[id]/push/route.js` does NOT create campaigns on Meta. Only updates plan status to "pushed". The `createCampaign()`, `createAdSet()`, `createAd()`, `createCreative()` functions exist in the service layer but are not called from the push endpoint.

**OAuth:** `src/services/integrations/meta/oauth.js` — exchange code → short-lived token → long-lived token (60-day). NO token refresh implemented. Tokens will expire silently.

### 2.5 Creative Pipeline

**Rendering:** `src/services/creative/` — `renderCreativeBatch()` → `resolveImages()` → `prepareImages()` (Fal.ai bg removal) → `buildVariationMatrix()` (hooks × images × CTAs × aspect ratios, round-robin template selection) → `renderAd()` (Puppeteer screenshot of React template) → `qualityGates()` (resolution, contrast, brand color).

**Fal.ai:** `src/services/fal/` — Only background removal (`fal-ai/birefnet`) implemented. No image generation, editing, or upscaling.

**Templates:** `src/services/creative/templateRegistry.js` — Limited template diversity. Each template is a React component rendered as HTML. Templates: BoldHookProduct, UgcStyle, and a few others.

### 2.6 Frontend Architecture

**Layout:** `src/app/(platform)/layout.jsx` — OnboardingGuard → WorkspaceProvider + CanvasProvider → TopBar + AppSidebar + WorkspaceShell

**Sidebar:** `src/components/features/platform/AppSidebar/` — Campaigns, Assets (with Products tab), Canvas, BrandKit. Settings in panel.

**Panels:** `src/components/features/platform/ContextPanel.jsx` — dynamic imports: CampaignsPanel, AssetsPanel, CanvasPanel, BrandKitPanel, SettingsPanel, PlanPanel. Valid types: campaigns, assets, canvas, brandkit, settings, plan.

**WorkspaceShell:** Two-column animated layout. Panel + persistent chat. Flex ratios adjust by panel type.

**Campaign panel:** `src/components/features/ads/AdCampaign/` — fetches from Meta API directly (not from DB). Shows PerformanceMetrics, HealthScoreBars, DiagnosisActionsSection, EnrichedFunnel, TopSegments, Demographics.

**Notification bell:** `src/components/features/platform/NotificationBell/` — 60s polling, unread count badge, dropdown list, click marks read.

**Onboarding:** `src/components/features/onboarding/OnboardingFlow/` — 7 steps: website-url → [shopify-products] → connect-meta → connect-canva → brand-source → [scraped-images] → review. Background Firecrawl + Shopify hydration.

**Intake:** `src/components/features/chat/IntakeQuestionBlock/` — 7 steps: product_pick → product_details → historical_data → geo → customer_list → budget → confirm. Each step is a card component.

### 2.7 Database Schema (Key Tables)

- `conversations` — id, user_id, title, metadata (JSONB: campaign_id, intake_state, active_plan_id, discovery_intent)
- `chat_messages` — id, conversation_id, role, content, tokens, metadata (JSONB: plan_id, plan_data, prompt_for_choice, pending_action)
- `campaign_plans` — id, user_id, conversation_id, status (draft/approved/images_pending/ready/pushed), plan_data (JSONB), campaign_id (Meta ID), version, audit_log, current_phase, viability
- `creative_experiments` — id, user_id, plan_id, angle_id, hooks[], headlines[], ctas[], status
- `generated_ads` — id, user_id, experiment_id, image_url, storage_path, status, quality_scores, angle, template_id
- `ad_layers` — id, ad_id, layer_order, layer_type, transform (JSONB), image_url
- `campaign_metrics_daily` — user_id, date, entity_type, entity_id, campaign_id, spend/impressions/clicks/conversions/roas/ctr/cpc/cpm/frequency
- `campaign_funnel_daily` — user_id, date, ad_id, campaign_id, impressions/link_clicks/lpv/atc/checkouts/purchases
- `campaign_health_scores` — user_id, campaign_id, 6 signal JSONBs, composite_health
- `diagnosis_results` — user_id, campaign_id, rule_key, severity, title, prescription, status
- `lifecycle_actions` — user_id, campaign_id, entity_type, entity_id, action_type, severity, reasoning, status
- `decision_log` — user_id, campaign_id, diagnosis_id, pre_metrics, post_metrics, outcome
- `plan_checkpoints` — plan_id, checkpoint_day, checkpoint_type, projected_metrics, actual_metrics, variance, assessment
- `product_learnings` — user_id, product_id, winning_angles, losing_angles, actual_metrics, projected_metrics, variance
- `platform_benchmarks` — ad_platform, industry, business_type, aov_bracket, budget_bracket, objective, metrics (p25/median/p75)
- `notifications` — user_id, campaign_id, title, body, type, is_read
- `business_profiles` — user_id, business_name, industry, website_url, business_type, service_area
- `products` — user_id, title, price_cents, margin_percent, images
- `assets` — user_id, name, storage_path, category, image_url
- `user_integrations` — user_id, platform, access_token, token_expires_at, metadata

### 2.8 Completed Work (Historical Reference)

- **Strategy Phase Build (Phases 0-6):** Profitability math, budget UI, past campaign blending, audience intake, pixel validation, retargeting, plan brief polish. 336 tests. COMPLETE.
- **Strategy Pipeline Overhaul v2 (Phases 1-2):** Bug fixes, schema migrations, cross-platform prep. COMPLETE. Phases 3-7 SUPERSEDED by this unified plan.
- **Unified Agent Refactor:** Single "Blot" agent, LLM mode classifier, execute mode removed. COMPLETE.
- **Budget Pacing Overhaul + Budget Step Redesign:** Two-phase learning model, optimization event selection, budget as constraint. COMPLETE.
- **Plan Brief Redesign (Phase 6):** VerdictHero, StrategySection, GamePlanSection, ShowTheMath, CreativeCapacityCard. COMPLETE.

---

## 3. Phased Build Plan

### Design Principles
- **Deterministic for decisions, AI for explanation.** Never let AI guess metrics or thresholds.
- **Human-in-the-loop for all execution.** Blot recommends, user approves, Blot executes.
- **Research-backed playbooks, not AI opinions.** All rules cite sources.
- **Adaptive defaults.** Start with research-backed rules, update with real user data.
- **Jobs/Rams design.** Simple, honest, thorough to the last detail. No AI slop.
- **One sub-phase = one Claude session = one commit.** Keep sessions focused.

Each sub-phase is scoped to complete in a single Claude Code session. After each, update this plan with a "Completed" section and commit.

### Launch Timeline: 10 Days (Target: 2026-04-24)

**Launch = full platform. Not an MVP. Everything built.**

Working full-time with Claude Code. 3-4 sub-phases per day. Aggressive pace.

| Day | Sub-phases | Focus |
|-----|-----------|-------|
| 1 (Apr 15) | 1A, 1B, 1C | Foundation: campaigns table, plan sync, sidebar restructure |
| 2 (Apr 16) | 1D, 1E, 2A (start) | Campaign cards, notification nav, begin Meta push |
| 3 (Apr 17) | 2A (finish), 2B | Complete Meta push, token refresh, campaign sync |
| 4 (Apr 18) | 3A, 3B, 3C, 3D | All monitoring: chat context, fresh data, webhooks, email/cron |
| 5 (Apr 19) | 4A, 4B, 4C, 4D | All strategy: playbooks, ABO/CBO structure, learning loop, thresholds |
| 6 (Apr 20) | 5A, 5B, 5C | All intake: single-page form, past campaign grouping, geo auto-detect |
| 7 (Apr 21) | 6A, 6B, 6C, 6D | All creative: service templates, Fal.ai scenes, review panel, quality gates |
| 8 (Apr 22) | 7A, 7B, 7C | Campaign panel: list, funnel, recommendations |
| 9 (Apr 23) | 7D, 7E, 9A | Living document, post-test review, landing page polish |
| 10 (Apr 24) | 9B, 9C, 10A, deploy | Subscription gating, payment recovery, integration check, launch |

**Parallel track — Meta App Setup & Review (start Day 1, runs alongside coding):**

| When | Task | Notes |
|------|------|-------|
| Day 1 | Configure Facebook Login for Business | Redirect URI: `{NEXT_PUBLIC_APP_URL}/api/integrations/meta/callback`. Deauthorize + Data Deletion: `{NEXT_PUBLIC_APP_URL}/api/integrations/meta/disconnect`. Enable Client OAuth + Web OAuth. Add localhost for dev. |
| Day 1 | Complete Business Verification | Upload business docs if needed. Can take 1-3 days. |
| Day 1 | Create Test Ad Account | Business Settings → Ad Accounts → Create test account. Use for Phase 2A dev testing. |
| Day 3 | Submit App Review | After Phase 2A (push) is working on test account, record screencast showing OAuth + campaign creation flow. Request permissions: `ads_management`, `ads_read`, `business_management`. Takes 1-5 business days. |
| Day 7-9 | App Review approval (expected) | If approved: click Publish to go Live. If not: launch in Dev mode, manually add first users as testers. |

**Fallback if App Review not approved by launch:** Launch in Development mode. Add first users as app testers manually (App Roles → Add People). Works identically, just limited to listed testers. Switch to Live mode when review clears.

**Post-launch only (requires real user data to be useful):**
- 8A: Cross-campaign intelligence (needs platform_benchmarks from real campaigns)
- 8B: LTV modeling (needs Shopify order history over 90+ days)
- 8E: Cross-campaign budget optimizer (needs 2+ active campaigns per user)
- 9D: Token pricing validation (needs real usage patterns to audit)

**Can be built post-launch anytime:**
- 8C: Landing page analysis
- 8D: Seasonality + attribution improvements
- 8F: Product recommendation
- 8G: Dead code cleanup
- 8H: Multi-ad-account support (add ad_account_id to campaigns table, scope panel queries per account, account switcher in notifications, per-account campaign filtering)

**What users get at launch:**
- Sign up → onboarding → create campaign plan → generate creatives → push to Meta → monitor in campaign panel with funnel + health + recommendations → chat about campaigns with real data → subscription gating with Stripe

**What users DON'T get at launch (and that's ok):**
- ABO/CBO testing split (single Advantage+ campaign for now — works fine)
- Service business templates (existing product templates work)
- Creative review panel (approve in chat for now)
- Landing page analysis, LTV modeling, cross-campaign intelligence
- Email notifications (bell notifications only)
- Single-page intake (current wizard works)

---

### Phase 1: Data Architecture

#### 1A: Campaigns Table & Migration ✓
- Create `campaigns` table (id, user_id, name, status, source, meta_campaign_id, product_id, timestamps)
- Status enum: planning, draft, approved, ready, live, paused, completed, imported
- Source enum: blot, imported
- RLS policies (users see own campaigns)
- Add `campaign_entity_id` FK column to `campaign_plans` (UUID, nullable, references campaigns.id)
- Migration script to create campaigns rows from existing campaign_plans records
- Fix `creative_experiments.draft_id` broken FK (drop or migrate to plan_id)

**Completed Apr 15:** Migration `20260415_phase1a_campaigns_table.sql`. campaigns table with CHECK constraints, RLS, service role policy, updated_at trigger. campaign_entity_id on campaign_plans. Backfill from existing plans. draft_id already fixed by `20260331_remove_campaign_drafts.sql`.

#### 1B: Backend Wiring — Plan ↔ Campaign Sync ✓
- Update `proposePlanDocument` tool: when creating a plan, also create a `campaigns` row (status: planning). Set campaign_entity_id on the plan.
- Update plan API routes (PATCH, approve, push): sync campaigns.status when plan.status changes
- Add `GET /api/campaigns` route: returns campaigns from our DB with health enrichment
- Update daily cron (`processUser.js`): when syncing Meta campaigns, if meta_campaign_id not in our campaigns table, create row with source: imported

**Completed Apr 15:** proposePlanDocument creates campaign entity before plan. PATCH/approve/push routes sync campaign status. New GET /api/campaigns with health join. processUser bulk-imports unrecognized Meta campaigns.

#### 1C: Sidebar Restructure ✓
- Update AppSidebar: items become Campaigns, Products, Assets, BrandKit, Settings
- Extract ProductManagementPanel from HomeAssetsPanel into its own ProductsPanel
- Update WorkspaceContext VALID_PANELS: add 'products', remove 'canvas'
- Update ContextPanel: add ProductsPanel dynamic import, remove Canvas from sidebar routing (Canvas still exists as a component, just not a sidebar destination)
- Remove PlanThumbnail from above ChatInput

**Completed Apr 15:** Sidebar: Campaigns, Products, Assets, BrandKit (no Canvas, no Settings). Products promoted to own panel. Settings removed from sidebar but kept as valid panel for programmatic opens (6 callsites). PlanThumbnail removed from ChatInput. All openPanel("assets", {tab:"products"}) updated to openPanel("products").

#### 1D: Campaign Link Cards in Chat ✓
- When Blot creates a plan in chat, render a campaign link card in the message: campaign name, status badge, "Open Campaign" button
- Add campaign_entity_id to chat message metadata when plan is created
- Update ChatMessage rendering to handle campaign link card type
- Update CampaignsPanel to read from /api/campaigns (our DB) instead of Meta API

**Completed Apr 15:** CampaignLinkCard component — "View Campaign Plan" button with campaign name, opens campaigns panel. Replaces PlanInlineAction (removed). proposePlanDocument returns campaign_entity_id + campaign_name. Both streamHandler and bulkIntakeController pass campaign fields through to message metadata. New useCampaigns hook (SWR, GET /api/campaigns). CampaignsContent merges DB campaigns (all stages) with Meta campaigns (live metrics) — deduplicates by meta_campaign_id. Design decision: no persistent widget above chat input; CampaignLinkCard in message history is the canonical navigation to any campaign plan.

#### 1E: Notification Navigation
- Add conversation_id column to notifications (nullable migration)
- On notification click: create new conversation with metadata.campaign_id, navigate to it, open campaign panel
- Add pulse animation on NotificationBell (CSS keyframes, 5-10s on mount when unread)

**Completed Apr 15:** conversation_id column already existed in notifications table (created with original migration). NotificationItem click handler now creates a focused conversation via POST /api/conversations with campaign_id + notification_context in metadata, then navigates to `/home/{convId}?panel=campaigns&cid={campaignId}` — WorkspaceContext picks up URL params and opens the campaign panel automatically. Pulse animation: 8-second ping animation on the unread badge (scale + fade ring, 1.5s cubic-bezier loop, auto-stops via state timeout). Navigating state prevents double-clicks. POST /api/conversations extended to accept notificationContext in body, stored in conversation metadata. Initial assistant message inserted on notification-created conversations ("title + body + Want me to dig into the details?"). TopBar z-30 for proper stacking above GettingStartedChecklist.

**Notification lifecycle (completed Apr 15):** Migration adds `action_id` (FK to lifecycle_actions) and `read_at` to notifications. GET /api/notifications: diagnosis notifications only shown when unread (vanish on read), action notifications shown while linked lifecycle_action is pending OR unlinked (legacy, left join). Badge count re-surfaces unresolved actions after 24h. PATCH extended with `read_at` timestamp + optional `conversationId` to link notification to conversation. Conversation dedup: first click creates + links, subsequent clicks reuse. useNotifications real-time: subscribes to notifications INSERT + lifecycle_actions UPDATE for instant dropdown refresh. createNotifications stores action_id. upsertLifecycleResults returns inserted IDs. Supabase publication: notifications + lifecycle_actions added to supabase_realtime.

#### 1F: Meta Campaign Sync & Refresh
- syncMetaCampaignsToDb utility: fetches Meta campaigns (basic data, no insights), imports missing ones to DB with real names
- POST /api/campaigns/sync-meta: on-demand sync API for refresh button
- Campaigns panel: replace "New Campaign" button with "Refresh" button that syncs + revalidates SWR
- Post-connect sync: select-accounts route fires syncMetaCampaignsToDb after creating integrations (fire-and-forget)
- Daily cron: processUser.js replaces generic "Imported Campaign XXXX" import with syncMetaCampaignsToDb

**Completed Apr 15:** syncMetaCampaignsToDb in `services/meta/campaigns/syncToDb.js`. New `POST /api/campaigns/sync-meta` route with debug output. CampaignsContent: refresh button (ArrowPathIcon, spinner on sync, "Last synced" timestamp below). select-accounts calls syncMetaCampaignsToDb fire-and-forget after integration creation. processUser.js uses syncMetaCampaignsToDb instead of generic import. Source constraint fix: uses `source: "imported"` (CHECK allows only `blot`/`imported`). Status mapping: ACTIVE→live, PAUSED→paused, DELETED/ARCHIVED→completed. DB campaigns table is the "Blot is monitoring this campaign" registry; Meta API remains the display source of truth for the panel display layer.

**Architecture decisions (Apr 15):**
- Campaigns panel always pulls fresh from Meta API + DB drafts, merges + deduplicates. DB is not a cache — it anchors Blot's analysis (plans, health scores, diagnoses, actions, notifications).
- Campaign detail panel currently passes DB UUID as campaignId to Meta API → fails for DB-only campaigns. Fix deferred to Phase 7A ("Fetch from /api/campaigns, enrich with Meta fresh data on detail open").
- Notification click opens campaign panel with `cid={DB UUID}` — works end-to-end (conversation + initial message), panel detail resolution is Phase 7A scope.

---

### Phase 2: Campaign Push to Meta

#### 2A: Push Endpoint — Create Campaign on Meta ✅
- Rewrite `src/app/api/plans/[id]/push/route.js`:
  - After pre-launch checks pass: createCampaign() with plan data (name, objective, budget, status PAUSED initially)
  - createAdSet() for each ad set in plan (targeting, optimization_goal, budget)
  - createCreative() + createAd() for each generated ad (image, primary_text, headline, CTA, link_url with UTMs)
  - Store meta_campaign_id on campaigns table
  - Campaign stays PAUSED — user activates via "Go Live" action or Ads Manager
  - Update campaigns.status to paused, campaign_plans.status to pushed
- Add meta_ad_id column to generated_ads (migration)
- Store meta_ad_id on each generated_ad after createAd()

**Completed (Apr 15):**
- Migration: `20260416_phase2a_meta_ad_id.sql` — meta_ad_id TEXT on generated_ads
- Push orchestration: `src/services/meta/campaigns/push.js` — pushPlanToMeta() with fetchPageId, resolveOptimization, UTM append, partial result on error
- Route rewrite: fetches experiments + generated_ads, calls pushPlanToMeta, stores meta_campaign_id on campaigns, meta_ad_id on generated_ads, updates status + audit
- Objective-aware optimization: SALES/LEADS → OFFSITE_CONVERSIONS + pixel promoted_object, TRAFFIC → LINK_CLICKS, AWARENESS → REACH, ENGAGEMENT → POST_ENGAGEMENT
- ABO budget: daily_budget on each ad set (not campaign-level CBO)
- Lifetime budget support: uses lifetimeBudget + start/end times when budget_period is lifetime/total
- Creatives reuse: one creative per generated_ad, one ad per adSet x creative
- Campaigns push as PAUSED (not ACTIVE) — user activates manually or via future "Go Live" action
- Meta API fixes discovered during testing:
  - `special_ad_categories=[]` always sent (Meta requires it even when empty)
  - `is_adset_budget_sharing_enabled=false` for ABO campaigns (no campaign-level budget)
  - `bid_strategy=LOWEST_COST_WITHOUT_CAP` default on all ad sets
  - SALES/LEADS without pixel throw hard error (no silent fallback to LINK_CLICKS)
- OAuth scopes: added `pages_read_engagement`, `pages_show_list` to `buildAuthUrl()` for page access
- preLaunchChecks: added LEADS/OUTCOME_LEADS to PIXEL_REQUIRED_OBJECTIVES
- Privacy policy: self-hosted (replaced Termly embed), added Meta Marketing API data sections
- CampaignLinkCard: temporarily opens plan panel instead of campaigns panel (reverted in Phase 7A)

**Cleanup done (Apr 15):** Test routes deleted, debug logging removed, archive-on-failure restored, skipCreatives reverted, unused updateCampaign import removed.

**Blocking:** Meta app in Development mode — business verification submitted (Apr 14), app review submission in progress (Apr 15). Creative creation blocked until app goes Live. Campaign + ad set creation verified working.

#### 2B: Token Refresh, Campaign Sync & Page Selection
- Implement token refresh in meta/oauth.js: refreshLongLivedToken()
- In daily cron: check token_expires_at < 7 days from now, refresh if needed
- Handle refresh failure: create notification "Meta connection expired. Reconnect in Settings."
- Update processUser.js: match Meta campaign statuses to campaigns table (paused on Meta → paused in DB, active on Meta but paused in DB → update to live)
- **Page selection (new):** Add Facebook Page picker to Meta integration flow (ConnectMetaStep + IntegrationsSection). Fetch promote_pages, auto-select if one page, show picker if multiple. Store page_id + page_name in user_integrations.metadata. pushPlanToMeta reads stored page_id instead of live API call.

**Completed (2B):**
- **Token refresh:** `refreshMetaTokenIfNeeded` returns `{ integration, refreshStatus }` (refreshed/failed/expired/not_needed). On expired/failed: creates notification + skips user processing.
- **Campaign status sync:** `syncMetaCampaignsToDb` returns `{ imported, statusChanges }` — imports new campaigns AND compares all 12 Meta `effective_status` values (ACTIVE, PAUSED, DELETED, ARCHIVED, IN_PROCESS, WITH_ISSUES, PENDING_REVIEW, DISAPPROVED, PREAPPROVED, PENDING_BILLING_INFO, CAMPAIGN_PAUSED, ADSET_PAUSED). Status divergence updates DB + creates per-campaign notification.
- **Notification UX overhaul:** Two-section dropdown (New/Earlier), clear all footer (deletes rows, cron resurfaces), plum/grape/apricot brand colors (replaced red), pulse stops immediately when notifications cleared.
- **Reconnect modal:** Clicking "Meta connection expired" notification opens modal with "Reconnect Meta" button. Opens OAuth in popup (not main window). Notification row deleted on reconnect click.
- **OAuth reconnect stability:** Callback now updates existing integration row instead of delete+insert — preserves row ID, ad_account_id, and pixel metadata across reconnects. No more FK breakage.
- **DELETE /api/notifications:** Supports both delete-all (no body) and delete-specific (notificationIds in body).
- Page selection deferred — not needed for token refresh / status sync scope

---

### Phase 3: Monitoring & Intelligence

#### 3A: Chat Context Injection
- Build assembleCampaignContext() service: pulls plan_data, health scores, diagnoses, pending actions, decision_log (last 5), product_learnings, checkpoint results for a campaign
- Update chat stream route: when request includes campaignId (from panel context), inject [CAMPAIGN CONTEXT] block into system prompt
- Update PersistentChatPanel: pass activePanel + panelData.campaignId in chat requests
- Test: open campaign panel, chat about "how's this campaign?" — Blot responds with real data

**Completed Apr 16:** `assembleCampaignContext()` in `src/services/analysis/buildCampaignContext.js`. Fetches campaign row by UUID, then parallel-fetches linked plan (via campaign_entity_id), health data (via meta_campaign_id through fetchCampaignHealthData), decision_log (last 5), product_learnings (by product_id), and plan_checkpoints (last 3). Returns formatted `[CAMPAIGN CONTEXT: {name}]` block with plan details, health verdict + signals, active issues, test evaluations, pending recommendations, recent decisions, checkpoints, and product learnings. Includes AI rules for grounding answers in data. Chat stream route updated: when campaigns panel is open with a campaignId, calls assembleCampaignContext instead of thin page context line. PersistentChatPanel already sends panelData.campaignId via pageContext — no changes needed.

#### 3B: On-Demand Fresh Data
- Create fetchFreshCampaignData() service: pulls latest insights from Meta API, merges with DB health data
- Wire into campaign detail panel: fetch fresh data on mount, show loading state while fetching
- Wire into chat: when user asks about campaign performance, fetch fresh data before responding (via analyzeAdPerformance tool enhancement)

**Completed Apr 16:** `fetchFreshCampaignData()` in `src/services/analysis/fetchFreshData.js`. 5 parallel Meta API calls: lifetime insights, last-7d insights, campaign details (effective_status, budget_remaining, issues_info, objective, timing), ad set summaries (learning_stage_info, targeting, per-ad-set metrics capped at 10), and daily insights (last 14d for trend/dormancy analysis). Returns `{ lifetime, last7Days, campaignDetail, adSetSummaries, dailyTrend }`. Daily trend derives: daysDormant, spendTrendPct, recentAvgDailySpend, frequency trajectory. `assembleCampaignContext()` formats all sections into CURRENT METRICS block with campaign status line, lifetime/7d metrics, trend signals, and per-ad-set breakdown. Strategic rules injected: budget pacing, dormancy + learning reset risk, ad set comparison, fatigue detection. Route passes `metaIntegration?.access_token`. Also fixed 3A bug: campaignId format detection for Meta IDs vs UUIDs.

#### 3C: Meta Webhooks ✓
- Create src/app/api/webhooks/meta/route.js
- GET handler for verification challenge (hub.verify_token)
- POST handler: verify signature (X-Hub-Signature-256), handle ad_review_status (rejection → notification), handle ad_account status changes
- Handle spend_cap reached events
- Document: webhook subscription setup in Meta App Dashboard

**Completed Apr 16:** Webhook endpoint at `src/app/api/webhooks/meta/route.js`. GET verification handshake + POST with HMAC-SHA256 signature verification (timingSafeEqual). Handles 3 event types: `ad_review_feedback` (updates generated_ads status to 'rejected', creates notification), `account_status` (account restriction notification), `spend_cap` (spend cap reached notification). New notification type `meta_webhook` with apricot severity color. Migration `20260416_phase3c_rejected_status.sql` adds 'rejected' to generated_ads CHECK constraint. Notifications route updated to query meta_webhook type. Always returns 200 to Meta to prevent retry storms. 13 vitest tests covering signature verification and all 3 handlers.

**Notification UX improvements (shipped with 3C):**
- Full body text visible (removed truncation from title and body)
- Read-only notifications (diagnosis, checkpoint, meta_webhook) delete from DB on click instead of just marking as read
- Action notifications persist until the action is complete
- Dismiss X button (visible on hover) on all notifications for manual deletion
- Files changed: `NotificationItem.jsx` (full text + dismiss button), `NotificationBell.jsx` (delete-on-read logic + onDelete prop)

**Webhook registration (after Meta app approved):**
1. Meta App Dashboard → Settings → Webhooks → Subscribe to "Ad Account" object
2. Callback URL: `https://<your-domain>/api/webhooks/meta`
3. Verify token: value of `META_WEBHOOK_VERIFY_TOKEN` env var
4. Subscribe to fields: `ad_review_feedback`, `account_status`, `spend_cap`
5. Env vars required: `META_WEBHOOK_VERIFY_TOKEN` (random string), `META_APP_SECRET` (already exists)

#### 3D: Email Notifications & Cron Tracker
- Email alerts: src/services/email/campaignAlerts.js using Resend. Send for: ad rejection, budget exhausted, account issues.
- Add email_notifications_enabled boolean to business_profiles (default true)
- Settings UI: toggle in SettingsPanel
- Cron capacity tracker: timing in cron route, cron_metrics table (migration), log warning at 70% capacity

**Completed:**

*Email notifications:*
- Migrations: `email_preferences` JSONB on business_profiles (4 categories, all default true), `cron_metrics` table, `is_critical` boolean on notifications
- `campaignAlerts.js`: `sendCriticalAlert` + `maybeSendAlert` (fire-and-forget preference check + send)
- Email wired into: createNotifications.js (diagnoses/actions), processUser.js (token expiry), webhooks/meta (rejection/restriction/spend cap), evaluateCheckpoints.js (checkpoint alerts)
- API route: GET/PATCH `/api/settings/notifications` for preference management
- Settings UI: Notifications tab in `/settings` with 4 toggle rows (account issues, ad rejections, performance alerts, action recommendations)
- Removed email template headers (broken logo) from all emails (waitlist, verification, campaign alerts)

*Cron capacity tracker:*
- Timing instrumentation in sync-metrics route, inserts cron_metrics row, warns at 70% of 300s Vercel limit

*Notification UX overhaul:*
- `is_critical` flag set at creation for: ad rejected, account restricted, spend cap reached, token expired
- Click notification row = open chat conversation with full context. X button = dismiss (or modal for critical).
- Critical dismiss modal: side-by-side "I've resolved this" (secondary) + "Chat about this" (primary) buttons. User can close modal but notification persists until resolved or chatted about.
- Notification context injection: `[NOTIFICATION CONTEXT]` block prepended to AI system prompt when conversation starts from notification (both campaign-scoped and general paths in chat/stream/route.js)
- Conversations created from notifications store structured metadata: `{ type, title, body, notification_id }` in `metadata.notification_context`
- Initial assistant greeting: bold title, body paragraph, "I can help you with this. What would you like to do?"
- Audit log: ad rejections write to campaign plan's audit_log via `appendAuditEntry` for permanent Blot memory
- Better notification bodies: actionable text for all webhook notifications (ad rejected, account restricted, spend cap, token expired)
- Action notification bodies prepend "Blot recommends this based on your campaign data."
- Token expiry dedup: checks for existing notification before inserting (fixes daily duplicate bug)
- Flat notification list: removed New/Earlier split, removed read/unread distinction, removed "Clear all" button
- Simplified notifications API: single query for GET (was three parallel queries), critical guard on DELETE (returns 400 for critical unless `resolve: true`)
- Removed: reconnect modal (token expiry now handled by critical modal), pulse animation, markAsRead/markAllAsRead
- Hook: `useNotifications` now exposes `deleteNotification`, `resolveNotification`, `chatFromNotification`

*Deviations from original Phase 3D spec:*
- Used `email_preferences` JSONB instead of `email_notifications_enabled` boolean (more flexible, supports 4 categories without future migrations)
- Notification UX overhaul was added to scope (not in original spec) based on product discussion about critical notification handling
- Original spec had separate email toggle in SettingsPanel; built as full Notifications tab in `/settings` route instead

---

### Phase 4: Strategy Engine

**Available signals from Phase 3B enrichment:** `fetchFreshCampaignData` now provides campaign effective_status, budget_remaining, issues_info, ad set learning_stage_info (LEARNING/SUCCESS/LEARNING_LIMITED), per-ad-set metrics (spend, conversions, CPA, ROAS), daily spend trends (dormancy days, spend trend %, frequency trajectory), activity ratio (actual days spending vs campaign age), and compact ad summaries (name, format, status, key metrics). Playbook rules and diagnosis logic can consume these without additional API calls.

**CRITICAL: Playbooks must flow into chat, not just plan generation.** When a user has a campaign open and asks questions, the AI needs the same strategic reasoning a $3k/mo agency provides. Right now the AI has all the data but no decision framework — it sees numbers without knowing what they mean. Playbooks fix this.

#### 4A: New Playbooks + Chat Injection

**Playbook files** (in `playbooks/`):
- Create `campaignLifecyclePlaybook.js`: Rules for each campaign stage. The AI must know what stage a campaign is in and what actions are appropriate.
  - **Learning phase** (0-50 optimization events, 3-7 days): Do NOT change anything. No budget changes, no audience changes, no creative pauses. Tell the user to wait.
  - **Optimizing phase** (learning complete, stable metrics): Test incrementally. One variable at a time. Compare ad sets by CPA, identify winner after statistical significance (500+ impressions per ad, 20+ conversions).
  - **Scaling phase** (proven ROAS above break-even): Increase budget max 20% every 3 days. Monitor CPA for 48h after each increase. If CPA rises >15%, revert and wait 3 days.
  - **Declining phase** (frequency >3.0 on cold, ROAS declining 3+ consecutive days): Diagnose first — is it creative fatigue (rising frequency), audience saturation (shrinking reach), or seasonal?
  - **Dormant phase** (7+ days no spend): Learning phase is RESET. Treat restart as new campaign. Budget first 5-7 days as "learning cost." Consider duplicating vs resuming (Meta sometimes favors new campaign IDs).
  - **"Live but no budget" pattern**: Calculate activity ratio (actual days spending / campaign age). If <30%, campaign was mostly inactive. Treat as dormant regardless of status.
- Create `testingStrategyPlaybook.js`: ABO testing, CBO scaling, budget-based structure, winner graduation criteria, continuous testing
- Create `creativeStrategyByBusinessType.js`: templates/formats/image strategy per business type (e-commerce, local service, online service, SaaS). Cite sources.
- Create `scalingDecisionPlaybook.js`: scale thresholds, amounts, cooldowns, revert rules
- Create `funnelMessagingPlaybook.js`: angle defaults per audience temperature, noted as convention not proven science

**Threshold constants** (in playbooks or a shared constants file):
- Frequency fatigue: >3.0 on cold/broad audiences, >5.0 on warm/retargeting
- CPA variance: <10% from target = healthy, 10-30% = watch, >30% = action needed
- Minimum sample: 500 impressions per ad, 20 clicks, 48+ hours before making decisions
- Learning phase: ~50 optimization events or 7 days (whichever comes first)
- Scaling cadence: max +20% budget every 3 days, monitor 48h after
- Kill threshold: >2x target CPA after 1,000+ impressions with no trend improvement
- Dormancy reset: 7+ days no spend = learning phase lost

**Chat injection mechanism:**
- Update `assembleCampaignContext()` in `buildCampaignContext.js`: after building the data block, detect campaign lifecycle stage from the enriched signals (effective_status, dormancy days, activity ratio, learning_stage_info, frequency trend, ROAS trajectory)
- Inject the relevant playbook section as a `[STRATEGIC FRAMEWORK]` block in the system prompt, AFTER the data and BEFORE the rules
- Example: if campaign is dormant 45 days → inject dormant phase rules. If ad set is in LEARNING → inject learning phase rules. If frequency >3.0 and rising → inject creative fatigue rules.
- This way the AI doesn't guess thresholds — it reads deterministic rules grounded in the data it already has
- Playbook injection should be **concise** (100-200 tokens per relevant section, not the entire playbook). Pick the 1-2 most relevant sections based on campaign state.

**Why this matters:** Without playbook injection, the AI improvises strategy from its training data. It might say "just unpause it" for a months-dormant campaign because it doesn't have the rule that says "7+ days = learning reset." With injection, it says "this campaign has been dormant 92 days. Learning phase is reset. Here's the restart protocol." That's the difference between generic AI and a 10x agency.

#### 4B: Multi-Campaign Structure (ABO Testing + CBO Scaling)
- Update proposePlanDocument: for tier_2+ budgets, output multi-campaign structure (testing ABO 15-20% + scaling CBO 80-85%). For tier_0/tier_1: single Advantage+ campaign.
- Update buildCampaignStructure(): support campaigns array output
- Update plan_data schema to support campaigns array
- Update push endpoint (Phase 2A) to handle multi-campaign push
- **CBO push support (new):** When campaign strategy is CBO, set dailyBudget/lifetimeBudget on campaign (not ad sets), omit is_adset_budget_sharing_enabled. When ABO, current behavior (budget on ad sets, is_adset_budget_sharing_enabled=false).
- **Bid strategy support (new):** Default LOWEST_COST_WITHOUT_CAP for new/learning campaigns. Add COST_CAP support for scaling campaigns with known target CPA. Store bid_strategy in plan_data, pipe through createAdSet. Must handle existing imported campaigns that may use any bid strategy.
- **special_ad_categories detection (new):** Map brand_kit industry to Meta special categories (real estate → HOUSING, lending/mortgage → CREDIT, staffing/recruiting → EMPLOYMENT). Add confirmation step in intake for flagged industries. Store in plan_data, pass to createCampaign. Also surface during brand kit scrape if detected.

#### 4C: Learning Feedback Loop
- Update prefillPlanFields.js: query product_learnings for same product
- If past data with 2+ completed campaigns: weight 80% past, 20% industry benchmark
- Start with previously winning angles, exclude recent losers (<3 months)
- Set CPA target from actual historical CPA
- Suggest testing ONE new angle alongside proven winners

#### 4D: Scaling/Pausing Thresholds in Plan Brief
- Update buildGamePlan(): include scaling_rules and pausing_rules as structured data
- Update GamePlanSection component: display "When ROAS > X for 3+ days: scale 15%" and "When CPA > Y for 5+ days: pause"
- Update budget allocation defaults in audienceStrategy.js: 70/30 prospecting/retargeting base

#### 4E: Execution Tools (Campaign Actions via Chat)

**Why:** Right now Blot can analyze and recommend but can't ACT. When Blot says "pause this ad set" or the user says "scale my budget to $30/day", the user has to go to Meta Ads Manager and do it manually. A real agency executes for you.

**Scope:** Basic campaign mutations via chat with HITL approval. Each action surfaces an ApprovalCard — user clicks to confirm before execution.

**Tools to build** (in `src/lib/ai/tools/`):
- `pause_campaign` — pause campaign/ad set/ad. Params: entity_type, entity_id, reason. Calls `updateCampaign/updateAdSet/bulkUpdateAds` with `status: "PAUSED"`.
- `resume_campaign` — resume paused campaign/ad set/ad. Same structure, `status: "ACTIVE"`.
- `scale_budget` — change daily/lifetime budget on campaign or ad set. Params: entity_type, entity_id, new_budget_cents, reason. Guardrail: max +50% per change, must cite data.
- `duplicate_campaign` — copy a campaign for fresh testing. Params: campaign_id, new_name. Calls `copyCampaign`.

**Wiring:**
- Add to `buildToolsForMode("analyze")` and `buildToolsForMode("execute")` — but ONLY when `hasCampaignContext` is true (user must be viewing a campaign)
- Each tool returns structured data for an ApprovalCard (same pattern as propose_plan_edit)
- On approval: execute the mutation on Meta, log to `decision_log`, create audit entry
- On rejection: log dismissal, no mutation

#### 4F: Audience Building & Lookalike Management
**Needs discussion before building.** A real agency doesn't just pick interests — they build audiences from data.

What to build:
- Custom audience creation from pixel data (website visitors, purchasers, cart abandoners) via Meta API
- Lookalike audience generation from converter lists (1%, 3%, 5% lookalikes)
- Audience refresh triggers: when frequency >3.0 on a custom audience or reach declines 20%+ week-over-week, surface recommendation to refresh or expand
- Audience size validation: warn if custom audience <1,000 people (too small for learning phase)
- Store audience metadata in campaign plan for Blot's memory

**Not in this phase** (needs creative pipeline from Phase 6):
- Swap creative / add new ad
- Change targeting / audience
- Create lookalike audience

**Meta API functions already exist for all of this** — `updateCampaign`, `updateAdSet`, `bulkUpdateAds`, `copyCampaign` in `src/services/meta/`.

#### 4G: Retargeting Funnel Automation
**Needs discussion before building.** Agencies build full-funnel structures, not just one campaign.

What to build:
- TOF (cold/prospecting) → MOF (engaged/website visitors) → BOF (cart abandoners/past purchasers) funnel structure
- Automated budget split recommendations: 70% TOF / 20% MOF / 10% BOF as default, adjusted by data
- Funnel-aware creative strategy: TOF = broad awareness angles, MOF = social proof/education, BOF = urgency/offers
- Escalation rules: when TOF fills the MOF audience enough, Blot recommends launching MOF campaign
- Funnel health monitoring: if MOF CPA is higher than TOF, something is wrong (audience mismatch or creative fatigue)
- Requires Phase 4F audience building for custom audience creation

---

### Phase 5: Intake Redesign

#### 5A: Single-Page Intake Form
- Redesign IntakeQuestionBlock: all fields visible at once (not step-by-step wizard)
- Pre-fill from Shopify (product, price, margin, URL) and business_profiles
- Product picker: dropdown (few products) or searchable list (6+). "Blot suggests" top 2-3 if 6+ products.
- Budget slider with impact preview (keep BudgetImpactSimulator inline)
- Customer list + additional notes as collapsible sections
- Single "Generate Campaign Plan" submit button
- **Pixel section (new):** Show pixel status inline in intake. "Required" badge for SALES/LEADS (blocks plan generation if missing, links to Settings). "Recommended" badge for TRAFFIC/AWARENESS/ENGAGEMENT with one-line benefit ("Track which clicks turn into sales"). Pre-fill from user_integrations.metadata.pixel_id. If no pixel connected, show inline connect prompt.

#### 5B: Past Campaign Selection Improvement
- Group past campaigns by objective relevance in intake
- Same-objective: pre-checked, show metrics
- Different-objective: separate group with note about metric applicability
- Sort: active first, then by recency

#### 5C: Geo Auto-Detection & Preferences
- Add service_area JSONB column to business_profiles (migration)
- Geo intake: 3 options (nationwide, local with address+radius, specific regions)
- Auto-detect from website scraping during onboarding brand scrape
- "Save for future campaigns" checkbox stores to service_area
- Next campaign auto-populates from saved preference

---

### Phase 6: Creative Pipeline

#### 6A: Service Business Templates
- Create 5 template components: TestimonialCard, BeforeAfterSplit, StatForward, ProblemSolution, ExpertAuthority
- Update templateRegistry.js: tag templates by business_type
- Update variationMatrix.js: select templates based on business_type

#### 6B: Fal.ai Scene Generation
- Create src/services/fal/generateScene.js: Flux inpainting (product photo → lifestyle scene)
- Scene type selection based on product category
- Fallback to bg removal if generation fails
- Quality gate: check dimensions, detect artifacts

#### 6C: Creative Review Panel
- Build CreativeReviewPanel component inside campaign detail as "Creatives" tab
- Group generated ads by hook/angle
- Per-creative: approve/reject, notes, request regeneration
- Inline text editing (click hook/headline to edit, re-render on save)
- Progress indicators during generation
- Surface business-type-aware creative advice from playbook

#### 6D: Quality Gates Expansion
- Product visibility check (product occupies >15% of image area)
- Brand color histogram check (at least one brand color present)
- Wire creative strategy advice into chat (business-type-aware recommendations)

#### 6E: Creative Iteration Loop
Agencies don't generate creative once — they run a structured test-learn-iterate cycle. Blot must do the same.

- **Test phase:** Generate 3-5 creatives with different hooks/angles for each ad set. Push all to Meta.
- **Measure phase:** After sufficient data (500+ impressions per creative, 48+ hours), rank by CTR and CPA. Identify winner and losers.
- **Iterate phase:** Take the winning hook/angle, generate 3 variations (different images, slight copy tweaks, different layouts). Push variations alongside the original winner.
- **Cull phase:** Pause losers from the previous round. The winner pool grows over time.
- **Orchestration:** Cron-driven. On each daily run, check if any ad set has enough data for a creative decision. If so, surface recommendation: "Creative A is winning with 2.1% CTR vs 0.8% average. Generate variations?"
- **Fatigue detection:** When a winning creative's CTR declines 30%+ from peak or frequency >4.0, trigger refresh: "Creative A is fatiguing. Time for fresh variations."
- Ties into Phase 4C (learning feedback loop) and Phase 6C (creative review panel)

---

### Phase 7: Campaign Panel & Living Document

#### 7A: Campaign List Redesign
- Rewrite CampaignsPanel: card per campaign (name, status badge, key metric, health dot)
- Filter tabs: Active, Drafts, Completed
- Fetch from /api/campaigns (our DB), enrich with Meta fresh data on detail open
- **Critical:** CampaignDetailContent must resolve DB UUID → meta_campaign_id before calling Meta API. Currently fails when opened from notifications or DB-only campaigns (discovered in 1E/1F testing).
- **Revert CampaignLinkCard (new):** CampaignLinkCard in chat currently opens the plan panel (`openPanel("plan", { planId })`) as a temporary workaround because the campaigns panel fails with DB UUIDs. Once 7A fixes UUID → meta_campaign_id resolution, revert CampaignLinkCard to open the campaigns panel with campaign detail view. The plan panel should still be accessible from within the campaign detail (e.g., "View Plan" tab/link).

#### 7B: Campaign Detail — Performance Funnel
- Rewrite CampaignDetailContent Section 1: horizontal funnel (spend → impressions → clicks → conversions → revenue)
- Each step: user's number + industry avg + colored dot (above/at/below)
- Plain language summary: "You're spending $X per sale. Break-even is $Y."

#### 7C: Campaign Detail — Blot's Recommendations
- Section 2: health signals as plain sentences (collapsible)
- Section 3: always-present action card with data trace
- Action cards: What, Why, Data, Approve/Dismiss
- Table toggle for power users

#### 7D: Plan as Living Document
- After push, PlanBriefView transitions to live mode: actuals vs projections
- CPA/ROAS trend display with target overlay
- "Blot Activity" timeline: chronological audit_log entries with icons and descriptions

#### 7E: Post-Test Review & Decision Transparency
- Trigger: campaign reaches ~90% lifetime budget or pauses
- Final metrics comparison, outcome classification (profitable/breakeven/unprofitable)
- Recommendation: scale, adjust, or kill
- Write product_learning
- Audit trail view: past decisions with pre/post metrics and outcomes

#### 7F: Blot Performance Orb & Milestones
**The floating glass orb** — persistent bottom-right button (like GettingStartedChecklist). Shows Blot's total value to the user. Hook Model reinforcement: variable reward + investment visibility.

**Orb at rest (48px, glass/frosted):**
- Shows single number: total profit generated (e.g., "$1.9k")
- Breathing animation (slow opacity pulse, 4s cycle)
- Glow color reflects portfolio health: plum (profitable), apricot (watch), neutral (no campaigns)

**Milestone burst animation:**
- When milestone triggers: ring pulse outward (sonar ping, 2-3 cycles)
- Number ticks up with counter animation
- Badge appears briefly: "First $1,000 in revenue" then fades

**Milestones to track:**
- First campaign launched (campaigns.status = live, first time)
- First sale from Blot (conversions > 0, first time)
- $100 / $1,000 / $5,000 / $10,000 in cumulative revenue
- First profitable campaign (actual ROAS > break-even)
- Blot prediction accuracy > 90% (projected vs actual variance < 10%)
- 5 / 10 campaigns completed

**Expanded card on click (3-way comparison + learning + milestones):**
- Profit generated (big number, hero)
- Campaigns managed, total ad spend, avg ROAS
- Blot vs Agency ($3k/mo) vs DIY (~20 hrs/mo) comparison table: cost, time, ROAS
- Blot accuracy trajectory: Campaign 1 accuracy → Campaign N accuracy (improving line)
- Milestone checklist with progress bars

**Also displayed in billing section:** Same profit number + plan cost side by side: "Blot generated $1,940. Your plan costs $X/mo." Right above cancel button.

**Data sources:** campaign_metrics_daily (spend, revenue), plan_checkpoints (projected vs actual for accuracy), product_learnings (campaign count), campaigns table (milestone triggers)

---

### Architecture: Unified Analysis Path (in progress)

**Principle: Data flows through context injection, not tools. Tools are for actions, not reads.**

**Current state (Phase 3B complete):**
- When campaigns panel is open with a campaign selected, `assembleCampaignContext()` injects comprehensive data (campaign details, ad sets with learning phase, individual ads with creative/metrics, daily trends, dormancy, activity ratio, health scores, plan data, decisions, learnings) into the system prompt
- `hasCampaignContext` flag suppresses `analyze_ad_performance` and `list_campaigns` tools when data is already injected — no tool/context conflicts
- Data-reading tools only activate when NO campaign context is pre-loaded (e.g., user asks "how are my ads?" without the panel open)

**Still needs unification (future session):**
- Campaign-bound conversations (Path A: `conversation.metadata.campaign_id`) still use the old `buildCampaignAnalystPrompt` + `fetchCampaignContext`. Should migrate to `assembleCampaignContext` for consistent behavior.
- Create single `analyzeCampaign()` entry point that both paths call
- Long-term: data-reading tools (`analyze_ad_performance`, `list_campaigns`) become context-only. Tools reserved for ACTIONS: `propose_budget_change`, `propose_creative_refresh`, `execute_approved_change` (all with HITL approval)

**Architecture layers:**
1. **Data** (what we know): Meta API + DB health + plans + learnings → always available when campaign is in context
2. **Analysis** (what it means): Playbook rules evaluate data, output verdicts with thresholds → Phase 4
3. **Reasoning** (what to do): LLM synthesizes data + analysis, explains in plain language → current (improved by layers 1-2)
4. **Action** (how to do it): HITL tools for mutations → future phases

---

### Phase 8: Data Visualization in Chat

Chat should render data in the best format for comprehension — tables for comparisons, charts for trends, plain text for explanations, and combinations where appropriate. Like Claude.ai's approach: numbers in tables/charts, analysis in prose.

**Needs design discussion before building.** Key decisions:
- Chart rendering approach: client-side (lightweight chart lib) vs server-rendered images vs markdown tables
- Which data types get which format: daily spend → line chart, ad set comparison → table, health verdict → prose
- How charts interact with the chat stream (inline vs expandable)
- Whether charts are interactive (hover tooltips, zoom) or static

Candidate data for visualization:
- Spend/revenue/ROAS over time (line chart)
- Ad set or ad comparison (table or bar chart)
- Demographic/placement breakdown (bar chart or table)
- Funnel drop-off (funnel chart)
- Projected vs actual metrics (overlay chart)
- Health score signals (radar/spider chart)

---

### Phase 9: Intelligence & Polish (v2)

Each item below is its own session/commit:

#### 9A: Cross-Campaign Intelligence
- Query platform_benchmarks during plan creation for matching dimensions
- Surface: "Based on X similar campaigns, median CPA is $Y"

#### 9B: LTV Modeling
- Optional user input: repeat_purchase_pct, customer_ltv_cents on products table
- Show both first-purchase and LTV-adjusted verdicts in plan brief
- Auto-compute from Shopify order history when 90+ days available

#### 9C: Landing Page Analysis
- Pre-launch check: Firecrawl scrape + Lighthouse API for Core Web Vitals
- Warning (not blocker): "Page loads in 4.2s. Pages over 3s lose 53% of visitors."

#### 9D: Seasonality & Attribution
- Add source URLs to seasonality multipliers
- UTM params on push (from 2A), Shopify order reconciliation
- Show Meta-attributed vs UTM-verified conversion counts

#### 9E: Cross-Campaign Budget Optimizer
- When 2+ active campaigns: compute portfolio ROAS, recommend reallocation
- Surface as recommendation card

#### 9F: Product Recommendation
- Enhance consultProductCatalog tool: rank products by advertisability score
- Surface ranked list with reasoning when user asks "which product?"

#### 9G: Time & Day Optimization
- Analyze performance by hour-of-day and day-of-week from Meta breakdown data
- Surface recommendations: "Your best conversion window is Tue-Thu 6-9pm. Consider ad scheduling."
- Add time-based breakdown to campaign_metrics_breakdowns (breakdown_type: 'hourly_dow')

#### 9H: Geo Expansion Recommendations
- When a campaign performs well in its target geo, analyze adjacent/similar markets
- Surface: "Your CPA in CA is $28. Similar demographics in OR/WA suggest $30-35 CPA. Consider expanding."
- Uses geographic breakdown data already in campaign_metrics_breakdowns

#### 9I: Competitive Landscape Analysis
- Use Exa/Firecrawl to research competitor ad strategies in the user's niche
- Surface during plan creation: "Competitors in [niche] are running [formats] with [angles]"
- Inform creative angle selection and differentiation

#### 9J: Cross-Campaign Cannibalization Detection
- When 2+ active campaigns target overlapping audiences, detect frequency overlap
- Surface warning: "Campaign A and B share 60% audience overlap. Combined frequency is 4.8."
- Recommend consolidation or audience exclusion

#### 9K: Seasonal Strategy Engine
- Beyond basic multipliers: proactive recommendations tied to upcoming events/seasons
- "Black Friday is 6 weeks out. Based on your niche, start testing creative now for a Nov 15 scale-up."
- Calendar-driven triggers with lead-time recommendations

#### 9L: Dead Code Cleanup
- Remove `sharePixelToBlot()` from `src/services/meta/pixel.js` — shares user's pixel to Blot's Business Manager via `META_BLOT_BUSINESS_ID`. Redundant because Blot reads pixel data through the user's own OAuth token. Function is called in `pixelSelection.js` but failure is silently ignored. Remove the function, remove the call, remove `META_BLOT_BUSINESS_ID` env var.
- Audit for other dead code: `test_new_angle` action type (referenced in spec but never wired to `buildLifecycleActions`), execute mode stub in `buildUnifiedPrompt.js`, any remaining `campaign_drafts` references

---

### Phase 10: Landing Page, Billing & Launch Polish

**What's already built:**
- Landing page: full marketing site (Hero, ChatDemo, Capabilities, FAQ, HowItWorks, CTA). At `src/components/features/landing/LandingPage.jsx`
- Stripe integration: checkout, webhooks (checkout.session.completed, subscription.updated/deleted, invoice.payment_failed), customer portal, billing status API
- Plans: free_trial_week (15k tokens/day, 7 days), free_trial_2mo (5k/day, 60 days), starter ($14, 25k/day), pro ($28, 75k/day). Defined in `src/data/plans.js`
- Token tracking: `checkUserDailyLimit()` enforced in chat stream route (429 when exceeded), `recordUserUsage()` writes to usage_tracking, daily usage RPC
- Settings billing UI: current plan card, usage chart, plan selector, Stripe portal link
- Middleware: auth protection on platform routes, no subscription gating

**What's missing:**

#### 9A: Landing Page Review & Polish
- Review copy, messaging, value prop alignment with "AI ad strategist and operator" positioning
- Ensure onboarding CTA flow is smooth (landing → sign up → onboarding → first campaign)
- Mobile responsive check
- Performance check (load speed, Core Web Vitals)
- SEO basics (meta tags, OG images, descriptions)

#### 9B: Subscription Gating, Pricing Strategy & Paywalls

**Pricing brainstorm (decide before implementing):**
Current plans in `src/data/plans.js`: free_trial_week ($0, 15k tokens/day, 7 days), starter ($14/mo, 25k/day), pro ($28/mo, 75k/day). These prices need validation before launch.

Questions to answer in this session:
- What pricing model fits Blot's value? Flat monthly? Usage-based? % of ad spend? Hybrid?
- Competitive landscape: what do comparable tools charge? (AdCreative.ai, Madgicx, Revealbot, Smartly.io)
- Value-based pricing: if Blot manages $2k/mo in ad spend and generates 2.4x ROAS, what's that worth?
- Should pricing scale with ad spend managed? (e.g., free up to $500 ad spend, $49 up to $5k, $149 up to $25k)
- Token-based caps vs campaign-based caps vs ad-spend-based caps — which aligns incentives best?
- Trial length: 7 days enough for a user to see results? Or do they need 14 days (one full campaign cycle)?
- What makes users feel the price is a no-brainer vs "let me think about it"?
- Update `src/data/plans.js` and Stripe products/prices based on decisions

**Subscription gating (implement after pricing decided):**
- Middleware or route-level check: if subscription expired/canceled AND trial ended, redirect to upgrade page
- Feature gating: decide what free trial users get vs paid users (currently identical access, just token cap differs)
- Soft upgrade prompts: when user hits 80% of daily token cap, show banner "You've used 80% of today's limit. Upgrade for more."
- Trial expiry warning: 2 days before trial ends, show banner + notification
- Wire Blot Performance Orb data into billing section: show profit generated next to plan cost

#### 9C: Payment Recovery & Polish
- Past-due UX: when subscription_status = past_due, show banner "Payment failed. Update payment method to continue." with link to Stripe portal
- Trial countdown: show "X days left in trial" in sidebar or top bar
- Post-checkout success page: instead of redirect back to /home, show brief "Welcome to [plan]" confirmation
- Usage display improvement: show remaining tokens in chat input area (subtle counter)

#### 9D: Token Pricing Validation
- Audit token costs per message: what does a typical plan generation cost? What does a simple chat cost?
- Validate that 15k tokens/day (free trial) is enough for meaningful usage (at least 5-10 messages + 1 plan generation)
- Validate that 25k (starter) and 75k (pro) support daily active usage without frustration
- Adjust caps if needed based on actual usage patterns

---

### Phase 10: Pre-Launch Integration Verification

#### 10A: Full Integration Check (Day 9 — before launch)
End-to-end verification of every external service. Run through each on production (Vercel) deployment.

**Meta (launch-critical):**
- [ ] OAuth flow: user can connect Meta account from Settings/onboarding
- [ ] Ad account selection works (single + multi-account)
- [ ] Pixel detection returns correct status
- [ ] Campaign push creates real campaign on Meta (test ad account)
- [ ] Daily cron syncs metrics from Meta
- [ ] Token refresh works (or token is fresh enough for launch window)
- [ ] App Review status: approved → publish app. Not approved → add first users as testers.
- [ ] Webhook verification: register URL in Meta App Dashboard, confirm GET handshake succeeds
- [ ] Webhook test: use Meta's webhook testing tool to send a test ad_review_feedback event, confirm notification created in Supabase

**Stripe (launch-critical):**
- [ ] Checkout flow: user can subscribe to starter/pro plan
- [ ] Webhook fires on subscription created → user_profiles updated
- [ ] Webhook fires on payment failed → status set to past_due
- [ ] Customer portal: user can manage/cancel subscription
- [ ] Token cap enforcement: 429 returned when daily limit hit
- [ ] Trial flow: new user gets free_trial_week with correct cap

**Supabase (launch-critical):**
- [ ] Auth: Google OAuth + email/password sign up work
- [ ] Email confirmation flow works
- [ ] RLS policies: user A cannot see user B's data
- [ ] All migrations applied on production
- [ ] Daily cron can write to metrics tables (service role permissions)

**Shopify (if supporting Shopify users at launch):**
- [ ] OAuth flow: user can connect Shopify store
- [ ] Product import: products with prices, images, margins pull correctly
- [ ] Product data shows in intake product picker

**Fal.ai (launch-critical for creatives):**
- [ ] Background removal works on a test product image
- [ ] API key valid, not rate-limited

**Firecrawl (launch-critical for onboarding):**
- [ ] Website scrape works during onboarding (enter URL → brand colors, fonts, images extracted)
- [ ] API key valid

**AI Models (launch-critical):**
- [ ] Anthropic (Claude Sonnet 4): chat works, plan generation works
- [ ] OpenAI (GPT-5.2): fallback works if Claude is down
- [ ] Google (Gemini): fallback works

**Vercel deployment:**
- [ ] All env vars set in Vercel project settings
- [ ] Cron job configured in vercel.json for `/api/cron/sync-metrics`
- [ ] Max duration set to 300s (Pro plan)
- [ ] Production domain configured
- [ ] OAuth redirect URIs point to production URL (not localhost)

**End-to-end user flow test:**
- [ ] Sign up → onboarding → connect Meta → create campaign plan → approve → generate creatives → push to Meta → view in campaign panel → chat about campaign → receive notification

---

### Phase 11: Lead Magnet — Free Website Analysis (Post-Launch, Pre-Ads)

> **Status:** Needs brainstorm before building. Scope, UX flow, report design, and gating model to be discussed.

**Goal:** A signup magnet that gives immediate value. User enters their URL, gets a free analysis of how ready their website is to receive paid ad traffic. Converts ad clicks into signups at a higher rate than "sign up for a free trial."

**Why:** A free trial asks for a 30-minute commitment before any payoff. A website analysis gives value in 30 seconds. Way higher conversion from ad click to email capture.

**Tier 1: Free URL analysis (the lead magnet)**
- User enters URL on landing page (no login required to start)
- Firecrawl scrapes page, Lighthouse API runs performance audit, AI analyzes content
- Report card with scores:
  - Page speed + Core Web Vitals (Lighthouse, free)
  - Mobile responsiveness
  - CTA clarity and placement (AI analysis)
  - Trust signals (reviews, badges, secure checkout)
  - Product page quality (images, descriptions, pricing visibility)
  - Above-the-fold content effectiveness
  - Composite "Ad-readiness score" (0-100)
- 3-5 specific, actionable recommendations
- Gate: to see full report + save it, sign up with email (free)
- One analysis free per user. More = subscribe.
- Natural bridge to Blot: "Your page scores 6/10. Fix these issues, then let Blot drive traffic to it."

**Tier 2: Ongoing analysis (for subscribers)**
- Connect GA4 for traffic sources, conversion data, bounce rate
- Re-analyze on demand or before each campaign launch
- Wired into pre-launch checks (Phase 8C)
- Track improvements over time: "Your page speed improved from 4.2s to 2.8s"

**Open questions to brainstorm:**
- How deep should the free analysis go? Too shallow = not valuable. Too deep = no reason to subscribe.
- Should we show a preview/teaser before requiring signup? (e.g., show the score, gate the recommendations)
- How do we make the report shareable? (User shares "my site scored 82/100" on social = organic growth)
- Should we compare against competitors or industry benchmarks?
- Can we auto-detect the user's industry/business type from the URL and tailor recommendations?
- What's the right rate limit? One free per email? Per URL? Per month?
- How does this connect to the onboarding flow? After analysis → "Want to run ads to this page?" → straight into campaign creation
- Design: what does the report card look like? Grades (A/B/C/D/F)? Scores (0-100)? Traffic light (green/yellow/red per category)?
- Should Blot's chat be available during the analysis to answer questions about the results?

**Tech stack (already available):**
- Firecrawl (website scraping, already integrated)
- Google PageSpeed Insights API (free, public, no auth needed)
- Claude AI (content analysis, already in pipeline)
- GA4 integration (partially built on `gar/website-analytics` branch)

**Build estimate:** 2-3 days after launch. Landing page section + API route + report card component + signup gate + one-time-free logic.

---

## 4. Archived Plans

These plans are completed or superseded. Keep for historical reference only.

| Plan | Status | Disposition |
|------|--------|-------------|
| `STRATEGY-PIPELINE-OVERHAUL.md` | Completed (7 phases) | Archive — work is done |
| `PHASE-PROMPTS.md` | Completed | Archive — prompts were executed |
| `project_strategy_phase_build.md` | Completed (Phases 0-6) | Archive — historical record |
| `project_strategy_pipeline_overhaul_v2.md` | Phases 1-2 done, 3-7 superseded | Archive — remaining work folded into this plan |
| `project_budget_pacing_overhaul.md` | Completed | Archive |
| `project_budget_step_redesign.md` | Completed | Archive |
| `project_unified_agent_refactor.md` | Completed | Archive |
| `project_dfy_model.md` | Reference only | Keep as context |
| `project_full_agency_plan.md` | Superseded | Archive — replaced by this plan |
| `project_post_test_review.md` | Planned | Folded into Phase 7 |
| `project_plan_brief_redesign.md` | Partially done | Folded into Phase 7 |
| `project_creative_review_flow.md` | Planned | Folded into Phase 6 |
| `project_plan_living_document.md` | Planned | Folded into Phase 7 |
| `project_budget_step_redesign.md` | Superseded | Archive |
| `plan.md` (root) | Partially built | Superseded — monitoring work folded into Phases 2-3 |

---

### Phase 12: Structured Reporting (v2)

Agencies send clients weekly/monthly reports. Blot should do the same automatically. This is a retention driver (users see value) and a proof-of-value mechanism (justifies the subscription cost).

#### 12A: Weekly Performance Summary Email
- Scheduled email (weekly, configurable day): "Here's how your campaigns performed this week"
- Content: spend, revenue, ROAS, CPA, conversions for each active campaign
- Comparison: this week vs last week (trend arrows)
- Blot's highlights: actions taken, recommendations made, what improved
- "Open Blot" CTA to dig into details
- Uses existing Resend infrastructure + email_preferences (new category: `weekly_reports`)

#### 12B: Monthly Report
- More comprehensive than weekly: month-over-month trends, total profit generated, best/worst campaigns
- Blot's track record: prediction accuracy, recommendations that paid off
- Cost justification: "Blot managed $X in ad spend and generated $Y in revenue. Your plan costs $Z/mo."
- Exportable as PDF or shareable link (for showing to boss/partner/investor)

#### 12C: Campaign Scorecards
- Per-campaign one-page summary: objective, budget, results, Blot's verdict
- Generated when a campaign completes or reaches a milestone
- Stored in the living document and accessible from campaign panel

---

### Phase 13: Client-Facing Output (v2)

For users who need to show results to a boss, partner, or investor.

#### 13A: Shareable Dashboard Link
- Public (authenticated by token) read-only view of campaign performance
- Clean, presentation-ready layout with key metrics, charts, and Blot's analysis
- Configurable: user picks which campaigns/metrics to include
- Auto-updating: link always shows latest data

#### 13B: PDF Export
- One-click export of campaign performance or monthly report as PDF
- Branded with Blot + user's brand (if brand kit available)
- Suitable for client meetings, investor updates, or internal reviews

---

### v3 Vision: Multi-Platform (future)

Blot is Meta-only through v1 and v2. The v3 vision expands to Google Ads, TikTok, and LinkedIn. This means:
- Platform-agnostic campaign data model (already partially in place with `campaigns` table abstracting from Meta)
- Per-platform API services (like `src/services/meta/` but for Google, TikTok, LinkedIn)
- Cross-platform budget optimization: "Move $X from Meta to Google, your search CPA is 40% lower"
- Unified reporting across platforms
- Platform-specific playbook rules (Google keyword strategy, TikTok creative formats, LinkedIn B2B targeting)

Not specced out yet. Will be planned when v2 is stable and Meta is proven.

---

## 5. Decision Log

Decisions made during planning brainstorm (2026-04-14):

| Decision | Rationale |
|----------|-----------|
| Campaigns table as first-class entity | Plans, creatives, metrics all hang off campaigns. Not conversations. |
| Free-form chat, campaigns independent | Users chat naturally. Campaign state lives on campaign entity, not in chat. |
| No Canva API integration | Canva Connect API cannot generate designs from prompts. Only blank canvases. |
| Daily cron + Meta webhooks + on-demand | Meta has no performance webhooks. Webhooks for ad rejections/account issues only. On-demand for user-requested freshness. |
| Notification click creates new conversation | Avoids multi-campaign disambiguation in existing chats. Clean context. |
| ABO for testing, CBO for scaling | ABO gives clean per-creative data. CBO/Advantage+ scales winners. Budget determines split (tier_2+). |
| Funnel messaging as defaults, not rules | Cold/warm/hot framework is convention, not proven science. Use as Bayesian prior, update with real data. |
| 70/30 prospecting/retargeting default | Research-backed standard. Not business-type-specific (data doesn't support it). |
| First-purchase economics default, LTV optional | Conservative and safe. LTV only with user input or Shopify data. |
| Products promoted to sidebar top-level | Products are what you advertise. Not a tab inside Assets. |
| Canvas removed from sidebar | Contextual tool within creative workflow, not a standalone destination. |
| No cache on campaign panel | Fresh Meta API on open. Historical metrics from DB via cron. SWR deduping handles rapid re-opens. |
| Campaign data IS the context (no chat summaries) | Everything Blot needs is on the campaign entity. Chat is ephemeral. |
| Template-based + Fal.ai hybrid for creatives | Templates for text/layout (deterministic, always works). Fal.ai for product scenes (inpainting, coherent lighting). |
| Service business creative templates | Testimonial cards, before-after, stat-forward, problem-solution, expert authority. |
