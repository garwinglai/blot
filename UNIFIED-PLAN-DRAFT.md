# Blot Unified Plan — Research & Findings

> **Date:** 2026-04-13
> **Status:** Draft findings — awaiting discussion before finalizing unified plan
> **Goal:** Consolidate 14 fragmented plans into one source of truth

---

## 1. Plan Fragmentation (The Problem)

14 plan documents exist across memory files and the repo root. Many overlap, some are completed, some are dead.

| Plan | Status | Notes |
|------|--------|-------|
| `STRATEGY-PIPELINE-OVERHAUL.md` | Completed (all 7 phases) | -- |
| `PHASE-PROMPTS.md` | Completed (session prompts) | Overlaps with above |
| `project_strategy_phase_build.md` | Completed (phases 0-6 record) | Historical record |
| `project_strategy_pipeline_overhaul_v2.md` | Completed | Superseded by overhaul |
| `plan.md` (root) | **Partially built** (phases 1-3 partial, 4-8 not started) | Core remaining work |
| `project_full_agency_plan.md` | Approved, **not started** | Master product vision |
| `project_budget_pacing_overhaul.md` | **Planned** | Overlaps with strategy build |
| `project_budget_step_redesign.md` | **Superseded** by pacing overhaul | Dead |
| `project_post_test_review.md` | **Planned** | Subset of plan.md phase 5 |
| `project_plan_brief_redesign.md` | **Planned** | UI work |
| `project_plan_living_document.md` | **Planned** | Subset of plan.md |
| `project_creative_review_flow.md` | **Planned** | Creative pipeline |
| `project_unified_agent_refactor.md` | Completed | Historical |
| `project_dfy_model.md` | Context only | Business model reference |

**Bottom line:** 5 plans are done (historical records), 1 is dead, 2 are context-only, and **6 have unfinished work that overlaps significantly**.

---

## 2. What's Actually Built (Strong Foundation)

The codebase is more mature than the plan fragmentation suggests.

### Complete and Production-Ready

- **AI chat pipeline** — Multi-model fallback (Claude Sonnet 4, GPT-5.2, Gemini). Streaming with tools. Mode classification (plan/analyze/converse). 22 tools.
- **Campaign strategy engine** — Budget math, profitability checks, learning phase viability, tier-based ad set allocation (cold/lookalike/retargeting). Deterministic structure generation.
- **28 research-backed playbooks** — Budget, creative, strategy, benchmarks, testing methodology, seasonality. All cite sources (Meta Help Center, Jon Loomer, Demand Curve, Ogilvy, Hormozi).
- **Full Meta Marketing API** — All CRUD for campaigns, ad sets, ads. Insights with breakdowns (age, gender, placement, device, geo). Custom audiences (website, customer list, lookalike). Pixel validation.
- **Campaign plan lifecycle** — draft -> approved -> images_pending -> ready -> pushed. Pre-launch checks (pixel validation, budget minimums). Audit trail.
- **Daily cron pipeline** — Fetch metrics -> score (6 signals) -> diagnose (10 rules) -> lifecycle actions -> checkpoint evaluation -> product learnings -> notifications. Runs at 6am UTC.
- **Health scoring** — 6 signals: break_even, benchmark, trajectory, funnel, segment, creative. Composite: healthy/watch/warning/critical.
- **Diagnosis engine** — 10 rules: learning_hold, statistically_dead, landing_page_problem, creative_fatigue, audience_saturation, budget_exhaustion, low_quality_ranking, high_frequency, conversion_drop, spend_anomaly.
- **Lifecycle actions** — kill_ad, kill_adset, promote_winner, scale_budget, reduce_budget, refresh_creative, test_new_angle. Approval gates. Pre/post metrics in decision_log.
- **Phase transitions** — learning -> optimizing -> scaling -> paused. Triggered by weekly conversion thresholds and Meta delivery status.
- **Product learnings** — Per-product campaign insights (winning/losing angles, actual vs projected variance, CPA/ROAS changes). Triggered at checkpoints.
- **Platform benchmarks** — Anonymized cross-user aggregation (monthly). Groups by industry, business_type, AOV bracket, budget bracket. Requires 5+ campaigns per bucket for privacy.
- **Checkpoint system** — Scheduled (day 1, 7, 14, 21) + daily contingency checks. Projected vs actual comparison. Assessment: on_track, watch, underperforming, outperforming.
- **Brand kit analysis** — Firecrawl scraping, AI-powered business type detection, color/logo/visual profile extraction, photography style classification.
- **Creative rendering pipeline** — Puppeteer templates + Fal.ai background removal + quality gates (contrast, readability). Variation matrix (hooks x images x CTAs x aspect ratios).
- **Notification system** — Bell UI, polling every 60s, deduplication, diagnosis + action types.
- **Database** — 41 tables with RLS, schema ready for multi-platform (ad_platform columns on 6 tables).
- **Onboarding** — Shopify OAuth, Meta OAuth, business details, platform detection.
- **Billing** — Stripe checkout, subscription management, token usage tracking, webhooks.

