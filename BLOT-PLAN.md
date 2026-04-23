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
| 6 | Apr 17 | 4A | Playbooks + lifecycle detection + chat injection mechanism | done |
| 7 | Apr 19 | 4B, 4C, 4D, 4E | ABO/CBO, learning loop, thresholds, execution tools | 4B, 4C, 4D done |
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

### How Blot Outperforms Agencies 10x — AI-First Advantages

Agencies aren't perfect. Copying their playbooks gets us to parity, not 10x. Blot wins by doing what AI is structurally better at, then layering agency best practices on top for the areas where human-derived rules still apply.

**1. Continuous monitoring, not periodic check-ins.**
An agency checks dashboards 1-2x per day. In those gaps, a campaign can burn hundreds of dollars on a CPA spike, a broken landing page, or a rejected creative. Blot's cron runs every 6 hours and webhooks catch critical events instantly. The value: catching the $500 mistake 23 hours before the agency would.
- Key phases: 3C (webhooks), 3D (cron + email alerts), 7C (recommendations)

**2. Multi-signal correlation in a single pass.**
A human strategist checks CPA, then goes and checks frequency, then looks at creative performance — sequentially. Blot evaluates ALL signals simultaneously and finds compounding root causes: "CPA spiked because your best creative fatigued (CTR down 18%) while frequency hit 3.2 — these are compounding, not independent problems." Humans miss correlations. AI finds them.
- Key phases: 4A (lifecycle detection with holistic signals), monitoring pipeline (scoring + diagnosis)

**3. Zero sunk-cost bias.**
Agencies emotionally invest in campaigns they spent hours building. "Let's give it another week" when the data says kill it now. Blot has zero attachment. If the numbers say kill it at day 3, it says kill it at day 3. No ego, no politics, no client-management hedging.
- Key phases: 4A (scaling/pause thresholds), 7E (post-test review)

**4. Perfect institutional memory.**
After 10 campaigns, an agency strategist has general impressions. Blot has exact records: which angles won, which lost, actual CPA vs projected, variance analysis, creative format performance by audience type. Campaign 11 starts with all of that data pre-loaded and weighted.
- Key phases: 4C (learning feedback loop), 7E (product learnings)

**5. Compounding cross-user intelligence (the moat).**
This is what agencies literally cannot do. Over time, Blot sees patterns across every user's campaigns. "For ecommerce selling $50-100 products, benefit hooks with UGC imagery have a median CTR of 2.3% vs 1.1% for studio shots across 400 campaigns on Blot." No single agency has this cross-client pattern recognition at scale. This is the long-term flywheel.
- Key phases: 9A (platform benchmarks), industry benchmarks

**6. Same-day creative iteration.**
Agency creative cycle: brief (day 1) → designer queues it (day 2-3) → first draft (day 4-5) → revision (day 6-7) → live (day 8+). Blot: detect fatigue → generate 3 variations → user approves → live. Same day. When a winning creative starts dying, hours matter.
- Key phases: 6B (Fal.ai generation), 6E (creative iteration loop)

**7. Transparent reasoning with data lineage.**
Agencies say "we recommend scaling." Blot says "Scale 15% because: ROAS is 2.4x vs 1.6x break-even for 5 consecutive days, frequency is 1.8 (healthy), learning phase exited 8 days ago, last scale was 4 days ago with no CPA increase." Every recommendation shows its work. Users learn while Blot operates.
- Key phases: 4A (chat injection), 7C (recommendation cards with data trace)

**8. Statistical discipline, never gut calls.**
An agency strategist might pause an ad after 2 days because "it doesn't feel right." Blot waits for statistical significance: minimum impressions, enough conversions for the confidence tier, minimum time elapsed. No premature decisions, no premature confidence either.
- Key phases: 4A (thresholds), existing statisticalSignificancePlaybook

**Framework for every feature decision:** Does this feature leverage an AI structural advantage (1-8 above)? If yes, build it. If it's just copying what agencies do, it should be research-backed agency best practice layered on top, not the core differentiator. AI advantages first, agency knowledge second.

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

| Day | Sub-phases (planned) | Actual | Status |
|-----|-----------|--------|--------|
| 1 (Apr 15) | 1A, 1B, 1C | 1A, 1B, 1C, 1D, 1E, 1F, 2A | Ahead — completed 7 sub-phases |
| 2 (Apr 16) | 1D, 1E, 2A (start) | 3C, 3D, 4A | Ahead — monitoring + strategy playbooks |
| 3 (Apr 17) | 2A (finish), 2B | 4B + plan cascade + regeneration audit | Ahead — multi-campaign structure, DCO push, full cascade engine, 42 new tests |
| 4 (Apr 18) | 3A, 3B, 3C, 3D | | |
| 5 (Apr 19) | 4A, 4B, 4C, 4D | | |
| 6 (Apr 20) | 5A, 5B, 5C | | |
| 7 (Apr 21) | 6A, 6B, 6C, 6D | | |
| 8 (Apr 22) | 7A, 7B, 7C | | |
| 9 (Apr 23) | 7D, 7E, 9A | | |
| 10 (Apr 24) | 9B, 9C, 10A, deploy | | |

**Progress notes:**
- Days 1-2 ran ahead of schedule: completed through 4A (originally planned for Day 5)
- Day 3: 4B was originally Day 5 scope. Also fixed plan cascade regeneration gaps (optimization_event_detail, target_roas, target_cpa_cents, budget_display, refresh_cadence) and intake drafting error recovery
- Day 6 (Apr 20): 4E post-ship follow-ups (4E.1 adaptive cooldown, 4E.2 multi-action card, 4E.3 deterministic detection) + 4H (chip + product context + panel-switch history + sticky scope polish)
- Remaining: 4C, 4D, 4F (needs discussion), 4G (needs discussion), 4I (follow-ups), then Phases 5-10
- 2B (token refresh, campaign sync) completed in prior session
- 3A (chat context injection) and 3B (on-demand fresh data) completed in prior sessions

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

**CRITICAL: Playbooks must flow into chat, not just plan generation.** When a user has a campaign open and asks questions, the AI needs deterministic decision frameworks — not improvised advice from training data. Playbooks encode the rules. Chat injection makes the AI read them.

**AI-first approach to playbooks:** Agency playbooks are static — written once, applied uniformly. Blot's playbooks start with research-backed defaults but are designed to be overridden by actual performance data as it accumulates. The playbooks are the floor, not the ceiling. Blot's structural advantages (multi-signal correlation, perfect memory, zero bias) apply on top.