### Completed in Phase 1 (Apr 15, 2026)

- **Phase 1A: campaigns table migration** — `campaigns` table (id, user_id, name, status, source, meta_campaign_id, product_id, timestamps). RLS policies. `campaign_entity_id` FK on `campaign_plans`. Data migration backfill. `creative_experiments.draft_id` already fixed by prior migration.
- **Phase 1B: plan-campaign sync wiring** — `proposePlanDocument` creates campaigns row on plan creation. Plan PATCH/approve/push routes sync campaigns.status. New `GET /api/campaigns` endpoint (DB-backed, joined with health scores). Daily cron imports unrecognized Meta campaigns as `source: 'imported'`.
- **Phase 1C: sidebar restructure** — Sidebar now: Campaigns, Products, Assets, BrandKit. Canvas removed from sidebar (component kept for creative review). Products promoted from Assets sub-tab to own panel. Settings removed from sidebar (still valid panel for programmatic opens). PlanThumbnail removed from ChatInput. All `openPanel("assets", { tab: "products" })` calls updated to `openPanel("products")`.

### In Progress / Partial

- Creative generation works but limited creative diversity (template-constrained)
- Execute mode removed (was autonomous, deliberately disabled for rebuild with full strategy pipeline)
- Intake flow works but bulk intake still being refined
- Visual ad rendering (text creatives done, visual rendering via Fal finishing up)

---

## 3. The Gaps (Built vs What Blot Needs to Be)

### Gap 1: The "Always-On Operator" Doesn't Exist Yet

**Current state:** Daily cron at 6am UTC. One check per day. Notifications are pointers.

**What's needed:** Blot as a 24/7 operator means:
- More frequent monitoring (at minimum every 4-6 hours for active campaigns in learning phase)
- Escalation tiers: some issues need immediate surfacing (budget pacing way off, campaign rejected by Meta, sudden spend spike), others can wait for daily digest
- Proactive chat messages: Blot should initiate conversations when something needs attention, not just set a notification bell badge
- The user should be able to ask "what's happening with my campaigns right now?" and get a live answer, not 6am-stale data

### Gap 2: Creative Generation Is the Weakest Link

**Current state:** Puppeteer template rendering with quality gates. Decent for text overlays on product images. Fal.ai for background removal.

**What's needed for 80%+ quality:**
- **Product image variations:** Take a product photo and generate scene variations (on a table, in a lifestyle setting, with props). Fal.ai Flux models or similar can do this.
- **No-image generation:** Generate brand-consistent static ad images from scratch. Quality control is the challenge.
- **Text generation ON images:** Notoriously hard for AI image generators. The current approach (Puppeteer template with programmatic text overlay) is actually the RIGHT approach. Don't rely on AI to render text.
- **Creative variety:** The system generates variations from a matrix (hooks x images x CTAs), but visual layouts are template-constrained. Need more template diversity.
- **The hybrid approach is correct:** AI generates/edits the image, deterministic system places text/CTA/logo. Don't try to have AI do everything.