**Data collection for cross-user intelligence (starts Phase 4A, aggregated in Phase 9A):**
- Tag each campaign plan with `structure_type` (ADVANTAGE_PLUS, ABO_TEST, CBO_SCALE, DCO, ASC) in `plan_data`
- When `writeProductLearnings` runs at campaign completion, include structure_type, business_type, industry, aov_bracket, budget_bracket in the outcome record
- Over time, Blot aggregates: "For ecommerce at $50-100/day, Advantage+ campaigns produce median CPA of $X vs ABO at $Y across N campaigns on Blot"
- Early stage: use industry benchmarks and Meta research. As Blot's own data grows, weight shifts toward Blot-derived intelligence
- This is the cross-user moat (AI advantage #5). Data collection MUST start from day one.

**Budget intelligence strategy (logic in Phase 4A lifecycle playbook, UI in Phase 5A intake redesign):**

Blot recommends budget type (daily vs lifetime) based on campaign context — not a user dropdown:
- First campaign / testing new product → Lifetime budget. Hard cap. User feels safe.
- Scaling proven campaign → Daily budget. Flexible for 15-20% increases.
- Time-limited promotion → Lifetime budget. Natural end date.
- Always-on prospecting/retargeting → Daily budget. No natural end point.
- Budget type can change as campaign moves through lifecycle stages (testing → scaling).

Blot recommends a TOTAL campaign budget upfront, not just a daily rate. Phased breakdown:
- Phase 1 (Learning): 50 events × estimated CPA = learning cost (~7 days)
- Phase 2 (Optimize): 2 weeks at learning daily rate for testing/trimming
- Phase 3 (Scale): only if Phase 2 proves profitability, budget increases gradually
- Kill-switch guarantee: if campaign isn't working by day 3, Blot kills it early and redirects remaining budget

**When user's budget is below Blot's recommendation — adaptive strategy (ranked):**

The key insight: front-loading budget into learning phase is WRONG. Learning has the highest CPAs — front-loading means burning more money at the worst exchange rate. What matters is whether the daily rate is high enough to hit 50 events in 7 days.

Calculate required daily rate: `(50 events / 7 days) × estimated CPA`

Example: Estimated CPA is $15. Required daily: ~$107/day. Learning cost: ~$750.

*Scenario A — Budget $1,500 (covers learning + optimization):*
Proceed normally. Lifetime budget for Phase 1-2 ($750 learning + $750 optimization). If profitable, switch to daily budget for Phase 3 scaling.

*Scenario B — Budget $800 (covers learning, barely covers optimization):*
Proceed but warn: "Your budget covers a full learning phase but leaves little for optimization. If results are good, you'll need to add budget to capitalize on what Meta learned."

*Scenario C — Budget $400 (can't cover learning at required rate):*
Three options, ranked by preference:

1. **Step down the optimization event (best option — the AI move agencies rarely make).**
   If budget can't support 50 purchase events, optimize for a cheaper event:
   - PURCHASE ($15/event) → ADD_TO_CART ($3/event) → LANDING_PAGE_VIEW ($0.50/event)
   - At $400 over 7 days (~$57/day): purchases ~4/day (28 total, won't exit learning) vs add-to-carts ~19/day (133 total, exits learning fast)
   - Blot optimizes for ADD_TO_CART, exits learning, Meta learns who's interested. Once enough pixel data accumulates, Blot recommends stepping UP to PURCHASE in a future campaign.
   - Note: `IntakeConfirmCard.jsx` already has partial logic for this (switches to ADD_TO_CART when weekly events < 5). Phase 5A makes this explicit to the user with reasoning.

2. **Accept slower learning.**
   Spread budget over 14 days instead of 7. Meta may still exit learning, just slower (10-14 days). CPAs stay elevated longer, but budget isn't wasted. Some campaigns exit learning with fewer than 50 events — the 50 is Meta's guideline, not a hard wall.

3. **Be honest.**
   "This budget won't generate enough data for Meta to optimize. You'll be in Learning Limited the entire campaign, meaning 20-30% higher CPAs. If you can increase to $X, we can run a proper test."

**Kill-switch advantage (AI advantage #3 — zero sunk-cost bias):**
An agency sets a $500 learning budget and lets it run for 7 days regardless. Blot monitors daily via cron. If by day 3, signals are clearly wrong — zero conversions, CTR below 0.5%, CPA 3x target — Blot surfaces: "Day 3: This angle isn't working. 0 conversions, $150 spent, 0.3% CTR. Kill this and redirect the remaining $350 to a different approach?" User approves, remaining budget gets redeployed immediately. Total budget goes further because Blot fails fast and redirects — not after a 7-day waiting period.

**Daily metrics coverage (already in place):** The cron pipeline (`transformMetrics.js`) stores comprehensive daily values in `campaign_metrics_daily`: spend_cents, impressions, reach, clicks, conversions, conversion_value_cents (revenue), roas, ctr, cpc_cents, cpm_cents, frequency, quality/engagement/conversion rankings — per day, per entity (campaign/adset/ad). Plus funnel data per ad in `campaign_funnel_daily`. **Gap:** Real-time path (`fetchFreshCampaignData`) doesn't extract per-day conversions/revenue from daily insights — only spend and frequency. Fix in 4A: enhance `summarizeDailyTrend` to include daily ROAS, conversions, and conversion value so lifecycle detection uses real data, not proxies.

#### 4A: New Playbooks + Chat Injection

**Playbook 1: `campaignLifecyclePlaybook.js`** — the decision engine.
Detects which stage a campaign is in and returns stage-specific rules. Uses signals already available from `fetchFreshCampaignData`. No new API calls.

Stage detection uses a waterfall for PRIMARY stage, but returns ALL signal evaluations so the AI has holistic context:

```
{
  primaryStage: "learning",
  primaryEvidence: "2 of 3 ad sets in LEARNING status",
  allSignals: { dormancy, learning, declining, scaling, optimizing },
  alerts: ["Frequency is 3.2 and rising — approaching fatigue. Monitor post-learning."]
}
```

- **Dormant** (checked first): `daysDormant >= 7` OR (`activityRatio.pct < 30` AND campaign age > 14 days). Learning phase is likely reset. Don't resume — consider duplicating.
  - Research: Meta Help Center (2628521100959440) confirms learning resets on extended pause. "7 days" is practitioner consensus (Jon Loomer, Andrew Hubbard), not a Meta-documented exact threshold. Present honestly to users.
  - "Live but no budget" pattern: activityRatio < 30% on 14+ day old campaigns = effectively dormant even if status shows ACTIVE.
  - Minimum age gate (14 days) prevents false positives on young campaigns.
- **Learning** (second): any ad set has `learningStatus === "LEARNING"` or `"LEARNING_LIMITED"`. Absolute rule: don't change anything.
  - Research: Meta documents ~50 optimization events in 7 days to exit learning (Meta Help Center).
  - Budget changes >20% during learning trigger reset (Meta budget change guidelines — documented).
- **Declining** (third): frequency above threshold AND rising, OR negative spend trend with declining conversions. Diagnose root cause before action.
  - Research: frequency >3.0 for cold audiences = fatigue signal (industry consensus, Benly.ai, Search Engine Land, Sagum). >5.0 for warm/retargeting.
  - NOTE: Need per-day ROAS to detect consecutive declining days. Current `fetchFreshCampaignData` doesn't compute this — will add daily conversion value extraction to `summarizeDailyTrend`.
- **Scaling** (fourth): recent budget increase (spend trend > +10%) AND ROAS above break-even. Rules: be careful, monitor CPA for 48h.
  - Research: max +20% budget change to avoid learning reset (Meta documented). 3-day cooldown (practitioner consensus).
- **Optimizing** (default): learning complete, metrics stable, none of above triggered. Normal testing and optimization rules apply.

The waterfall determines the primary stage, but ALL signals are evaluated every time. Alerts surface secondary concerns: "You're in learning (don't change anything), but frequency is already 3.2 and approaching the 3.0 threshold. Once learning exits, you may need creative refresh immediately."

**Playbook 2: `testingStrategyPlaybook.js`** — campaign structure decision tree.

Exports `recommendCampaignStructure({ budgetTier, businessType, objective, hasProductCatalog })` → returns `{ structure, reasoning, creativeSpec }`.

The structure decision DRIVES the creative spec — Blot controls the creative pipeline, so it decides the optimal structure first, then generates exactly what's needed. The decision tree does NOT depend on how many creatives exist at decision time.

Decision tree (evaluated in order):
1. **Ecommerce + product catalog + $50+/day** → ASC (Advantage+ Shopping Campaign). Meta's ML handles targeting, bidding, and creative for catalog ads. Research: Meta reports ASC drives ~12% lower CPA vs manual campaigns for ecommerce (Meta Q4 2024). Blot's role: set up, monitor, recommend creative refreshes. creativeSpec: product-specific variations from catalog.
2. **Budget under $100/day** → DCO within Advantage+ campaign. One ad set, asset_feed_spec with component arrays. Meta tests all combinations automatically (e.g., 5 images × 5 headlines × 3 CTAs = 375 combos). Best for small budgets — no budget splitting needed, Meta's ML handles testing. Research: Meta recommends DCO for smaller advertisers. Jon Loomer, Foxwell Digital confirm DCO outperforms static ads at low budgets. creativeSpec: `{ images: 5, headlines: 5, descriptions: 5, ctas: 3, format: "components" }` (counts from creative capacity math).
3. **Budget $100-300/day** → ABO testing (15-20% budget) + CBO scaling (80-85%). Testing campaign: one creative per ad set, controlled variables. Scaling campaign: proven winners, Meta optimizes budget across ad sets. creativeSpec: `{ adsPerAdSet: 1, adSets: 3-4, format: "distinct_ads" }`.
4. **Budget $300+/day** → Same ABO + CBO with more ad sets. Can afford parallel tests (audience AND creative testing simultaneously). creativeSpec: `{ adsPerAdSet: 1, adSets: 5-6, format: "distinct_ads" }`.

Exception: if user explicitly provides fixed complete creatives (not components) and count < 3, fall back to Advantage+ with static ads regardless of budget tier. Note: "Limited creative diversity — fewer signals for Meta to optimize."

DCO implementation note: push endpoint needs `asset_feed_spec` support (arrays of images, headlines, bodies, CTAs instead of fixed creative). Logic in 4A playbook, push wiring in 4B.

- Winner graduation (for ABO): p < 0.05 significance, 15%+ outperformance, 500+ impressions, 5+ days.
- Continuous testing rule: always reserve 15-20% budget for new creative, even when scaling works.

**Playbook 3: `creativeStrategyByBusinessType.js`** — recommendations, not hard locks.
- Covers: ecommerce, service_local, service_online, saas.
- Surfaces as recommendations with context: "UGC-style imagery typically outperforms polished studio for ecommerce (Meta Creative Shop data). Your own data will override this once available."
- Shows performance breakdown per creative type when user data exists: "Your benefit hooks: 2.1% CTR. Your curiosity hooks: 0.8% CTR."
- Starting defaults are research-backed (Meta Creative Shop, Triple Whale data). Specific multiplier claims are NOT hardcoded — Blot learns what works for each user.

**Playbook 4: `scalingDecisionPlaybook.js`** — guardrails with configurable thresholds.
- Scale gate: ROAS >= 1.5x break-even for 3+ consecutive days, learning exited, frequency below fatigue threshold (1.5x multiplier is a configurable default, not a hard research number — reasoning: need profitability buffer before committing more spend).
- Pause gate: CPA > 2x target after 1,000+ impressions with no improving trend. CPA > 150% target for 5+ days post-learning.
- Revert rule: after scaling, if CPA rises >15% from pre-scale baseline within 48h, revert and wait 3 days.
- Additional cases: budget acceleration burn-in (Meta often overspends first 24h after increase — account for this), seasonal CPM inflation (flag scaling during high-CPM periods), audience size cap (frequency rising with budget = audience too small for this spend level).
- Imports existing `SCALING_RULES` from `scalingPlaybook.js` — composing, not duplicating.

**Playbook 5: `funnelMessagingPlaybook.js`** — angle priority by audience temperature.
- Cold: Benefit > Curiosity > Social Proof > Promo (order, not weights — specific percentages are NOT research-backed).
- Warm: Social Proof > Benefit > Promo > Urgency.
- Hot: Promo > Urgency > Social Proof > Benefit.
- Explicitly noted as conventional defaults, not hard science. Override with user's actual performance data when available.

**Threshold constants** (in playbooks or a shared constants file). Research backing noted for each:
- Frequency fatigue: >3.0 cold, >5.0 warm (industry consensus — Benly.ai, Search Engine Land, Sagum)
- CPA variance: <10% healthy, 10-30% watch, >30% action (configurable defaults, not hard research)
- Minimum sample: 500 impressions per ad, 48+ hours (practitioner consensus for minimum viable data)
- Learning phase: ~50 optimization events or 7 days (Meta documented)
- Scaling cadence: max +20% every 3 days, 48h monitor (20% is Meta documented, 3-day cooldown is practitioner consensus)
- Kill threshold: >2x target CPA after 1,000+ impressions, no improving trend (configurable, reasoning-based)
- Dormancy: 7+ days no spend = learning likely reset (practitioner consensus, not exact Meta threshold)

**Chat injection mechanism:**
- Update `assembleCampaignContext()` in `buildCampaignContext.js`: after building the data block, call `detectLifecycleStage(freshData)` and inject a `[STRATEGIC FRAMEWORK]` block
- Injection includes: primary stage + evidence, alerts for secondary signals, stage-specific do/don't rules
- Concise: 100-200 tokens per relevant section. Primary stage rules + any alerts. Not the entire playbook.
- Only injected when `freshData` is available. If Meta API fails, skip injection — AI still has stored health data. One-line note: "Live metrics unavailable — analysis based on stored data only."
- AI reads deterministic verdicts, then explains them in plain language. It doesn't guess thresholds.
- Also add per-day ROAS computation to `summarizeDailyTrend` in `fetchFreshData.js` (extract `action_values` from daily insights) so declining detection has real data, not proxies.

**Plan cascade re-evaluation (decision functions in 4A, orchestrator wiring in 4B/5A):**

A plan is an interconnected system. Changing one variable cascades. When ANY plan variable changes, Blot must: (1) accept the specific change, (2) re-run the full decision pipeline, (3) show what changed and why, (4) preserve user intent — never override what the user explicitly set.

Two types of plan values:
- **User-set** (locked on re-evaluation): budget amount, product selection, geo targeting, specific creatives the user wants to use, objective if user-chosen
- **Blot-derived** (re-evaluated on any change): campaign structure, creative spec, budget phasing, optimization event, target CPA/ROAS, profitability projections, ad set structure, bid strategy

The rule: user-set values are sacred. Blot-derived values get re-evaluated against the new inputs.

Core function: `reEvaluatePlan(currentPlanData, changedField, newValue)` in `src/lib/ads/business/`. Calls all decision functions (recommendCampaignStructure, computeProfitabilityCheck, learningPhaseViabilityCheck, etc.) with updated inputs, diffs against current plan, returns change summary.

**Cascade examples:**

*Example 1 — User reduces creatives from 5 to 2 (provides their own fixed ads):*
```
Changed: creative_count 5 → 2, format "components" → "fixed_ads" (user-set, locked)
Re-evaluate structure:
  - DCO requires component arrays, not fixed ads → switch to Advantage+ with 2 static ads
Re-evaluate learning:
  - 2 ads = less creative diversity, Meta has fewer signals
  - Note: "Consider adding a third variation after seeing initial results"
Re-evaluate profitability: unchanged (budget/product economics same)
```
Response: "Updated to your 2 creatives. Switched from DCO to Advantage+ with static ads since you're providing complete ads, not component variations. One note — with only 2 creatives, if one underperforms we have less to fall back on."

*Example 2 — User increases budget from $400 to $2,000:*
```
Changed: budget $400 → $2,000 (user-set, locked)
Re-evaluate tier: tier_0 → tier_1
Re-evaluate structure:
  - $2,000 / 14 days = ~$143/day, above $100 threshold
  - DCO → ABO testing (15%) + CBO scaling (85%)
Re-evaluate creative spec:
  - Was: 5 images, 5 headlines (DCO components)
  - Now: 3-4 distinct creatives for ABO test ad sets
Re-evaluate optimization event:
  - At $143/day, estimated CPA $15: ~9.5 events/day = ~67/week
  - 67 > 50 → switch ADD_TO_CART → PURCHASE
Re-evaluate learning:
  - Learning cost: 50 × $15 = $750. Budget $2,000 covers learning + optimization.
  - Phase 1: $750 learning. Phase 2: $1,250 optimization.
Re-evaluate profitability: re-run with new daily budget, projections improve
```
Response: "Here's what $2,000 changes: Campaign structure upgraded to ABO testing + CBO scaling (your budget supports proper split testing now). Switched to purchase optimization — you'll get enough events for Meta to optimize for sales directly. Creatives: 3-4 distinct ads instead of DCO components. Phasing: $750 learning, $1,250 optimization."

*Example 3 — User changes objective from SALES to LEADS:*
```
Changed: objective OUTCOME_SALES → OUTCOME_LEADS (user-set, locked)
Re-evaluate optimization event: PURCHASE → LEAD (different CPA benchmarks)
Re-evaluate profitability: can't compute profit per sale, switch to cost-per-lead framing
Re-evaluate creative spec: lead gen creative — form-focused, value exchange messaging, CTA SIGN_UP
Re-evaluate pixel: LEADS requires pixel with Lead event. Check if configured, warn if not.
Campaign structure: unchanged (budget-driven)
```
Response: "Switched to lead generation. Updated creative direction to lead capture messaging. Note: lead campaigns need the Lead event configured on your Meta pixel — [check status]. Profitability framing switches from ROAS to cost per lead since leads don't have direct revenue."

**Completed (4A):**
- `playbooks/campaignLifecyclePlaybook.js`: `detectLifecycleStage(freshData, planData)` with waterfall priority (dormant → learning → declining → scaling → optimizing). Returns `{ primaryStage, primaryEvidence, allSignals, alerts }` — evaluates ALL signals every pass, primary sets main advice, alerts surface secondary concerns. `getStageRules(stage)` returns actions/avoid/thresholds per stage. `LIFECYCLE_THRESHOLDS` constant with all thresholds tagged by research quality. `recommendBudgetType(ctx)` for daily vs lifetime selection. Imports from `creativeFatiguePlaybook` and `scalingPlaybook` — composes, doesn't duplicate.
- `playbooks/testingStrategyPlaybook.js`: `recommendCampaignStructure({ budgetTier, dailyBudgetCents, businessType, objective, hasProductCatalog })` — decision tree: ASC → DCO → ABO+CBO. Returns `{ structure, reasoning, creativeSpec, budgetSplit? }`. Structure drives creative generation (not reverse). `applyFixedCreativeOverride()` for when user provides fixed ads. `getWinnerGraduationCriteria()`, `getContinuousTestingRules()`. DCO push wiring deferred to 4B.
- `playbooks/creativeStrategyByBusinessType.js`: `getCreativeStrategy(businessType)` — recommendations (not locks) for ecommerce, service_local, service_online, saas. Formats, angle priorities, image direction, copy guidance, CTAs. No hardcoded performance multipliers. Defaults are starting points; user data overrides.
- `playbooks/scalingDecisionPlaybook.js`: `evaluateScaleReadiness()` with full gate checking (ROAS, consecutive days, learning, frequency, cooldown, seasonal). `getScaleThresholds()`, `getPauseThresholds()`, `getRevertRules()`. `getScaleRecommendation(currentBudgetCents)` with budget acceleration grace period note. Composes existing `SCALING_RULES`.
- `playbooks/funnelMessagingPlaybook.js`: `getAngleWeights(audienceTemperature)` — priority order (not percentages) for cold/warm/hot. Explicitly noted as conventional defaults, not hard science. `inferTemperatureFromObjective()`.
- `src/services/analysis/fetchFreshData.js`: Enhanced `summarizeDailyTrend` — now extracts per-day conversions (from actions), conversion values (from action_values), and ROAS. Returns `dailyConversions`, `dailyRoas`, `roasTrend` (recent 3-day avg vs prior 4-day avg). Enables real declining detection instead of proxies.
- `src/services/analysis/buildCampaignContext.js`: `assembleCampaignContext()` now calls `detectLifecycleStage(freshData, planData)` and injects `[STRATEGIC FRAMEWORK]` block between data and rules. Shows primary stage + evidence + top 2 do/don't rules + alerts. Graceful fallback when freshData is null. Removed hardcoded dormancy rule from RULES section (now handled by lifecycle playbook). Also queries `campaign_metrics_daily` and calls `buildLifecycleTimeline()` — injects `[CAMPAIGN LIFECYCLE]` block for campaigns with complex start/stop histories.
- `src/services/analysis/buildLifecycleTimeline.js`: NEW. Reconstructs run/pause timeline from daily metrics. Groups consecutive spending days into "runs" (2+ day gap = new run). Per-run: days, spend, conversions, CPA, ROAS, whether enough for learning. Pauses: duration, whether learning reset (7+ days). Summary includes: start count, learning resets, stale data guidance, stop-start pattern detection. Only injects context when campaign has 2+ runs — simple campaigns skip this.
- Dormancy recency fix: activity ratio <30% only triggers dormancy when campaign is also NOT currently spending (daysDormant >= 7). If currently active (daysDormant < 7), surfaces as an alert instead: "Low historical activity — evaluate current run independently." Prevents false dormancy flag on campaigns that were restarted after a long pause.
- Alert routing fix: alerts now surface from all signals with alert text, not just triggered signals. Allows contextual notes (like low activity on active campaigns) to reach the AI.

#### 4B: Multi-Campaign Structure + DCO Push + Plan Cascade — COMPLETE (Apr 18)

**Three deliverables:** (1) Multi-campaign structure in plans, (2) DCO + multi-campaign push support, (3) Plan cascade re-evaluation.

**Campaign structure vs ad set structure — two orthogonal decisions:**
- Strategy structure (from `recommendCampaignStructure`): DCO / ABO+CBO / Advantage+ — decides how many Meta campaigns and their purpose
- Audience structure (from `buildCampaignStructure`): broad / lookalike / retargeting — decides which ad sets within each campaign
- These compose: `buildMultiCampaignStructure` calls `recommendCampaignStructure` for strategy, then `buildCampaignStructure` per-campaign with constraints:
  - ABO test campaign: broad audience only (isolate creative variable)
  - CBO scale campaign: all audience types (broad + lookalike + retargeting if available)
  - Single-campaign types (DCO, Advantage+): all audiences in one campaign

**plan_data.campaigns array:**
- Always an array (single-element for small budgets, multi for large)
- Each element: `{ structure_type, purpose, budget_pct, ad_sets: [...], creative_format, creative_spec }`
- DCO: `campaigns[0]: { structure_type: "DCO", purpose: "combined", creative_format: "components", creative_spec: { images: 5, headlines: 5, descriptions: 5, ctas: 3 } }`
- ABO+CBO: `campaigns[0]: { structure_type: "ABO_TEST", purpose: "creative_testing", budget_pct: 15, ad_sets: [broad] }`, `campaigns[1]: { structure_type: "CBO_SCALE", purpose: "scaling", budget_pct: 85, ad_sets: [broad, lookalike?, retargeting?] }`
- Advantage+: `campaigns[0]: { structure_type: "ADVANTAGE_PLUS", purpose: "combined" }`
- ASC deferred — requires product catalog integration that doesn't exist yet. `recommendCampaignStructure` gates on `hasProductCatalog` (always false).

**Multi-campaign DB storage:**
- Two rows in `campaigns` table for ABO+CBO, both linked to same `plan_id` 
- Add `campaign_role` column: "test" | "scale" | "combined"
- Existing sync code works (one row = one Meta campaign)

**Push endpoint updates:**
- Multi-campaign: loop over `plan_data.campaigns` array, create separate Meta campaigns per element
- DCO: create ad with `asset_feed_spec` (component arrays) instead of fixed creative. Add `assetFeedSpec` support to `createCreative`.
- CBO: set budget on campaign level (not ad sets). `createCampaign` already supports `dailyBudget`/`lifetimeBudget` — just need to pass it for CBO campaigns. `is_adset_budget_sharing_enabled` omitted (defaults to true on Meta side).
- ABO: current behavior (budget on ad sets, `is_adset_budget_sharing_enabled=false`)
- Store all created meta_campaign_ids — one `campaigns` table row per Meta campaign

**Plan cascade re-evaluation:**
- Extend `evaluatePlanChange` (not a separate function) to return `cascadedChanges` alongside verdicts
- After evaluating user's change, re-run `recommendCampaignStructure`, `recommendBudgetType`, `computeProfitabilityCheck`, `learningPhaseViabilityCheck` with updated values
- Diff against current plan, return `cascadedChanges: [{ field, oldValue, newValue, reason }]`
- Wire into `proposePlanEdit`: after user approves, apply cascaded changes to plan_data
- Already-pushed plans: detect `meta_campaign_id` on plan, flag `requiresMetaRecreation: true` when structure changes. AI warns user, doesn't auto-archive.

**Bid strategy:** Default LOWEST_COST_WITHOUT_CAP everywhere. COST_CAP deferred until we have historical CPA data from real campaigns (requires `bid_amount` field, risky if set too low). Store `bid_strategy` in plan_data for future use.

**special_ad_categories detection:** Map brand_kit industry to Meta special categories (real estate → HOUSING, lending/mortgage → CREDIT, staffing/recruiting → EMPLOYMENT). Store in plan_data, pass to createCampaign.

**Plan brief UI:** Add `CampaignStructureSection` component — renders per structure type:
- DCO: component counts, explanation that Meta auto-combines
- ABO+CBO: two-row layout showing test vs scale campaigns with budgets
- Single campaign: current ad set view

**Completed (Apr 18):**
- `src/lib/ads/draft/buildMultiCampaignStructure.js`: Composer function — calls `recommendCampaignStructure` for strategy, `buildCampaignStructure` per campaign for audiences, `recommendBudgetType` for budget type. ABO test: broad only. CBO scale: all audiences.
- `src/lib/ads/draft/getCampaignsFromPlan.js`: Backward compat — normalizes old plans (pre-4B) into single-campaign array.
- `src/lib/ai/tools/proposePlanDocument.js`: Uses `buildMultiCampaignStructure`, stores `campaigns` array + `structure_decision` + `budget_type` in plan_data. Creates one campaigns table row per campaign entry with `campaign_role`.
- `src/services/meta/campaigns/push.js`: Multi-campaign loop, DCO creative via `asset_feed_spec`, CBO campaign-level budget, ABO ad-set-level budget. Error handling archives all partially-created campaigns.
- `src/services/meta/ads/write.js`: `createCreative` now supports `assetFeedSpec` parameter for DCO.
- `src/services/meta/ads/buildAssetFeedSpec.js`: Builds `asset_feed_spec` from generated ads + experiments.
- `src/app/api/plans/[id]/push/route.js`: Multi-campaign DB writes — updates all campaign entities, stores `campaign_entity_ids` on plan.
- `src/lib/ads/business/detectCascadedChanges.js`: Re-runs playbooks with hypothetical values, detects structure/budget-type/optimization/creative cascades.
- `src/lib/ads/business/evaluatePlanChange.js`: Extended with `cascadedChanges` and `requiresMetaRecreation` in return value.
- `src/lib/ads/business/applyPlanEdit.js`: Added `"structure"` to REGEN_RULES for budget_cents and objective.
- `src/app/api/plans/[id]/route.js`: PATCH handler recomputes `campaigns`, `ad_sets`, `structure_decision`, `budget_type` when `regenerate` includes `"structure"`.
- `src/lib/ads/business/specialAdCategories.js`: Maps industry to Meta special_ad_categories (HOUSING, CREDIT, EMPLOYMENT).
- `CampaignStructureSection/`: Plan brief UI showing DCO component counts or ABO+CBO campaign cards.
- `CascadeWarning.jsx`: Renders cascaded changes and Meta recreation warning in PlanEditApprovalCard.
- `AdvancedDetails.jsx`: Shows per-campaign ad sets when multi-campaign.
- `StrategySection.jsx`: Shows structure type with explanation.
- Migration: `campaign_role` column on campaigns, `campaign_entity_ids` JSONB on campaign_plans.
- Tests: 42 new vitest tests for buildMultiCampaignStructure, getCampaignsFromPlan, detectCascadedChanges, specialAdCategories, buildAssetFeedSpec. All 524 tests passing.

**Bugs found & fixed during 4B verification:**
- `structure is not defined` — leftover reference to old variable in proposePlanDocument's buildDecisionWhys call
- CBO lifetime campaigns missing `end_time` on campaign object — Meta API would reject. Added startTime/endTime support to createCampaign.
- DCO `descriptions` array never populated in buildAssetFeedSpec — added extraction from exp.descriptions
- Empty experiments → empty bodies/titles → Meta rejects DCO creative. Added fallback defaults.
- `getCampaignsFromPlan(null)` returned campaign with `budget_cents: undefined` — now returns `[]`
- DCO `createdAds` count inflated (N generated ads x M ad sets mapped to each Meta ad) — fixed to 1 mapping per Meta ad
- Intake drafting stuck on tool error — `intakeDrafting`/`intakeActive` not cleared when AI responded with error instead of plan. Added detection in useChat.js done handler.
- No-op changes appearing in approval card (AI sending budget $1100→$1100 alongside real changes) — proposePlanEdit now filters out changes where new_value matches current plan value.

**Regeneration audit — 5 gaps fixed in PATCH /api/plans/[id]:**
- `optimization_event_detail` — never recomputed. Now rebuilds with fresh weekly_purchases/weekly_atc/reason.
- `success_metrics.target_roas` — not recomputed on margin change. Now recalculates via calculateBreakEvenROAS.
- `success_metrics.target_cpa_cents` — not recomputed on margin/AOV change. Now recalculates via calculateBreakEvenCPA. This was the most consequential gap: stale target_cpa_cents poisoned viability, learning_phase, creative_capacity, and decision_whys downstream.
- `budget_display` — cosmetic string not updated. Now recalculates via formatBudgetDisplay.
- `refresh_cadence` — depends on budget_tier but never updated. Now reads from BUDGET_TIERS[tier].refreshCadence.

#### 4C: Learning Feedback Loop

**Scope (revised after audit):** Wire `product_learnings` into plan generation as decisional data, not decorative. The original "80/20 weight" framing is replaced with confidence-aware Bayesian blending using existing infra (`rollupMetricsFromCampaigns.bayesianPastWeight`).

**Data layer:**
- Use `product_details.products[0].id` from intake directly (drop the name `ILIKE` weak link).
- Filter `product_learnings` query to `blot_assessment IN ('complete', 'complete_early_stop')`.
- Add `learning_status` to `actual_metrics` JSONB at write time, sourced from Meta's `learning_stage_info` (already ingested by `services/meta/adsets/transform.js`). Worst status across the campaign's ad sets wins.
- Populate `audience_insights` JSONB (currently always-null ghost field) from `level='adset'` rows in `test_evaluations` — `lifecycleUpsert.js` already writes them; only the read path is missing.

**Math layer:**
- Bayesian-blend historical CPA across completed learnings using the existing 50-event half-point (matches Meta's learning-phase exit threshold — same anchor `rollupMetricsFromCampaigns` uses).
- **Prior is projected CPA from current campaign math, NOT break-even.** Break-even is a business constraint (max allowable), not a probabilistic forecast — blending toward it produces meaningless numbers between "what happened" and "what can't happen." Projected CPA = `predictions.totalSpendCents / predictions.projectedConversions`, derived from Bayesian-blended CPM/CTR/CVR — a real probabilistic prior that's independent of this product's history.
- Apply a confidence multiplier per row: `SUCCESS` = 1.0×, `LEARNING` = 0.5×, `LEARNING_LIMITED` = 0.25×, `complete_early_stop` = 0.25×. Decisive losers (CPA variance > 50%) excluded from blend; counted only for angle/audience signal.
- Confidence label: `high` (≥100 weighted events + all-SUCCESS), `med` (30–100), `low` (<30 OR past_weight < 0.3 — prior dominating, expected mostly echoes projection).
- When no prior available (missing predictions), return raw weighted historical average with confidence forced low.
- Expose `expected_cpa_cents` on `plan_data` alongside `target_cpa_cents`. Break-even stays as the viability ceiling; expected is the probabilistic projection.

**Plan-generation layer:**
- `prefillPlanFields` returns `expected_cpa_cents`, `suggested_angle` (single — see Phase 6 deferred note), `audience_priorities` ranked from prior winners, plus a confidence string for UI.
- `creativePlanFromPlaybook.pickAngle` becomes learning-aware: prefer angle from best-performing past campaign, exclude angle from most-recent decisive loser. No calendar-based exclusion.
- `buildAudienceConfig` accepts `priorAudienceInsights`; winners get the larger budget split.

**Surface layer:**
- `BudgetImpactSimulator` shows historical CPA vs break-even when ≥1 completed learning exists.
- `VerdictHero` adds "Your historical CPA: $X (N campaigns, confidence: high/med/low)" secondary line.
- `PriorLearningsNote` rewritten with honest copy + audience insight + confidence framing. CPA/CPL label branches on objective.
- `evaluateCheckpoints` variance compares against `expected_cpa_cents` when present, break-even otherwise. New "regression vs your norm" surface separate from "exceeds break-even."

**Deferred (out of 4C — see notes elsewhere):**
- Multi-angle creative batches → Phase 6 (creative pipeline). 4C stores `suggested_angle` singular; generalizes to array there.
- Cross-user pattern injection from `platform_benchmarks` → Phase 9A.
- Lead-quality / LTV feedback loop for service businesses → Phase 9B.
- Audience-level learning consumption beyond winner prioritization (full-funnel audience escalation) → Phase 4F + 4G.

**Completed:**

*Data layer*
- `writeProductLearnings` records `learning_status` (from cron-synced `plan_data._learningStatus`), populates `audience_insights` from ad-set-level `test_evaluations` (was always-null ghost field), writes `creative_count` from the experiment.
- `buildAudienceInsights` helper exported for testability — maps `winner_entity_id` → `audience_type` via persisted `meta_adset_id`. Handles legacy flat `ad_sets` fallback, JSON-string `variations`, unknown/unmapped ad sets.
- Push route (`/api/plans/[id]/push`) persists `meta_adset_id` into `plan_data.campaigns[].ad_sets[]` (and legacy flat `plan_data.ad_sets[]`) so `audience_insights` can map winners → audience_type at completion time. Positional mapping from push result's `adSetMappings`.
- `bulkIntakeController` uses `product_details.products[0].dbId` (UUID) from intake directly, falls back to `id` only if UUID-shaped, else name match. Filters to `blot_assessment IN ('complete', 'complete_early_stop')`, selects `audience_insights`.

*Math layer*
- `applyProductLearnings` helper (src/lib/ads/business/applyProductLearnings.js). Bayesian CPA blend using existing 50-event half-point.
- **Prior is `projectedCpaCents` (from `predictions.totalSpendCents / projectedConversions`), NOT break-even.** Break-even retained only as last-resort fallback for backward compat.
- Confidence multipliers for `learning_status`: SUCCESS 1.0, LEARNING 0.5, LEARNING_LIMITED 0.25, complete_early_stop 0.25.
- Confidence label: high (≥100 events + all-SUCCESS), med (30–100), low (<30 OR past_weight <0.3 — prior dominating).
- Decisive losers (CPA variance >50%) excluded from blend; counted in summary for honest user framing.
- Angle selection: picks lowest-CPA completed campaign's winning angle, excluding any angle from the most-recent decisive loser.
- Audience priorities: ranks winning audience types by weighted average CPA, excludes types from decisive losers' losing_audiences.

*Plan-generation layer*
- `prefillPlanFields` calls `applyProductLearnings` with projectedCpaCents prior. Returns `expected_cpa_cents`, `expected_cpa_confidence`, `suggested_angle`, `suggested_angle_rationale`, `audience_priorities`, `learning_summary`. Passes `audiencePriorities` into `buildAudienceConfig`.
- `buildAudienceConfig` accepts `audiencePriorities`, exposes `preferredAudienceType`.
- `buildCampaignStructure` tilts budget split toward `preferredAudienceType` (+10pp capped at 60%) when multi-ad-set structure exists. Rebalances proportionally, re-normalizes cents. Reasoning text appended when tilt applies.
- `pickAngle` accepts `opts.suggestedAngle`. **Override wins as long as angle exists in `ANGLE_TYPES` — NO funnel-stage filter.** Data > theory: if benefit won for this product at SALES objective (SALES normally gets hot-funnel-only angles: promo/social_proof/authority), benefit still wins. Brand-hint logic only runs when no historical winner.
- `runCreativeBatchForPlan` passes `pd.suggested_angle` through to `creativePlanFromPlaybook`.
- `proposePlanDocument` accepts new args, writes all decisional fields into `plan_data`. `target_cpa_cents` unchanged (remains break-even ceiling).

*Surface layer*
- `/api/product-learnings?product_id=<uuid>` endpoint. UUID pattern validation — returns `{learnings: []}` for non-UUID input (manual products carry `shopify_product_id`-style strings in their `id` field).
- `useProductLearnings` SWR hook. UUID-validates client-side too — skips network fetch entirely for non-UUID ids.
- `IntakeMarginCard` preserves `dbId` in its `product_details` output (was dropping it).
- `BudgetImpactSimulator` uses `product.dbId` (not `product.id`), passes `projectedCpaCents` to the hook. `BudgetStrengthIndicator` renders `HistoricalCpaLine` (blue tile: "Your historical CPA: $X · N campaigns · confidence").
- `VerdictHero` renders historical-blend expected CPA as a metric row tile when present. Labeled by objective (CPA / CPL / CPC).
- `PriorLearningsNote` rewritten — honest copy, objective-aware cost label, renders `suggested_angle_rationale` and primary audience insight from real numbers. Fabricated percentages removed.
- `evaluateCheckpoints.computeVariance` writes `expected_cpa_pct` when `plan_data.expected_cpa_cents` exists. `assessPerformance` attaches `regression_note` when CPA is >20% above historical norm — separate from break-even variance.

*Tests — 35 new (full suite 582/582 passing)*
- `applyProductLearnings.test.js` — 19 tests. Full coverage: 0/1/2+ learnings, mixed learning_status, all-early-stop, decisive-loser exclusion, conflicting winners, audience priorities, confidence labels, past_weight <0.3 rule, prior fallback chain (projected → break-even → raw historical), objective-aware cost label.
- `buildAudienceInsights.test.js` — 9 tests. Null paths, winner/loser bucketing, legacy flat ad_sets fallback, unknown ad set skipping, JSON-string variations, eval status passthrough.
- `pickAngleOverride.test.js` — 8 tests. Override wins over default and brand-hint, off-funnel historical winner still wins (the data-beats-theory case), invalid angle falls back.
- `audienceTilt.test.js` — 8 tests. Default split unchanged when no priority, +10pp redistribution, cap at 60%, no-op when preferred absent from structure, budget_cents re-normalized.
- `evaluateCheckpoints.test.js` extensions — 11 tests for `expected_cpa_pct` variance and `regression_note` behavior (fires only >20%, attached across all verdicts including outperforming).
- `prefillPlanFields.test.js` extensions — 3 Phase 4C scenarios: no learnings, 2 SUCCESS blend, audiencePriorities flows into audienceConfig.

*Bugs surfaced + fixed during end-to-end testing*
- **UUID handling for manual products** (4-layer defense added). `products.id` is UUID but intake's `product_details.products[0].id` is `shopify_product_id` ("manual-<ts>" string). Real UUID lives in `dbId`. Fixes: IntakeMarginCard preserves dbId, BudgetImpactSimulator reads dbId, hook validates UUID, API returns `[]` for non-UUID (not 500), bulkIntakeController uses dbId when UUID-shaped.
- **Break-even was wrong Bayesian prior.** Initial 4C shipped with `breakEvenCpaCents` as the prior; produced an honest-but-meaningless $19 forecast for a user whose historical CPA was $24. Swapped to `projectedCpaCents` (real probabilistic prior from current campaign math). New forecast: $26, matches actual performance within $2.
- **pickAngle funnel-filter gate.** Initial 4C required `candidates.includes(suggestedAngle)` for override to apply. Backfired: SALES → hot-funnel only → `benefit` not in candidates → override skipped → fell through to brand-hint → picked `promo`. Removed the gate.
- **Creative schema upper bounds mismatch** (pre-existing, not 4C). `getCreativeMixByTier.tier_3` asks AI for 8 headlines; schema capped at 6 → `AI_NoObjectGeneratedError`. Bumped caps across all fields. Blocked approve flow for any tier_3 plan.

#### 4D: Scaling/Pausing Thresholds in Plan Brief

**Why:** Users approve a plan and push it live, then wonder "when will Blot scale? When will it pause?" The rules exist in `scalingDecisionPlaybook` but aren't surfaced. Per BLOT-PLAN §1.7 (transparent reasoning with data lineage), every recommendation shows its work. This is the pre-launch contract: Blot tells users exactly what it'll watch for, grounded in their specific numbers.

**What we show:** A "Scale & Pause Rules" block in GamePlanSection, replacing the generic agency-prose contingencies ("Pause and investigate"). All thresholds interpolated from the user's `target_cpa_cents` (break-even) — not generic percentages.

**Anchoring decisions:**
- **Pause rule anchored to `target_cpa_cents` (break-even × 2).** Matches runtime: `evaluateCheckpoints` already fires `cpa_above_150pct` against break-even. Plan brief must mirror runtime behavior.
- **Scale rule expressed as CPA floor (break-even ÷ 1.5).** Same vocabulary as pause. No ROAS jargon. `1.5× break-even ROAS` and `CPA < break-even / 1.5` are mathematically identical gates — CPA reads cleaner for non-marketers.
- **Regression-alert line when `expected_cpa_cents` exists (Phase 4C):** secondary "investigate, don't pause" tile. Anchored to historical norm, not break-even.
- **Objective-aware copy:** reuse Phase 4C's `costLabel` switch (`OUTCOME_LEADS → CPL`, `OUTCOME_TRAFFIC → CPC`, default `CPA`). For AWARENESS objective, skip the section entirely — no meaningful CPA anchor.
- **Relative learning-phase phrasing:** "after Blot exits learning phase," not "by day 12." Learning exit is a Meta runtime signal; fake precision erodes trust.
- **HITL language:** "Blot recommends" (not "Blot will"). Reinforces human-in-the-loop is non-negotiable.

**Deferred (intentionally):**
- **Audience split 70/30 in `audienceStrategy.js`:** removed from scope. Current tiered viability logic (retargeting 15–25% above 1000-pool, lookalike 15–30% by confidence tier, cold = remainder) is research-backed and more sophisticated than a flat 70/30. Replacing would regress behavior.
- **Revert rule surface + enforcement:** moved to Phase 4E (below). Revert logic requires a recorded scale baseline — which only exists once the `scale_budget` tool writes one. Surfacing a revert rule Blot can't enforce = false advertising. Ships together with 4E.
- **Lookalike seeding from sub-1000 retargeting pools:** Phase 4F (audience building). When pool is 100–999, too small for retargeting but viable as a lookalike seed (Meta allows 100-match seeds).

**Implementation:**
- `buildGamePlan()` (src/lib/ads/business/buildGamePlan.js): add `scaling_rules` + `pausing_rules` arrays to returned game_plan. Import `getScaleThresholds` / `getPauseThresholds` from `playbooks/scalingDecisionPlaybook.js`. Interpolate with `target_cpa_cents`, `expected_cpa_cents`, `objective`. Keep existing `contingencies` array (still consumed by `evaluateCheckpoints.js` at runtime).
- `GamePlanSection.jsx`: replace the `contingencies` rendering block with a structured Scale & Pause Rules block. Read `scaling_rules` / `pausing_rules` from game_plan; fall back to runtime compute if missing (old plans). Objective-aware cost label. Conditional regression-alert line when `expected_cpa_cents` is populated.
- `/api/plans/[id]/route.js`: recompute `game_plan` on PATCH when `target_cpa_cents`, `expected_cpa_cents`, or `objective` changes (extend existing regen flow from Phase 4B).
- Tests: scale/pause interpolation math, objective-aware labels, regression rule conditional, AWARENESS skip, missing target_cpa_cents graceful handling.

**Completed (Apr 18):**
- `src/lib/ads/business/buildScalePauseRules.js`: NEW pure helper. Returns `{ scaling_rules, pausing_rules, rules_unavailable_reason? }` from `{ targetCpaCents, expectedCpaCents, objective }`. Scale threshold = `round(targetCpaCents / 1.5)`, pause = `targetCpaCents × 2`, regression = `round(expectedCpaCents × 1.2)`. Normalizes short-form objectives ("SALES" → "OUTCOME_SALES"). AWARENESS returns empty arrays with reason `"awareness_objective"`. Missing/zero `targetCpaCents` returns reason `"no_target_cpa"`. Cost label switch reuses Phase 4C pattern (LEADS → CPL, TRAFFIC → CPC, default → CPA).
- `src/lib/ads/business/buildGamePlan.js`: Accepts `targetCpaCents`, `expectedCpaCents`, `objective`. Calls `buildScalePauseRules` and merges `scaling_rules`, `pausing_rules`, `rules_unavailable_reason` into returned game_plan. Existing `contingencies` array preserved — `evaluateCheckpoints.js` still reads it at runtime.
- `src/lib/ai/tools/proposePlanDocument.js`: Passes `targetCpaCents`, `args.expected_cpa_cents`, `metaObjective` into `buildGamePlan`.
- `src/app/api/plans/[id]/route.js`: PATCH regen (budget|goal path) passes the same three params to `buildGamePlan`, so rules recompute when margin/AOV/objective changes.
- `src/components/features/home/PlanBriefView/GamePlanSection.jsx`: Removed `CONTINGENCY_LABELS`, `CONTINGENCY_ACTIONS`, and the `ContingencyRow` renderer. New `ScalePauseRules` + `RuleLine` components. Reads `game_plan.scaling_rules` / `pausing_rules` when stored; runtime-fallback via `buildScalePauseRules` for old plans (from `data.success_metrics.target_cpa_cents` + `data.expected_cpa_cents` + `data.objective`). AWARENESS renders a single explanatory note. HITL copy ("Blot recommends"). Relative learning-phase phrasing ("after Blot exits learning phase"). Cost nouns: "cost per sale" / "cost per lead" / "cost per click".
- Tests: 16 new in `__tests__/buildScalePauseRules.test.js` covering interpolation math, regression conditional, objective-aware labels, AWARENESS skip, missing-input paths, short-form objective normalization, `getCostLabel` helper. Full suite 598/598 passing.

**End-to-end verified (Apr 19):**
- Generated a SALES plan with $7.49 break-even CPA. Stored `game_plan.scaling_rules[0].cpa_threshold_cents: 499` ($4.99 = $7.49/1.5) and `pausing_rules[0].cpa_threshold_cents: 1498` ($14.98 = $7.49×2). Math correct.
- Low-CPA rounding path verified — rules render as $5 / $15 via `Math.round(cents/100)`.
- `expected_cpa_cents: null` → regression rule correctly omitted (single pause rule rendered).
- `objective: "SALES"` stored in short form — helper normalizes to `OUTCOME_SALES` for label selection.

**Gotchas for future Claude Code sessions:**
- **Dev server restart required after buildGamePlan.js / proposePlanDocument.js / lib-layer changes.** Next.js HMR does NOT pick up server-side library changes reliably. If a user reports "I don't see the new UI after a plan regen," first suspect: stale server bundle. Fix: `rm -rf .next && npm run dev` + hard browser refresh (Cmd+Shift+R).
- **Component-only changes (GamePlanSection.jsx etc.)** hot-reload cleanly, but if the browser cached an earlier broken bundle, still hard-refresh.
- **Low-AOV products push thresholds below $10.** The `Math.round(cents/100)` rendering will collapse e.g. $4.99 → $5. That's the right call for readability, but validate visually that thresholds still read as distinct values (a product priced low enough that scale threshold rounds to $0 would need a different rendering path — not seen in practice yet).

**Product architecture note — objective selection (relevant for Phase 4D + any future phase that surfaces objective-specific copy):**
The current intake flow does NOT let the user pick an objective. `computeIntakeOptions` at `src/lib/ads/business/computeIntakeOptions.js:126` sets `recommendations.suggestedObjective` from the top-ranked `objectiveKey` (derived from brand kit / business model). The confirm step submits that as `answers.objective` (see `IntakeConfirmCard.jsx:144`). Downstream, `prefillPlanFields.js:100-110` reads it.

**Implications for testing objective-dependent UI (LEADS / TRAFFIC / AWARENESS paths):**
1. Default intake always produces the business's default objective (usually SALES for ecommerce, LEADS for services).
2. To exercise non-default paths manually:
   - **Chat plan-edit**: ask Blot to change objective post-generation. `applyPlanEdit.js:18` includes `objective: [..., "goal", "structure"]` in REGEN_RULES, so PATCH regen fires and Phase 4D rules recompute.
   - **Brand kit flip**: temporarily change industry/business_type in Settings → BrandKit, generate a new plan, revert.
   - **Direct Supabase edit**: mutate `plan_data.objective` on a draft plan. Note that stored `scaling_rules`/`pausing_rules` won't recompute — the component's runtime fallback reads the fresh objective only if stored rules are blanked out (set to null). This is the code path that verifies the fallback.
3. **If future phases introduce a user-facing objective picker**, remove this caveat and simplify test paths.

#### 4E: Execution Tools (Campaign Actions via Chat)

**Why:** Right now Blot can analyze and recommend but can't ACT. When Blot says "pause this ad set" or the user says "scale my budget to $30/day", the user has to go to Meta Ads Manager and do it manually. A real agency executes for you.

**Scope:** Basic campaign mutations via chat with HITL approval. Each action surfaces an ApprovalCard — user clicks to confirm before execution.

**Tools to build** (in `src/lib/ai/tools/`):
- `pause_campaign` — pause campaign/ad set/ad. Params: entity_type, entity_id, reason. Calls `updateCampaign/updateAdSet/bulkUpdateAds` with `status: "PAUSED"`.
- `resume_campaign` — resume paused campaign/ad set/ad. Same structure, `status: "ACTIVE"`.
- `scale_budget` — change daily/lifetime budget on campaign or ad set. Params: entity_type, entity_id, new_budget_cents, reason. Guardrail: max +50% per change, must cite data. **On execution: snapshot baseline CPA to `plan_data.scaling_history` JSONB (no schema change).** Baseline is trailing 7-day CPA at scale time — enables revert check downstream.
- `duplicate_campaign` — copy a campaign for fresh testing. Params: campaign_id, new_name. Calls `copyCampaign`.

**Wiring:**
- Add to `buildToolsForMode("analyze")` and `buildToolsForMode("execute")` — but ONLY when `hasCampaignContext` is true (user must be viewing a campaign)
- Each tool returns structured data for an ApprovalCard (same pattern as propose_plan_edit)
- On approval: execute the mutation on Meta, log to `decision_log`, create audit entry
- On rejection: log dismissal, no mutation

**Revert rule (wired alongside `scale_budget`):**
Deferred from Phase 4D because revert requires a recorded scale baseline, which only exists once `scale_budget` writes one. Shipping together keeps the scale/revert story in one PR.

- `scale_budget` on execution writes `{ scaled_at, baseline_cpa_cents, new_budget_cents, previous_budget_cents }` to `plan_data.scaling_history` array. JSONB — no schema change.
- Extend `evaluateCheckpoints.js`: when most recent scaling_history entry is < 72h old, compare current 24-48h CPA against baseline. If rise ≥ `getRevertRules().cpaRiseThresholdPct` (15%, practitioner consensus — not Meta-documented) within 48h monitor window, surface revert recommendation. Grace period: skip check in first 24h (Meta front-loads spend after budget increase — CPA looks inflated).
- Revert recommendation surfaces as an ApprovalCard via a new `recommend_revert_scale` tool path (same ApprovalCard pattern). On approval, call `scale_budget` with the previous budget.
- Wire `evaluateScaleReadiness()` into the runtime scale recommendation path (currently defined in `scalingDecisionPlaybook.js` but never called). Replaces the basic diagnosis rule match in `diagnosis/rules.js:scale_opportunity`.
- **Only once the above is wired**, add a "revert watch" line to `GamePlanSection` Scale & Pause Rules block: "After any scale, Blot watches for CPA rise. If your cost per sale rises 15%+ within 48h, Blot will recommend reverting."

**Research provenance for plan brief copy:** 15% CPA rise threshold and 48h window are practitioner consensus (Marpipe, Admetrics — 2026-03-27 accessed). Meta does not document these. Surface honestly if users ask.

**Completed (Apr 19):**

*New AI tools* (`src/lib/ai/tools/`)
- `pauseEntity.js` — HITL ApprovalCard for pause on campaign/adset/ad. Returns `pending_action { action: "campaign_action", payload }`.
- `resumeEntity.js` — Resume with dormancy warning when last-spend row is 7+ days old (cheap DB check, no Meta API call).
- `scaleBudget.js` — Computes trailing-7d baseline CPA from `campaign_metrics_daily`, stores in payload. `evaluateScaleReadiness` signals (learning phase, >20% change, >50% change, cooldown) render as **warnings on the card, never tool errors** — per `feedback_no_hard_blocks`. Approve button stays live.
- `duplicateCampaign.js` — Warns when source has >3 ads (Meta deep-copy sync limit). Payload explains the two-stage flow: Meta copy PAUSED + new draft plan + second HITL approval before launch.
- `recommendRevertScale.js` — Proactive card (includes snooze selector). Reads the matching `scaling_history[]` entry, computes current CPA from post-grace metrics.

*Execute API route* (`src/app/api/campaign-actions/execute/route.js`)
- POST handler with ownership gate (campaigns.meta_campaign_id + campaign_metrics_daily lookups + plan_data.campaigns[].ad_sets[].meta_adset_id fallback).
- Dispatch on `action_type`: pause/resume/scale/duplicate/revert/dismissed.
- On scale success: appends to `plan_data.scaling_history[]` + mirrors new budget into `plan_data.campaigns[].ad_sets[].budget_cents` (Q5-A live-state sync).
- On duplicate success: INSERTs new `campaigns` row (`status='planning'`) + clones source `plan_data` into new `campaign_plans` row (`status='draft'`, scaling_history/audit_log cleared, launch timestamps removed, meta IDs stripped). Returns new `plan_id`.
- On revert: same path as scale but with `previous_budget_cents` + marks `scaling_history[N].reverted_at`.
- On dismissed: writes `decision_log` with `action_type='dismissed'` and `params: { snooze_until, scope }` — the cron watcher reads this in `shouldSurfaceRecommendation`.
- Every mutation writes a `decision_log` row using the new columns (`action_type`, `entity_type`, `entity_id`, `params`, `result`, `error`, `executed_at`).

*History API + UI trust surface*
- `src/app/api/campaigns/[id]/history/route.js` — merges `decision_log` rows + plan `audit_log` entries for a campaign, scoped to user_id.
- `src/components/features/ads/AdCampaign/CampaignDetailPage/CampaignHistoryLog/` — timeline view on OverviewTab under a details disclosure. Renders verb + entity + budget delta + reason + outcome. Answers Q5 trust ask.

*ApprovalCard UI* (`src/components/features/chat/CampaignActionApprovalCard/`)
- Unified card for all 5 action types. Shared Shell + action-specific ActionSummary.
- Warnings render in an amber-outlined block with source citation (Meta documented / practitioner consensus / Blot design) and `sources_cited` list.
- Snooze selector on proactive cards (5 presets: tomorrow / 3 days / 7 days / not again for campaign / mute action_type 48h). Snooze POSTs `action_type='dismissed'` with scope + snooze_until so the cron gate respects it next pass.
- Transparency line on proactive cards: *"Blot will keep surfacing this opportunity. [Mute for 48h?]"*
- Routed in `ChatMessage.jsx` for `pending_action.action === "campaign_action"`.

*Revert watcher + proactive scale surfacing* (`src/services/analysis/evaluateCheckpoints.js`)
- `evaluateRevertConditions(adminClient, userId, plan)` — iterates `plan_data.scaling_history[]`, filters to unreverted entries in the [24h grace, 72h outer] post-scale window. Computes current CPA from `campaign_metrics_daily` rows after grace end. If rise ≥ `getRevertRules().cpaRiseThresholdPct` (15%) and entity is not in learning, fires notification + optional email (gated by unread dedup).
- `evaluateProactiveScale(adminClient, userId, plan)` — CBO campaigns only (budget_level === "campaign"). Calls `evaluateScaleReadiness()` with ROAS, consecutiveDaysAbove, learningExited, frequency, lastScaledAt computed from DB rows. Fires notification when `canScale: true`.
- Both guarded by `shouldSurfaceRecommendation` → checks `decision_log` for active dismissals (by `params.scope` + `snoozed_action_type` + optional `snoozed_entity_id`) and `notifications` for unread duplicates.
- `renewOrCreateNotification` bumps `created_at` on unread duplicate rows (resurfaces in-app) and suppresses the email — `maybeSendAlert` only fires when `shouldEmail === true`.

*Shared helper* (`src/lib/ads/business/shouldSurfaceRecommendation.js`)
- Encodes entity identity in `notifications.type` as `recommend_<action>:<entity_type>:<entity_id>` so dedup works without a notifications-table migration.
- `buildNotificationType(actionType, entityType, entityId)` exported for direct checks.

*Replace simple scale rule* (`src/services/analysis/diagnosis/rules.js`)
- Deleted the old `scale_opportunity` rule (simple 1.5× ratio + composite healthy). Proactive scaling moved to the cron surface with the full `evaluateScaleReadiness()` gate. Diagnosis tests updated.

*Plan brief + scale/pause rules*
- `src/lib/ads/business/buildScalePauseRules.js` — adds `revert_rule` to the returned object when `scaling_rules` is non-empty. Shape: `{ id: "revert_watch", cpa_rise_threshold_pct: 15, monitor_hours: 48, source: "practitioner_consensus", sources_cited: ["Marpipe", "Admetrics"], cost_label }`. Absent for AWARENESS and `no_target_cpa`.
- `src/components/features/home/PlanBriefView/GamePlanSection.jsx` — new `RevertWatchLine` under scale/pause rules. Primary copy objective-aware (`cost per sale` / `cost per lead` / `cost per click`). Muted secondary line: *"Practitioner consensus (Marpipe, Admetrics). Not Meta-documented."*

*Tool registration*
- `src/lib/ai/tools/buildToolsForMode.js` — registers `pause_entity`, `resume_entity`, `scale_budget`, `duplicate_campaign`, `recommend_revert_scale` in `"analyze"` and `"execute"` modes, gated on `context.hasCampaignContext === true`.

*Migration* (user-applied via Supabase SQL Editor)
- `decision_log` extended with `action_type`, `entity_type`, `entity_id`, `action_id`, `params JSONB`, `result JSONB`, `error TEXT`, `executed_at TIMESTAMPTZ` + indexes `idx_dl_user_action`, `idx_dl_entity`. Side effect: fixes a pre-existing bug in `/api/lifecycle-actions` that was silently failing inserts against non-existent columns.

*Tests — 25 new (full suite 623/623 passing)*
- `scaleBudget.test.js` — 9 tests. Warnings surface for each guardrail condition (learning, +20% learning-reset, +50% cap, cooldown); baseline CPA computed from trailing 7d; card always surfaces regardless of warning count (no hard blocks).
- `shouldSurfaceRecommendation.test.js` — 12 tests. Snooze respects entity + action_type_all scopes, ignores expired, ignores mismatched. Unread-dedup returns existingNotificationId + shouldEmail:false. renewOrCreateNotification renews vs inserts correctly.
- `buildScalePauseRules.test.js` extensions — 4 tests. `revert_rule` present with correct thresholds when scaling_rules non-empty; absent for AWARENESS and missing target_cpa; objective-aware cost_label.
- `diagnosis.test.js` — 1 test updated to confirm `scale_opportunity` no longer fires.

**Supporting product feedback saved to memory:**
- `feedback_no_hard_blocks.md` — Blot never hard-rejects a user action. Every guardrail surfaces as a warning on the card; Approve stays live. Tool-level errors only for genuinely impossible actions (unauthorized, invalid inputs, Meta API rejection).
- `feedback_notification_dismissal_ux.md` — User picks snooze cadence (5 presets). Email dedup against unread in-app notifications. Renew `updated_at` on duplicates to resurface without re-emailing.

**Verification status:**
- `npm run build` clean. Both new API routes registered (`/api/campaign-actions/execute`, `/api/campaigns/[id]/history`).
- `npm run test` 623/623 passing.
- **Manual end-to-end pending.** Per the existing Meta-app-in-development-mode memory, creative creation is blocked. Pause/resume/scale on existing live entities should work. Duplicate via deep-copy will test how Meta handles the copy call on this app's permissions. Revert flow requires a scale to happen first, then either wait 24h+ or insert a fake `scaling_history` entry via Supabase SQL Editor to force the cron condition.

**Gotchas for future sessions:**
- **Dev server restart required** after `evaluateCheckpoints.js`, `buildScalePauseRules.js`, `shouldSurfaceRecommendation.js`, the new API routes, `buildToolsForMode.js`, or the new tool files. Next.js HMR does not pick up server-side lib/API route changes reliably. Fix: `rm -rf .next && npm run dev` + hard browser refresh.
- **Notifications dedup key** is stored as `type = recommend_<action>:<entity_type>:<entity_id>` to avoid a notifications-table migration. If a future phase wants to query by action type cleanly, consider adding `action_type` and `entity_id` columns.
- **ABO ad-set-level proactive scaling is deferred.** `evaluateProactiveScale` currently only fires for CBO campaigns (`budget_level === "campaign"`). ABO structures need the same logic applied per ad_set. The tool itself (`scale_budget`) already handles both — only the cron surface is CBO-only.
- **Duplicate deep-copy creatives:** Meta's sync `/copies` endpoint caps at 3 ads. Sources with more ads need regeneration in the new plan. The tool warns upfront; the new plan's creatives inherit from the source plan_data minus meta_adset_id / meta_campaign_id (cleared for safety so the duplicate doesn't try to point at the source's Meta entities).
- **`decision_log` pre-existing bug fixed as a side effect.** The migration you applied made `/api/lifecycle-actions/route.js:85-92` inserts land correctly. Those writes were previously failing silently because `action_type` and `action_id` columns didn't exist on `decision_log` before today.
- **The plan-edit audit RPC `jsonb_array_append`** may not exist in Supabase; `appendAuditEntry` has a read-modify-write fallback. If the fallback is always firing, consider creating the RPC.

**Product architecture notes (Q1–Q7 resolutions for future phase sessions):**
- **Q1 — scaling_history lives in `plan_data.scaling_history[]`** (top-level, single array per plan). Each entry: `{ scaled_at, entity_type, entity_id, baseline_cpa_cents, baseline_source, previous_budget_cents, new_budget_cents, reverted_at }`. Revert watcher + cooldown check scan this one array.
- **Q2 — revert trigger path is cron → notification + email → chat → `recommend_revert_scale` ApprovalCard** (with snooze selector). Email gated by unread dedup. Matches 1E notification safety rule.
- **Q3 — ownership authorization**: campaigns via `meta_campaign_id + user_id`; adset/ad via `campaign_metrics_daily.entity_id + user_id` → parent campaign; fallback for fresh adsets via `plan_data.campaigns[].ad_sets[].meta_adset_id` scan within user's plans.
- **Q4 — learning-phase handling**: warning on card (not block). `evaluateScaleReadiness` reasons surface as warnings via the tool. Proactive cron surface skips entity when any recent effective_status is LEARNING/LEARNING_LIMITED (meaningless signal).
- **Q5 — plan mirrors Meta live state**: scale/revert updates `plan_data.campaigns[].ad_sets[].budget_cents` (and legacy flat `plan_data.ad_sets[]`) in place. Launch intent preserved in `decision_log` history + `plan_audit` entries. History log UI renders the full trail.
- **Q7 — duplicate is deep-copy + new draft plan**. Meta `/copies` with `deepCopy: true`. New `campaigns` row `status='planning'`. New `campaign_plans` row `status='draft'` with cloned plan_data (scaling_history + audit_log + launch timestamps + meta IDs cleared). Second HITL approval required to flip PAUSED → ACTIVE on Meta.

**Post-ship follow-ups (Apr 19-20) — additional commits beyond the initial 4E PR:**

*Adaptive cooldown (Phase 4E.1):*
- `playbooks/scalingDecisionPlaybook.js` — new `computeAdaptiveCooldownHours({ dailyConversions, cpaVariancePct, increasePct, inLearning })`. Replaces the fixed 3-day cooldown with statistically-derived time-to-significance based on Cohen (1988) n ≈ 16/d² where d = revert_threshold/CV. Hard guardrails stay (24h floor, 168h ceiling). Overlays: +20% change +12h, +50% change +24h, in-learning ≥96h. Returns `{ hours, reason, inputs }` for audit + UI.
- `src/lib/ai/tools/scaleBudget.js` — computes CV from trailing-7d `campaign_metrics_daily` and passes into the adaptive function. Warning copy now explains the specific cooldown: *"Blot recommends a 2-day cooldown for this campaign (high daily volume, stable CPA). You last scaled 12h ago — ~36h remaining."* Source citation updated to adaptive_math with Cohen (1988) + Marpipe + Admetrics + Meta.
- 18 new vitest tests covering guardrails, volume/variance/change-size effects, learning override, insufficient-signal fallback, realistic campaign profiles.

*Multi-action approval card (Phase 4E.2):*
- `src/components/features/chat/MultiActionApprovalCard/` — NEW. Single card, row-per-action, per-row Approve/Deny toggle, one Submit button at the bottom. User can partially approve — deny one action, approve another, Submit runs only the approved rows.
- `src/lib/ai/chat/chat.js` — accumulates multiple `campaign_action` pending_actions across tool calls in a turn. When >1, wraps into a single `pending_action` with `action: "multi_action"` + `payload.actions[]`. ChatMessage routes multi_action to the new card.
- Warnings, reason text, and duplicate-completion CTAs ("Review new plan →" / "Open new campaign →") all render per row. Denied rows render struck-through in the done state.

*Deterministic multi-action enforcement (Phase 4E.3):*
- `src/app/api/chat/stream/route.js` — regex-scans the user message for action verbs + common synonyms ("stop"→"pause", "clone"→"duplicate", "bump"→"scale"). When 2+ distinct actions detected, injects a `[MULTI_ACTION_DETECTED: ...]` structured tag into the system prompt. Treats multi-action as a deterministic FACT the model must comply with, not a soft instruction.
- `src/lib/ai/chat/chat.js` — sets `providerOptions.anthropic.disable_parallel_tool_use: false` on every turn with tools. Removes the structural block against parallel tool calls.
- Principle: prompts describe intent; code constrains the model's choices. Structural signals belong in code.

*Bug fixes uncovered during manual E2E testing:*
- Stream handler silently dropped `pending_action` from campaign action tools (only propose_plan_edit was recognized). Added `CAMPAIGN_ACTION_TOOLS` set to `chat.js`.
- AI refused with *"I don't have the ability"* because tools were only registered in analyze/execute modes. Registered in converse + plan modes too (all gated on `hasCampaignContext`).
- `campaigns.status` didn't sync on pause/resume — the API route now updates local status after Meta confirms.
- Duplicate on imported campaigns (no Blot plan) orphaned the new campaign. Route now returns `plan_clone_note: "source_had_no_plan"` and the card surfaces an honest explanation.
- Duplicate deep-copy failed on dev-mode creatives (1885183) and on >3-ads sources (1885194). Route now catches both subcodes, retries with `deep_copy: false`, returns `deep_copy_fallback_reason` so the card explains what happened.
- Meta's budget-update API returns success but silently no-ops on Advantage+ campaigns. `updateCampaign` now does a verify-after-write (GET the campaign, compare applied value, throw on mismatch).
- Campaign panel + history log didn't auto-refresh after a mutation. `CampaignActionApprovalCard` calls SWR `mutate()` with a predicate matching campaign/health/history cache keys on success.
- Approval card buttons reappeared on page reload (local-state-only). Card now PATCHes `pending_action_status` to the message on approve/dismiss; renders terminal state on mount when metadata says applied/dismissed.
- Plan panel closed on page refresh and on "Review new plan" CTA click. The auto-close hook fired whenever `hasPlan=false` (transient during hydration + always for manually-opened plans from another conversation). Fixed to close only on actual conversation change, using a prev-conversation-id ref.
- Notification → chat greeting was a hardcoded text blob ending in *"What would you like to do?"* — not AI-generated, so my prompt directives had no effect. Conversation-creation route now pre-renders the ApprovalCard payload directly on the greeting's metadata for `recommend_revert:*` notifications.
- Revert watcher was dead code: `evaluateCheckpoints` was gated on `campaignIds.length > 0` in `processUser.js`, where campaignIds came from Meta's current-cycle delivery data. Paused campaigns returned nothing → gate blocked evaluator → watcher never ran. Dropped the gate (downstream functions self-gate). Also dropped the `.in("campaign_id", campaignIds)` filter inside `evaluateCheckpoints` for the same reason. Moved revert + proactive scale checks outside the `launch_date`-required gate that was also blocking them.
- `recommend_revert_scale` tool now auto-finds the scaling_history entry from entity_id when `scaling_history_index` isn't provided.
- Notification-opened chat stream now injects a tool directive (`ACTION REQUIRED: Call recommend_revert_scale IMMEDIATELY...`) parsed from the notification type.

*Dormancy fallback hardening for resume:*
- `resumeEntity.js` — three-layer detection: DB metrics first (fast), Meta lifetime insights fallback when DB is empty (accurate), generic advisory when both fail. Honest "if this has been paused 7+ days..." framing instead of silence.

#### 4I: Action UX Polish (planned)

Scope collected from testing Phase 4E end-to-end. These are follow-ups, not blockers. Worth a dedicated session.

1. **ApprovalCard UI redesign.** Current cards work functionally but aren't the most user-friendly. Items to revisit: row-level visual hierarchy, contrast + spacing on warnings block, confirm-button color for destructive actions, empty/loading/error states, mobile stacking. May involve a design pass via `/design-shotgun` for variants.

2. **Timed-pause tracking ("pause for 10 days").** When the user says *"pause this campaign for 10 days"* Blot needs to:
   - Record the intended resume date alongside the pause
   - Cron checks daily for entities at or past their intended resume date
   - Fires a notification: *"TOF - Automation Forms is ready to resume per your 10-day pause. Should we restart it?"* → clicking opens a chat with a pre-rendered resume ApprovalCard (same pattern as revert recommendations)
   - Implementation: add `resume_at TIMESTAMPTZ` + `resume_reason TEXT` columns to `campaigns` OR a new `scheduled_actions` table. Augment `pause_entity` tool to accept `resume_after_days` param. Wire into `evaluateCheckpoints` cron pass.

3. **Notification-opened chat layout.** Today the greeting message for notification-originated chats uses a hardcoded `**${title}**\n\n${body}` string that renders inconsistently with how Blot normally formats chat messages. Should use the same markdown rendering + typography as regular Blot responses — headings, bullet points where appropriate, sources cited in the house style. Rebuild the greeting as structured content that ChatMessage's `<ReactMarkdown>` renderer renders identically to AI-generated messages.

4. **Campaign selection when no panel is open.** Today, if the user says *"pause my campaign"* without a campaign panel open, the AI has no campaign context and either asks *"which campaign?"* in text or fails. Better UX: render a `CampaignSelectionChoice` card (pattern already exists in `src/components/features/chat/CampaignSelectionChoice/`) listing the user's active campaigns. On select, inject that campaign's context into the next turn's system prompt so subsequent action tools fire against it — without requiring the user to physically open the campaign panel. The `hasCampaignContext` flag becomes true for that message turn.

**Completed (2026-04-20):**

*ApprovalCard redesign (Phase 4I.1):*
- `src/components/features/chat/CampaignActionApprovalCard/CampaignActionApprovalCard.jsx` — full render rewrite. Data contract (`pending_action` payload, state machine, API calls, persistence) unchanged. New visual hierarchy: verb headline bold 13px on line 1 (`Increase daily budget`, `Pause this campaign`, etc.), entity name 11px slate/65 on line 2, one terse primary sentence (`$40/day → $80/day (+100%).`), warnings as plain-language headlines with apricot left-border accent (dropped the amber-on-amber fill), per-warning `Why?` disclosure for full text + sources, and a single `Why Blot suggests this` disclosure for the longer reason+baseline detail. Source labels shortened: `Meta docs`, `Consensus`, `Blot calc`, `Blot`. Snooze presets reworded to `Tomorrow / In 3 days / In a week / Never again for this campaign / Mute all of these for 48 hours`. Button row uses `flex-col-reverse sm:flex-row` with `w-full sm:w-auto` — stacks full-width on mobile, primary action always on top/right.
- `src/components/features/chat/MultiActionApprovalCard/MultiActionApprovalCard.jsx` — same visual language. Row list uses `divide-y divide-slate/10` instead of per-row borders (eliminated the nested-border look inside the card). Each row: verb + entity on line 1, terse summary on line 2, single `{n} warnings · Why?` disclosure to reveal warnings + detail. Approve/Deny replaced with Include/Skip `ToggleChip` at `min-h-[32px]` (up from ~20px — tappable). Submit button reads `Run {n} actions`. Success rows show a plum checkmark icon.
- `src/components/ui/Button/Button.jsx` — added `danger-solid` variant (`bg-apricot text-paper hover:bg-apricot/90`) for the destructive-confirm state (archive's second-click). Existing `danger` variant (outline) stays for primary destructive. Both feed the two-step archive confirm.
- **Bug fix surfaced during the redesign:** the previous `CampaignActionApprovalCard.ActionSummary` had no `archive` case, so archive cards rendered *"Resume the campaign on Meta."* (fell through to the pause/resume default). Fixed by routing archive through the new `buildTersePrimary` + `VERB_COPY` tables, which cover all six action types.

*Design decisions:*
- **Detail behind disclosures by default.** User feedback was explicit: *"the description and context is too much. User just wants to know what I should do."* Primary copy is one terse line per card; everything else (reason, baseline math, full warning text, sources) is gated behind `Why?` or `Why Blot suggests this`. Later phases adding new warning types should follow the same pattern: a short plain-English headline up top, deeper explanation in the disclosure.
- **Plain language over mechanical phrasing.** "Pre-scale CPA baseline: $24.50 (current runs +18%)" is now "CPA before the last scale was $24.50; it's now up 18%." Applies to all new primary/detail copy.
- **Warnings get accent color, not fill.** Apricot-on-apricot read as apologetic. A 2px apricot left-border + neutral body is louder visually and more scannable.
- **Mobile-first button row.** `flex-col-reverse sm:flex-row` + `w-full sm:w-auto` is the pattern. Future approval surfaces should use it.

*Gotchas / follow-ups:*
- `WarningChip` appears in both `CampaignActionApprovalCard` and `MultiActionApprovalCard` (duplicated, ~40 lines each). If a third approval card needs it, extract to `src/components/features/chat/_shared/WarningChip.jsx`.
- `buildTersePrimary` + `buildDetail` + `sourceLabel` are also duplicated. Same extraction call when there's a third consumer.
- `VERB_COPY` lives in both card files. Adding a new action type in later phases (e.g., `edit_product_field` in 4I.4) requires updating both. If 4I.4 adds product actions, extract `VERB_COPY` to a shared module at that point.
- 4I.2 (timed-pause tracking) will need to add a `resume_reminder` variant to the verb copy or extend the `resume` verb with a "per your 10-day pause" context line. Flag for 4I.2.

*Warning + reasoning quality pass (follow-up, same day):*
- Shipped after dogfooding surfaced two rules: (1) if the user is asking for the action, just take it — don't also justify it back at them. (2) Only surface warnings that are user-specific AND research-backed; don't restate what the verb already says.
- `src/lib/ai/tools/pauseEntity.js` — added a learning-phase warning. When the entity is currently in Meta's learning phase (checks `campaign_metrics_daily.effective_status` over the trailing 5 days for LEARNING / LEARNING_LIMITED), warns: *"This campaign is still in Meta's learning phase"* + detail explaining that pausing + resuming resets learning. Meta-documented. User-specific. Warning only fires when the data actually shows learning; missing data = silence.
- `src/lib/ai/tools/resumeEntity.js` — dropped the fallback advisory that fired when neither DB nor Meta delivered dormancy data. Previously hedged *"if this has been paused more than 7 days..."*. Now: warn only when we have a real `daysDormant` measurement; otherwise silent.
- `src/lib/ai/tools/duplicateCampaign.js` — dropped the always-on *"copy lands on Meta as PAUSED..."* info block. Redundant with the terse primary copy on the card (*"New plan: 'X'. Launches paused so you can review."*). Kept the >3-ads Meta API limit warning (user-specific + actionable with a specific remainder count).
- `src/lib/ai/tools/archiveEntity.js` — dropped both warnings (*"Archive is permanent"* + *"Historical data stays queryable"*). Permanence is already communicated by the verb (*"Archive permanently"*), the terse primary (*"Blot will stop managing it. Data stays in Meta."*), and the two-step `danger-solid` confirm.
- `src/components/features/chat/CampaignActionApprovalCard/CampaignActionApprovalCard.jsx` — Reasoning disclosure now gated on `is_proactive === true`. Reactive cards hide it entirely. The `reason` field still persists in the payload + database (for audit log, history view) — it just doesn't render on reactive cards.
- `src/components/features/chat/MultiActionApprovalCard/MultiActionApprovalCard.jsx` — same gate on each row's disclosure. Only warnings drive the row disclosure for reactive rows; reasoning only joins the disclosure when the row itself is proactive.

*Design decisions captured (durable, will outlast this phase):*
- **"Just take the action" principle.** If the user asked for it, Blot executes with minimal ceremony. Reasoning belongs on proactive recommendations only — when Blot initiated the suggestion and owes the user a justification.
- **Warning quality bar.** Every warning must be (a) user-specific — tied to the user's actual data or stated input — and (b) research-backed with citeable sources. Generic restatements of what the verb already says don't belong. When in doubt about data availability, prefer silence to hedging.
- **Reasoning label: "Reasoning" (not "Why Blot suggests this").** Neutral in both reactive and proactive contexts. Works even when Blot is surfacing a recommendation that it also warns about (e.g. revert recommendations cite a non-Meta-documented threshold and are upfront about it).

*Notification-chat greeting format (Phase 4I.3):*
- `src/app/api/conversations/route.js` — dropped the hardcoded `**${notificationTitle}**\n\n${notificationBody}` template + generic "I can help you with this. What would you like to do?" filler. New `buildNotificationGreeting({ title, body })` helper uses `notificationBody` directly (trimmed), stripping a common "Blot recommends this based on your campaign data." boilerplate prefix from the notification generator. Falls back to title if body is empty (safety net — notifications should always have a body).
- Why it matters: the notification title is already shown as the conversation's sidebar title, so repeating it as a bold banner on line 1 read as system chrome, not an AI message. Removing it + the generic CTA filler lets the greeting render through ChatMessage's ReactMarkdown pipeline the same way any normal assistant message does. Pre-rendered ApprovalCards (from `tryBuildProactivePendingAction`) sit below the greeting and serve as their own CTA — no filler needed.
- Scope: this is a greeting-render change, not a notification-generation change. If a notification body is poorly written, that's a fix for the notification generator (e.g. `createNotifications.js`, `evaluateCheckpoints.js`), not for the greeting builder.

*Timed-pause tracking (Phase 4I.2):*
- `supabase/migrations/20260420_phase4i2_timed_pause.sql` — additive columns on `campaigns`: `resume_at TIMESTAMPTZ`, `resume_reason TEXT`. Partial index `idx_campaigns_resume_at WHERE resume_at IS NOT NULL` keeps the cron query cheap (indexing only rows that actually use the feature). Nullable + no backfill needed.
- `src/lib/ai/tools/pauseEntity.js` — new optional `resume_after_days` input (integer 1–365). When set AND entity_type is `campaign`, the payload carries `resume_at` (ISO timestamp), `resume_after_days`, and `resume_reason`. Only supported at campaign level — ad-set / ad timed pauses aren't wired into the execute or cron path.
- `src/app/api/campaign-actions/execute/route.js` — `executeStatusChange` now accepts `resumeSchedule` + `clearResumeSchedule` params. On timed pause: writes `resume_at` + `resume_reason` into the campaigns row. On untimed pause: clears any previous schedule (user is overriding a prior timed pause with indefinite). On resume: clears the schedule so stale entries never fire. Changes are campaign-scoped — ad-set and ad pauses ignore the feature.
- `src/services/analysis/evaluateCheckpoints.js` — new `evaluateScheduledResumes(adminClient, userId)` exported function. Queries `campaigns WHERE status='paused' AND resume_at IS NOT NULL AND resume_at <= now()`. For each hit, fires a `recommend_resume:campaign:<meta_campaign_id>` notification via `renewOrCreateNotification`. Called at the top of `evaluateCheckpoints` so it runs on every cron pass, independent of plans.
- `src/app/api/conversations/route.js` — `tryBuildProactivePendingAction` regex extended to `(revert|resume)`. Resume branch loads the campaign row, pulls `resume_reason` + name, queries `campaign_metrics_daily` for the last non-zero spend date to compute real `daysDormant`. If dormant 7+ days, surfaces a learning-reset warning with plain-English headline + sources. If dormancy can't be computed, stays silent (per the 4I.1 warning-quality principles). Pre-rendered `recommend_resume` ApprovalCard has `is_proactive: true` so the redesigned card shows the Reasoning disclosure.
- Flow: user says "pause this for 10 days" → AI calls `pause_entity` with `resume_after_days: 10` → user approves → execute route writes `resume_at = now + 10d` to campaigns → cron watches daily → 10 days later, `evaluateScheduledResumes` fires a notification → user taps notification → conversations route pre-renders a resume ApprovalCard with the original reason + real-dormancy warning → user approves → resume executes → `clearResumeSchedule` nulls out the columns so the same campaign doesn't re-surface.
- Gotchas:
  - Only campaign-level pauses are timed. If the user says "pause this ad set for 10 days," `resume_after_days` is dropped at the tool level. Extend later if needed — would require per-entity-type `scheduled_resumes` storage.
  - Notification emails: gated by the existing `shouldSurfaceRecommendation` unread-dedup + snooze rules. A timed resume that re-fires daily will renew the in-app row but won't spam email.
  - `resume_at` is not shown in the UI beyond the resume-card context. If the user wants to see "Paused until 2026-04-30" on a campaign card in `CampaignsPanel`, that's a follow-up (trivial once the column is populated).

*Inline campaign selector for action (Phase 4I.4):*
- `src/lib/ai/tools/askCampaignForAction.js` — NEW tool. Accepts `intent` ("pause" | "resume" | "scale" | "duplicate" | "archive") + optional `question`. Queries `campaigns` table for rows with `status IN ('live', 'paused')` AND a non-null `meta_campaign_id` (ones the user can actually act on via Meta API). Returns `{ prompt_for_choice: "campaign_selection", campaigns, display_text, intent }`. Mutually exclusive with the campaign action tools — registered only when `hasCampaignContext === false`.
- `src/lib/ai/tools/buildToolsForMode.js` — added new `campaignPickerTool` bundle (registered when NOT hasCampaignContext) across `plan`, `analyze` (no-context branch), and `converse` modes. When a campaign is in context, action tools are registered instead (no change).
- `src/lib/ai/chat/chat.js` — extended the existing `list_campaigns` / `consult_campaign_summary` branch in the prompt_for_choice dispatcher to also handle `ask_campaign_for_action`, threading the `intent` field onto the message metadata so the picker knows it's an action-selection card, not a review card.
- `src/components/features/chat/ChatMessage/ChatMessage.jsx` — on `CampaignSelectionChoice.onSelect`, reads `message.metadata.prompt_for_choice.intent`. If set, sends a natural-language user message (e.g. "Pause {name}") + attaches `selectedCampaignId` + `selectedIntent` to `extraMetadata`. If not set (legacy analyze flow), falls back to the existing "Review campaign {name}" message.
- `src/app/api/chat/stream/route.js` — two additions. First, when `selectedCampaignId` + `selectedIntent` are both set, injects a `[ACTION HANDOFF]` system-prompt block naming the exact action tool to call (pause_entity, scale_budget, etc.). Second, after the pageContext panel block, if the user came in via the picker (selectedCampaignId set but no campaign panel open), calls `assembleCampaignContext` with the picked campaign and sets `hasCampaignContext = true` for the turn — so the real action tools are in scope when `buildToolsForMode` runs inside the stream handler.
- Flow: user on home, no panel open → "pause my campaign" → AI calls `ask_campaign_for_action({ intent: "pause" })` → `CampaignSelectionChoice` renders → user taps campaign → client sends "Pause TOF" + `selectedCampaignId` + `selectedIntent: "pause"` → stream route assembles campaign context + flags hasCampaignContext + adds [ACTION HANDOFF] hint → AI calls `pause_entity` → `CampaignActionApprovalCard` surfaces.
- Reuses `CampaignSelectionChoice` component as-is per the phase prompt. No visual changes to the picker.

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

#### 4H: Chat Context Awareness & Panel Chat

**Problem:** When a user opens a campaign panel, the chat silently gets campaign context — but the user doesn't know. They can open a campaign, switch to products, come back to chat, and have no idea what the AI is currently "seeing." This also means the chat can talk to different campaigns just by opening/closing panels, with no visual indication.

**Context indicator (TopBar):**
- When chat has context of a specific panel, show a chip in the platform TopBar: "Chatting with Campaign: Summer Sale" or "Chatting with Products"
- Reflects the CURRENT panel context, not sticky — changes when user switches panels
- Click the chip → opens that panel (quick-switch back)
- Click X on the chip → clears context, returns to general chat
- Implementation: TopBar reads `activePanel` + `panelData` from `WorkspaceContext`. Renders a small context chip. No new state management needed.

**Product chat:**
- When products panel is open, inject product context into chat (same pattern as campaign context)
- User can say "change the price to $49" or "update margin to 35%" — Blot executes with HITL approval
- Needs: `assembleProductContext()` function, product-specific tools (`edit_product_field`), chat stream route checking for product panel context

**Chat context history:**
- When user switches panels during a conversation, the AI should know: "User was just looking at Campaign X, now looking at Product Y"
- Don't lose previous context entirely — note the switch so the AI can reference both if relevant

**Completed (2026-04-20):**

*Context indicator chip (Phase 4H.1):*
- `src/app/(platform)/ChatContextChip.jsx` — NEW. Reads `chatScope` from `useWorkspace()` and `useCampaigns()` for name resolution. Renders a glass-frosted pill (matching the AppSidebar recipe: `bg-paper/70 backdrop-blur-md border border-slate/20 shadow-sm`) in the TopBar center slot: "Chatting with: [campaign name]" when chat scope is a campaign, or "Chatting with: Products" when scope is the product catalog. Hidden for plan/assets/brandkit/settings/no-scope. Click body → `openPanel(scope.panel, scope.data)` to re-open the panel if dismissed. Click X → `clearChatScope()` to fully release chat context. Truncates names at 22 chars.
- `src/app/(platform)/TopBar.jsx` — restructured from 2-column to 3-column flex layout (logo-left / chip-center / controls-right). Each third uses `flex-1` so the chip stays centered without shifting the logo or NotificationBell when it appears/disappears.

*Product chat catalog context (Phase 4H.2):*
- `src/services/analysis/assembleProductContext.js` — NEW. Catalog-level (no `productId` param by design — scope locked with user). Fetches all user products (cap 30, ordered by `created_at desc`), per-product campaign history + latest campaign from `campaigns` table, and `product_learnings` (winning/losing angles + actual-vs-projected CPA/ROAS variance). Returns a `[PAGE CONTEXT — PRODUCTS PANEL OPEN]` block with catalog rows, learning rows, and 5 rules: match by title, ask if ambiguous, don't call data-read tools, never invent attributes. Sanitizes user-controlled fields (product titles, angle strings) with the same regex pattern as `buildPlanContextBlock`. Returns `""` on any failure — never throws. Zero products → friendly empty-state block.
- `src/app/api/chat/stream/route.js` — added `"products"` to `VALID_PANELS` (was missing — products branch would have been a no-op without it). New products branch in the panel-context switch between `campaigns` and the fallback `else`. Intentionally does NOT set `hasCampaignContext` — products panel has no scale/pause/resume/duplicate actions gated on it.

*Panel-switch context history (Phase 4H.3):*
- `src/app/api/chat/stream/route.js` — builds a compact `pageContextSnapshot = { panel, campaignId?, label }` when the current turn has a campaigns or products chat scope. For campaigns, resolves a human-readable campaign name via a single `SELECT name` (handles both UUID and Meta-id inputs). Looks up the last assistant message's `metadata.page_context` via a single SELECT on `chat_messages`. When prev exists AND differs (different panel OR different `campaignId`), appends a `[PAGE CONTEXT SWITCH]` note to `finalSystemPrompt` with `Previously: <prev.label>` / `Now: <current.label>` so the AI can cross-reference prior and current context ("is this product compatible with that campaign's budget?").
- `src/app/api/chat/stream/streamHandler.js` — accepts `pageContextSnapshot` param. Added `...(pageContextSnapshot && { page_context: pageContextSnapshot })` to `messageMetadata` so the snapshot persists on the assistant message row. No schema change — reuses existing `chat_messages.metadata` JSONB column, mirroring the `pending_action` pattern.
- Scope matches the chip: campaigns + products only. Plan-panel context uses `buildPlanContextBlock` and is independent of panel switch detection (plan context fires whenever the conversation has an active plan, regardless of panel).

*Sticky chat scope (Phase 4H.4 polish):*
- `src/contexts/WorkspaceContext.jsx` — new `chatScope` state, decoupled from `activePanel`. Shape: `{ panel: "campaigns", campaignId } | { panel: "products" } | null`. `openPanel` syncs `chatScope` only for context-bearing panels (campaigns with cid, products). `closePanel` no longer clears scope — the chip and chat context survive the user dismissing the panel. New `clearChatScope()` action: clears scope AND closes the panel if it matches. Opening non-context panels (brandkit/assets/settings) leaves scope alone — the account-manager mental model: opening a different file doesn't make them forget your campaign.
- `src/components/features/platform/PersistentChatPanel/useChatOrchestration.js` — `pageContext` sent to the server now prefers `chatScope` over `activePanel`. Fallback to physical panel state for non-context panels (brandkit/assets) as a passing hint.
- URL sync: scope is NOT persisted to URL in this phase. On reload, if the user had a scope but no panel open, the scope is lost. Acceptable trade-off for now — can be added later if user behavior demands it.
- Reason this shipped as polish: the original 4H spec described sticky behavior (prompt line 1400: "Close the campaign panel → chip stays"), but the first implementation bound chip 1:1 to panel state. Caught during manual testing; sticky-scope corrected the deviation.

*Design decisions (captured here since they're durable and affect later phases):*
- **Product context is catalog-level, not per-product.** No new UI gesture on ProductRow. Blot loads the whole catalog and infers product focus from the user's mention by name. When ambiguous, the AI is instructed to ask. Rationale: simplifies UX, avoids adding a "select a product" affordance that conflicts with the existing name-click rename. Phase 4I.4 (product-specific actions like `edit_product_field`) can layer on top without re-architecting.
- **Chat scope is sticky, decoupled from panel state.** Chip + chat context persist across panel dismissals. Only cleared when the user explicitly clicks the chip X or scope is replaced by opening a different context panel. Matches the account-manager model.
- **No schema change.** Panel-switch memory reuses `chat_messages.metadata` JSONB.
- **Chip hidden for plan panel.** Plan panel already has a clear visual frame (the plan thumbnail + pushed state in chat). Adding a chip on top would be redundant.

*Gotchas / follow-ups:*
- `VALID_PANELS` lives in two places: `src/contexts/WorkspaceContext.jsx:8` (already had "products") and `src/app/api/chat/stream/route.js:724` (was missing — fixed in 4H.2). Anyone adding a new panel in the future must update both.
- `hasCampaignContext` only gates campaign action tools (scale/pause/resume/duplicate). Products panel MUST keep this false — future product-action tools should be gated on a separate `hasProductContext` flag if/when built in 4I.4.
- Sticky scope means the chat stream may fetch campaign context across conversation boundaries if the user started a new conversation without clearing scope. Intentional — chat scope is a workspace-level setting, not per-conversation. Revisit if user behavior differs from expectations.
- Campaign name lookup adds one small `SELECT name` per turn when scope = campaigns. Negligible cost. Could be optimized later by having `assembleCampaignContext` return both block and name in a tuple, but not worth the API churn today.
- URL sync for `chatScope` is deferred. If a user's reload expectation demands it, add `scope=...&scope_cid=...` to the URL sync path in `WorkspaceContext.syncUrl`.

#### 4G: Retargeting Funnel Automation
**Needs discussion before building.** Agencies build full-funnel structures, not just one campaign.

What to build:
- TOF (cold/prospecting) → MOF (engaged/website visitors) → BOF (cart abandoners/past purchasers) funnel structure
- Automated budget split recommendations: 70% TOF / 20% MOF / 10% BOF as default, adjusted by data
- Funnel-aware creative strategy: TOF = broad awareness angles, MOF = social proof/education, BOF = urgency/offers
- Escalation rules: when TOF fills the MOF audience enough, Blot recommends launching MOF campaign
- Funnel health monitoring: if MOF CPA is higher than TOF, something is wrong (audience mismatch or creative fatigue)
- Requires Phase 4F audience building for custom audience creation

**Pickup from 4C (audience learning consumption):**
- Phase 4C populates `product_learnings.audience_insights` (winning vs losing audience types per past campaign) and adds basic prioritization in `buildAudienceConfig`. That's the seed.
- Here: extend to full-funnel logic. Read `audience_insights` across multiple past campaigns to detect patterns ("lookalike-1%-from-purchasers wins consistently"), trigger funnel escalation (TOF saturated → launch MOF), and auto-adjust the 70/20/10 split based on per-stage actual CPA.

---

### Phase 5: Intake Redesign

#### 5A: Single-Page Intake Form
- Redesign IntakeQuestionBlock: all fields visible at once (not step-by-step wizard)
- Pre-fill from Shopify (product, price, margin, URL) and business_profiles
- Product picker: dropdown (few products) or searchable list (6+). "Blot suggests" top 2-3 if 6+ products.
- **Budget step redesign:** Flip from "what do you want to spend?" to "here's what Blot recommends and why."
  - Blot computes recommended total from product economics (learning cost + optimization + scale runway)
  - Hero: "Recommended budget: $1,200" with one-line context
  - Expandable phase breakdown: Learning ($350, ~7d) → Optimize ($400, ~14d) → Scale (if profitable)
  - Kill-switch guarantee: "If not working by day 3, Blot kills it early. You won't spend the full amount on something failing."
  - "Adjust" link opens slider pre-set to recommended amount. Below-recommendation triggers adaptive strategy (step down event → slower learning → honest warning). See Phase 4 "Budget intelligence strategy" for full logic.
  - Budget type (daily vs lifetime) is Blot's recommendation, not a user dropdown
- Customer list + additional notes as collapsible sections
- Single "Generate Campaign Plan" submit button
- **Facebook Page selection (deferred from 2B):** Add Page picker to Meta integration flow (ConnectMetaStep + IntegrationsSection). Fetch promote_pages, auto-select if one page, show picker if multiple. Store page_id + page_name in user_integrations.metadata. pushPlanToMeta reads stored page_id instead of live fetchPageId() API call.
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

**Pickup from 4C (multi-angle generalization):**
- Phase 4C stores `plan_data.suggested_angle` (singular) + `suggested_angle_rationale`. Generalize to `suggested_angles[]` (array) when multi-angle batches land here.
- `pickAngle` becomes `pickAngles` returning a ranked list. Winners-from-learnings stay top-ranked; "ONE new test angle" gets injected as the second slot when 2+ completed learnings exist.
- `generated_ads.angle` already supports arbitrary angle IDs — no schema change needed.
- `writeProductLearnings` will start producing meaningful within-campaign winner/loser angle splits (today they're degenerate because all ads in a campaign share one angle).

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
- **Winner graduation (ABO → CBO):** For multi-campaign plans (ABO_TEST + CBO_SCALE), automatically detect when a creative in the ABO test campaign meets graduation criteria (`getWinnerGraduationCriteria`: p<0.05, 15%+ outperformance, 500+ impressions, 5+ days). Surface recommendation card: "Creative X is outperforming by 23%. Move it to the scaling campaign?" On approval, duplicate winning ad into CBO campaign ad sets, pause loser in ABO test. Log to decision_log.
- **Cross-campaign frequency monitoring:** For multi-campaign plans, monitor combined frequency across both campaigns for overlapping audiences. Alert when combined frequency >3.0 (cold) or >5.0 (warm). Surface recommendation: "People are seeing your ads X times across both campaigns. Consider pausing the lower-performing campaign or refreshing creatives."

#### 7D: Plan as Living Document

**Part A — Pre-push content audit (rework what PlanBriefView shows today):**

The current PlanBriefView was built in an earlier redesign (VerdictHero → StrategySection → CampaignStructureSection → GamePlanSection → CreativeCapacityCard → ShowTheMath → AdvancedDetails). Before bolting on live-mode, audit what's actually earning its place. Jobs/Rams bar: every section, every sentence, every label must justify itself.

- Read every section component in `src/components/features/home/PlanBriefView/`: `VerdictHero`, `StrategySection`, `CampaignStructureSection`, `GamePlanSection`, `CreativeCapacityCard`, `ShowTheMath`, `AdvancedDetails`, `BudgetEditModal`, `PlanFooter`
- For each section, decide: **keep as-is / tighten / merge / cut**. Write the reasoning in the commit
- Specifically scrutinize:
  - **Agency prose.** Any paragraph that reads like a deck — cut or replace with the actual number + one-line context
  - **Duplicate information.** VerdictHero predictions + ShowTheMath math + StrategySection reasoning often restate the same thing
  - **Unexplained metrics.** Every dollar/percentage needs plain-language context (per existing plain-language feedback memory)
  - **Structural vs optional sections.** `CampaignStructureSection` only renders when `pd.campaigns` exists — verify that branch is still meaningful with Phase 4B multi-campaign data
  - **AdvancedDetails.** What's inside, when does it matter to the user, should it stay collapsed by default
- Cutting is the default. When in doubt, remove.
- Do NOT change the data contract (`plan_data` shape) — this is a content + hierarchy pass, not a schema change

**Part B — Live-mode transition (post-push):**

Once a plan is pushed to Meta and the campaign is live, PlanBriefView transforms from "here's what we're going to do" to "here's how it's going."

- State-driven render: `plan.status === "pushed"` (or corresponding `campaigns.status === "live"`) triggers live mode
- Projection sections flip to actuals-vs-projections: each predicted metric renders alongside the actual measured value with a trend indicator (above/at/below projection)
- CPA/ROAS trend display with target overlay — line chart or sparkline with the projected target as a horizontal line, actual values over time
- "Blot Activity" timeline: chronological `audit_log` entries with icons (pause, scale, duplicate, archive, creative swap) and plain-language descriptions of what Blot did and why
- Pre-launch sections that no longer apply (e.g. "here's the game plan timeline" when the campaign is already mid-flight) collapse into a "Plan as launched" reference block
- Decide: does ShowTheMath stay identical (original projections) or update to show actuals-vs-projected deltas?
- Decide: does StrategySection stay (original reasoning) or evolve (reasoning + what changed)?

Part A + Part B ship together so the component gets one clean pass instead of two overlapping rewrites. Slip Part B to a follow-up session only if Part A alone consumes the session budget.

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
- **Pickup from 4C:** wire `platform_benchmarks` into the same Bayesian blend as `expected_cpa_cents`. Per-user history dominates; cross-user prior fills the gap when user has <2 completed campaigns. Cross-user data is the moat agencies cannot copy — gated to post-launch when real campaign volume exists.

#### 9B: LTV Modeling
- Optional user input: repeat_purchase_pct, customer_ltv_cents on products table
- Show both first-purchase and LTV-adjusted verdicts in plan brief
- Auto-compute from Shopify order history when 90+ days available
- **Pickup from 4C:** add lead-quality feedback for service-business `OUTCOME_LEADS` campaigns. Today `product_learnings` stores `cpa_cents` (really CPL for leads) but no close-rate or LTV signal — meaning historical "winning" leads campaigns might be producing junk leads. New schema fields: `lead_close_rate_pct`, `lead_ltv_cents`. Sources: CRM integration when available, user self-report at wrap_up checkpoint when not.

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