### Gap 3: Strategy-to-Execution Continuity

**Current state:** Blot creates a plan, user approves, creatives generated, plan pushes to Meta. But the connection between strategy reasoning and ongoing operation could be tighter.

**What's needed:**
- After push, the plan becomes a "living document" tracking actual vs projected
- When Blot recommends scaling/pausing, reasoning should reference back to original strategy
- Budget rebalancing across campaigns (not just within one campaign)
- The chat should explain every decision Blot made or recommended
- Both "new campaign" and "existing campaign" flows should converge into the same monitoring loop

### Gap 4: No Landing Page Intelligence

**Current state:** Firecrawl scrapes for brand kit during onboarding. No ongoing landing page analysis.

**What's needed:**
- Analyze landing pages before campaign launch (load speed, mobile experience, CTA clarity, trust signals)
- Flag when the landing page is the bottleneck (high CTR but low conversion = landing page problem)
- Suggest landing page improvements as part of campaign optimization
- The diagnosis engine has a `landing_page_problem` rule but it only flags based on metrics, doesn't actually analyze the page

### Gap 5: Cross-Campaign Intelligence Is Nascent

**Current state:** Product learnings and platform benchmarks tables exist. Monthly aggregation runs. But data isn't deeply wired into strategy recommendations.

**What's needed:**
- When recommending budget for a new campaign, reference actual data from similar campaigns (same industry, similar AOV, similar budget)
- "What worked for businesses like you" capability
- Track which creative angles perform best per industry/product type
- Feed winning/losing patterns back into creative generation

### Gap 6: No Competitor/Market Intelligence

**Current state:** Exa.ai web search tool exists but isn't used for competitive analysis.

**What's needed:**
- Meta Ad Library API for competitor ad monitoring
- Identify competitor angles, offers, creative approaches
- Suggest differentiation opportunities
- Track competitive landscape over time

### Gap 7: Offer & Pricing Isn't Part of Strategy

**Current state:** Blot treats the product/offer as fixed. Recommends budget/targeting/creative but not offer structure.

**What's needed:** The offer is often the biggest lever. Blot should:
- Analyze if the current offer is competitive (pricing, bundling, free shipping threshold)
- Suggest offer tests (discount vs bundle vs free gift)
- Track which offers perform best
- This is what separates a $3k/month agency from a tool

### Gap 8: Attribution & Measurement

**Current state:** Pull metrics from Meta Insights API. Trust Meta's attribution.

**What's needed:**
- UTM parameter strategy and tracking recommendations
- Shopify order reconciliation with ad spend (schema exists but not fully wired)
- Understanding of Meta's attribution window and its limitations
- Help users understand what's actually driving results vs what Meta claims

---

## 4. How Campaign Flows Should Work (First Principles)

```
NEW CAMPAIGN FLOW:
  Chat -> Discovery (business, product, goals, budget, audience)
    -> Strategy Plan (budget allocation, campaign structure, targeting, creative direction)
      -> User Approves Plan
        -> Creative Generation (hooks, angles, images, copy)
          -> User Approves Creatives
            -> Push to Meta
              -> Monitor & Optimize (24/7 loop)

EXISTING CAMPAIGN FLOW:
  Chat -> "Analyze my campaigns"
    -> Fetch Meta data + Build context (same format as plan)
      -> Show current state (health, metrics, recommendations)
        -> Propose changes (scale, pause, refresh, test new angle)
          -> User Approves
            -> Execute on Meta
              -> Continue monitoring

BOTH CONVERGE INTO THE MONITORING LOOP:
  Fetch metrics -> Score health -> Diagnose issues -> Propose actions
    -> Notify user -> User approves -> Execute -> Learn -> Repeat
```

The convergence point (both flows becoming the same monitoring loop) needs to be cleaner. The "plan as living document" concept is the right approach.

---

## 5. Things Nobody Talks About (But Matter Enormously)

1. **Onboarding-to-first-campaign time.** If it takes 30 minutes of chat before a running campaign, users churn. Pre-fill everything from Shopify/website data. The intake should be 5 questions, not 15.

2. **The first campaign result determines everything.** Most test campaigns lose money. Blot needs to explain why that's expected, what was learned, and what the next move is. This is where agencies earn their fee. The post-test review is critical.

3. **Budget pacing visualization.** Users with $500 budgets are anxious about every dollar. They need real-time visibility into where money is going.

4. **Creative fatigue is the #1 operational issue.** Once running, the main thing that degrades performance is ad fatigue. Blot needs to proactively detect this and have fresh creatives ready BEFORE performance drops, not after.

5. **Multi-product portfolio management.** Most businesses advertise multiple products. Blot needs to help decide which products to advertise, how to allocate budget across products, and when to rotate.

6. **Seasonality is a first-class concern.** Playbooks have seasonality multipliers, but the system doesn't proactively suggest seasonal campaigns or warn about upcoming CPM increases.

---

## 6. Discussion Points (Need Alignment Before Unified Plan)

### 6a. Monitoring Frequency

Daily cron is cheap and simple. More frequent = more API calls, more Vercel invocations, more cost.

**Proposal:** Every 4 hours for campaigns in first 3 days (learning phase), daily after that, with webhook-triggered alerts for critical events (Meta rejection, budget exhaustion).

**Question:** What's the right balance of cost vs responsiveness?

### 6b. Creative Generation Approach

The hybrid model (AI generates/edits images, deterministic system does text/layout) is the right architecture.

**Question:** How much should we invest in AI image generation vs polishing the template system? Templates are more reliable but less differentiated. The 80% accuracy bar — does that mean 80% of generated images are usable without manual editing?

### 6c. Proactive Chat vs Notifications

Should Blot message the user in the chat when something needs attention, or keep using the notification bell?

**Proactive chat:** Feels more "agent-like" but could be annoying.
**Notifications:** Quieter but get ignored.

**Possible hybrid:** Critical issues (budget exhausted, campaign rejected) = proactive chat message. Daily digest = notification. Advisory improvements = available on ask.

### 6d. Scope for v1 Launch

Which gaps are must-haves for running client campaigns vs nice-to-haves?

**Proposed must-haves:**
- Monitoring loop at higher frequency (Gap 1)
- Creative fatigue detection + pre-generation of fresh creatives (Gap 2 partial)
- Post-test review and "what was learned" flow (Gap 3)
- Plan as living document with decision audit trail (Gap 3)

**Proposed v2:**
- Landing page analysis (Gap 4)
- Deep cross-campaign intelligence (Gap 5)
- Competitor monitoring (Gap 6)
- Offer/pricing intelligence (Gap 7)
- Advanced attribution (Gap 8)

### 6e. Vercel 5-Minute Limit

The cron runs within a single Vercel function with 5-min max. As users and campaigns grow, this becomes a bottleneck.

**Question:** Plan for a different execution model now (edge functions, external cron like Inngest/Trigger.dev, queue system)? Or optimize within Vercel until it breaks?

### 6f. "Explain Every Decision" Depth

When Blot says "pause this ad," the user needs to see the data trail.

**Question:** Just the recommendation + key metric? Or full decision tree visualization? The audit_log and decision_log tables exist — how should this surface in the UI?

---

## 7. Next Steps

Once we discuss and align on the above:

1. Archive completed plan docs (move to a `/docs/archive/` or mark as historical)
2. Retire dead/superseded plans
3. Write one unified `BLOT-PLAN.md` that covers:
   - What's built (reference, not re-document)
   - Remaining work organized by priority (must-have vs v2)
   - Clear phases with dependencies
   - Success criteria per phase
4. Update `MEMORY.md` to point to the single plan
5. Start building from the unified plan
