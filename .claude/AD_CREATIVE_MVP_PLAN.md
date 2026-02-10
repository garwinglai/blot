# Blot Ad Creative — MVP Plan (Agency Replacement)

> Blot replaces ad agencies. Chat-based creative generation with angle-based testing, budget-aware strategy, push-to-Meta, and performance analysis. Flat PNG output, no editor. V1 adds Fabric.js editor (see `AD_CREATIVE_V1_PLAN.md`).
>
> **Last audited:** Feb 2026 against actual codebase AND live Supabase schema. All code paths and DB constraints verified.

---

## What the MVP Delivers

User talks to Blot like a strategist → Blot asks smart pre-flight questions (budget, audience, goal) → generates 4 angle-based ad creatives → user picks winners → edits via chat → pushes to Meta → Blot monitors performance and recommends next moves.

No canvas editor. No drag-and-drop. The chat IS the interface. Blot IS the ad strategist.

### User Flow (Budget-Aware)

```
User: "I want to run Instagram ads for my skincare brand. Budget is $30/day."

Blot: Good budget range. A few questions before I build your creatives:
      1. What's your primary goal — sales, leads, or traffic?
      2. Who's your target audience?
      3. Do you have a Meta Pixel installed?
      4. Any current promos running (discounts, free shipping)?

User: "Sales. Women 25-45 interested in clean beauty. Yes Pixel is set up. Running 20% off."

Blot: With $30/day I'll generate 3-4 creatives, each with a different angle, to test what resonates.
      Optimizing for landing page views initially — we need ~50 events/week to unlock conversion optimization.

      Here's your creative test batch:
      [1. Benefit angle] [2. Social proof angle] [3. Promo angle] [4. Curiosity angle]
      Each card shows: headline, CTA, angle label

User: "I like #2 but change the headline to GLOW NATURALLY"

Blot: Updated:
      [new image with "GLOW NATURALLY"]

User: "Perfect. Push these to Meta."

Blot: I'll set up:
      - Campaign: "Skincare - Creative Test" (PAUSED)
      - Ad Set: $30/day, Women 25-45, Interest: Clean Beauty
      - 4 ads, one per creative
      [Approve to launch]

User: [Approves]

Blot: Live. I'll check back in 48 hours with initial performance data.

[48 hours later]

User: "How are my ads doing?"

Blot: After 48 hours:
      - Ad #2 (Social Proof): CTR 2.1%, CPC $0.82 — WINNER
      - Ad #4 (Curiosity): CTR 1.8%, CPC $0.95 — Promising
      - Ad #1 (Benefit): CTR 0.9%, CPC $1.60 — Underperforming
      - Ad #3 (Promo): CTR 0.7%, CPC $2.10 — Cut this

      Recommendation: Pause #3, scale #2 with 3 new variations of the social proof angle.
      Want me to generate winner variations?
```

### Budget-Aware Strategy

| Tier | Daily Budget | Creative Count | Optimization Goal | Campaign Structure |
|------|-------------|---------------|-------------------|-------------------|
| Micro | $5-15/day | 2-3 | Link clicks | Single ad set |
| Small | $15-50/day | 3-4 | Landing page views | Single ad set |
| Medium | $50-200/day | 4 | Conversions (if Pixel) | CBO recommended |
| Large | $200+/day | 4-6 | Conversions + value | Full funnel (cold/warm/hot) |

### Funnel Stage Awareness

| Stage | Best Angles | Copy Tone | Optimization |
|-------|------------|-----------|-------------|
| Cold | Curiosity, Lifestyle, Social Proof | Pattern interrupt, broad appeal | Traffic/LPV |
| Warm | Benefit, Comparison, Authority | Specific, feature-focused | Engagement/LPV |
| Hot | Promo, Authority, Stat-driven | Direct, urgency, offer-focused | Conversions |

---

## Architecture Decisions (V1-Compatible)

Every decision is made so MVP code evolves into V1 without a rewrite.

### BrandKit: Unified schema shared by chat and pipeline

**Why:** The current codebase has two different brand data shapes — `data-context.js` builds a text string for chat, `fetchBrandKit()` in the generate route builds a structured object for the pipeline. The fields, table queries, and formats don't match. Both have bugs (wrong column names in queries).

**What we build:**
- `src/lib/brand/schema.js` — canonical BrandKit type definition (JSDoc)
- `src/lib/brand/buildBrandKit.js` — single function: Supabase → BrandKit object. Fixes bugs: queries `business_profiles` first to get `business_id`, then `branding` with correct `.eq("business_id", businessId)`.
- `src/lib/brand/formatBrandContext.js` — BrandKit → text string for system prompt injection
- `src/lib/brand/index.js` — barrel export

**V1 compatibility:** V1 uses the exact same BrandKit. No changes needed.

### Pipeline: Angle-based batch generation with full PNG output

**Why for MVP:** We keep the full pipeline output (flat PNG with text composited by Sharp). Variations are differentiated by creative **angles** (benefit, social proof, curiosity, etc.), not just visual style. This is how expert media buyers test — they test different messaging hypotheses, not color variants.

**What we build:**
- `src/lib/ads/pipeline/quickPipeline.js` — abbreviated pipeline that skips quality checks, with two modes:
  - `runQuickPipeline()` — single ad generation (~15-20s)
  - `runCreativeTestBatch()` — angle-based batch: shared analysis + hero, parallel creative branches (~25-30s for 4 variations)
- `src/lib/ads/pipeline/angles/` — angle type definitions and budget-aware selector
- Pipeline saves **full context** to `pipeline_data` (currently only saves basic params + timestamps)
- Pipeline saves **pre-typography composite** to Supabase storage (currently discarded — needed for fast text edits)

**V1 compatibility:** V1 replaces text rendering with browser-based rendering (Fabric.js). Pipeline decision-making steps are identical. Only output format changes: MVP = flat PNG, V1 = Ad Document JSON.

### Edit tools: Server-side re-composite (with correct function chain)

**Why for MVP:** Without a frontend editor, every edit requires re-running pipeline steps on the server.

**Audit finding:** The existing `editText()` function in `textEdit.js` does NOT re-composite. It returns typography layers but never calls `compositeTypography()`. Additionally, `organizeTypographyLayers()` at `typography.js:500` is a **private function** (not exported) — must add `export` keyword before the edit tool can use it.

The edit flow requires a wrapper that:
1. Loads `pipeline_data` from DB
2. Calls `editText(adContext, textChanges)` — this handles copy update + typography decisions + rendering in one call
3. Calls `organizeTypographyLayers()` (from `typography.js` line 500 — **must export this function**)
4. Fetches pre-typography composite from `pipeline_data.baseCompositeUrl`
5. Calls `compositeTypography()` (from `typography.js` line 608)
6. Saves new image to Supabase storage
7. Returns new `image_url`

**Behind-product text limitation:** The pipeline uses a two-phase typography system. Some text renders BEHIND the product image (baked into the base composite at step 8). `edit_ad_text` can only re-render **in-front** text (headlines, CTAs, subheads on top). If text was placed behind the product, changing it requires `regenerate_ad` (full re-generation). The system prompt should explain this to users when relevant.

**V1 compatibility:** V1 replaces `edit_ad_text` with instant client-side edits. Tool names and interfaces stay the same.

### Saved pipeline context: Full state for edits and V1 migration

**Audit finding:** Currently `generated_ads.pipeline_data` only stores:
```json
{ "started_at": "...", "params": { "ad_goal": "...", "product_focus": "..." }, "completed_at": "...", "total_duration_ms": 0 }
```

Everything else (canvas, layout, typography decisions, hero, background, elements, creative direction, analysis) is lost after pipeline completes. Edits are impossible without this data.

**What we save to `generated_ads.pipeline_data`:**
```json
{
  "brandKitId": "...",
  "analysis": { "..." },
  "creativeDirection": { "..." },
  "layout": { "headline": { "x": 0.5, "y": 0.15, "max_width": 0.8 }, "..." },
  "typographyDecisions": { "headline": { "lines": [{ "text": "...", "font": "...", "weight": 700, "color": "#..." }] }, "..." },
  "hero": { "type": "product", "image_url": "..." },
  "background": { "url": "..." },
  "elements": ["..."],
  "canvas": { "width": 1080, "height": 1080 },
  "angle": "social_proof",
  "baseCompositeUrl": "https://...ad_123_base.png",
  "finalImageUrl": "https://...ad_123_composite.png"
}
```

**Note:** `copy` is NOT duplicated here — it's already saved in the separate `copy_data` JSONB column on `generated_ads`. The edit tools load it from there.

**Batch grouping:** For creative test batches, `generated_ads.metadata` (existing JSONB column) stores: `{ "batch_id": "uuid", "angle": "social_proof", "generation_type": "creative_test" }`. No migration needed.

**V1 compatibility:** V1 adds `buildAdDocument()` that converts this into an editable Ad Document with layers. The saved data has everything needed.

### Push-to-Meta: Orchestrated launch via approval cards

**Audit finding:** Meta write services are comprehensive (`createCampaign`, `createAdSet`, `createAd`, `createCreative` all exist). Two critical gaps:
1. **No image upload function** — `createCreative()` accepts `imageHash` but no code uploads images to Meta's `/adimages` endpoint
2. **No Facebook Page ID stored** — `createCreative()` requires `objectStorySpec` with `page_id`, but no page selection flow exists

**What we build:**
- `src/services/meta/images/upload.js` — upload image URL → base64 → Meta `/adimages` → `image_hash`
- Page fetching + selection flow (mirrors existing ad account selection pattern)
- `propose_launch_ads` tool — orchestrated: upload images → create campaign → create ad set → create creatives → create ads → return `pendingAction` for user approval
- All in one tool call. With `maxSteps: 2`, the AI gets a second turn to interpret the results and compose a strategic response

**Existing approval pattern:** `pendingAction` stored in `chat_messages.metadata` (JSONB, default `'{}'`) → user clicks approve → `ALLOWED_ACTIONS` validated → `runAction.js` executes. Currently only 4 actions allowed: `create_campaign`, `duplicate_campaign`, `update_campaign`, `push_campaign`. Must add new actions.

---

## Phase 0: Foundation Fixes (Pre-requisites)

These are critical infrastructure changes that everything else depends on.

### 0A. Database schema fixes (CRITICAL BLOCKERS)

**Live DB audit confirmed two blockers in `generated_ads`:**

1. **`original_prompt` is `TEXT NOT NULL` with no default.** The existing `runPipeline` doesn't set it explicitly (relies on `params.original_prompt` which isn't always provided). The quick pipeline MUST set this — e.g., `"Creative test: {ad_goal} – {angle_names}"`.

2. **`status` CHECK constraint is `generating, generated, decomposed, editing, exported, failed`.** It does NOT include `'completed'` — but `pipeline.js` line ~600 tries to set `status: 'completed'`. Options:
   - **Preferred:** Use `'generated'` as final status in quick pipeline (no migration needed)
   - **Alternative:** Add migration: `ALTER TABLE generated_ads DROP CONSTRAINT ...; ALTER TABLE generated_ads ADD CONSTRAINT ... CHECK (status IN ('generating', 'generated', 'completed', 'decomposed', 'editing', 'exported', 'failed'));`

**Migration file:** `supabase/migrations/YYYYMMDD_fix_generated_ads_constraints.sql` (only if we choose the alternative for #2)

**Other live DB confirmations (no action needed):**
- `platform` column exists (type: `text`, nullable) — no migration needed
- `format` column exists (type: `text`, nullable) — no migration needed
- `pipeline_data` JSONB column exists with `DEFAULT '{}'` — ready for expanded storage
- `copy_data` JSONB column exists with `DEFAULT '{}'` — use for copy storage (don't duplicate in `pipeline_data`)
- `metadata` JSONB column exists with `DEFAULT '{}'` — use for batch grouping (`batch_id`, `angle`, `generation_type`)
- `quality_scores` JSONB column exists with `DEFAULT '{}'` — available for pipeline
- `ads` storage bucket is public — Supabase URLs work directly for Meta image upload

### 0B. Expand `pipeline_data` storage

**File:** `src/lib/ads/pipeline/pipeline.js` (line ~595, the final UPDATE query)

Currently saves:
```javascript
pipeline_data: { ...adRecord.pipeline_data, completed_at, total_duration_ms }
```

Must save:
```javascript
pipeline_data: {
  ...adRecord.pipeline_data,
  completed_at, total_duration_ms,
  canvas: context.canvas,
  layout: context.layout,
  typography_decisions: context.typography?.decisions,
  hero: { type: context.hero?.type, image_url: context.hero?.image_url },
  background: { url: context.background?.url },
  elements: context.elements,
  creative_direction: context.creativeDirection,
  analysis: context.analysis,
  base_composite_url: baseCompositeUrl
}
```

Also: save pre-typography composite to Supabase storage (`ads/{userId}/ad_{adId}_base.png`) right before the typography merge step. This enables fast text edits (~3-5s instead of ~15-20s).

### 0C. Thread `brandKit`, `supabase`, `userId` to tools

**Audit finding:** `chatStreamWithTools` in `chat.js` currently accepts `{ message, history, systemPrompt, model, imageModel, aspectRatio }` — missing `brandKit`, `supabase`, `userId` which all new tools need.

Update chain:
- `src/app/api/chat/stream/route.js` → fetch `brandKit` via `buildBrandKit(supabase, user.id)`, pass to `runStreamController`
- `src/app/api/chat/stream/streamHandler.js` → accept and forward `brandKit`, `supabase`, `userId` to `chatStreamWithTools`
- `src/lib/ai/chat.js` → accept and pass to `buildBlotTools(imageModel, aspectRatio, brandKit, supabase, userId)`
- `src/lib/ai/tools/blotCampaignTools.js` → expand `buildBlotTools` signature, tools capture via closure

### 0D. Add `maxDuration` to stream route

Add `export const maxDuration = 55;` to `src/app/api/chat/stream/route.js`. Quick pipeline batch targets 25-30s — without this, Vercel will timeout at 10s (Hobby) or have no explicit limit (Pro defaults to 60s). Requires Vercel Pro plan.

### 0E. Extract `normalizeAdAccountId`

**Audit finding:** Identical function duplicated in 3 files:
- `src/services/meta/ads/write.js:8-12`
- `src/services/meta/adsets/write.js:8-12`
- `src/services/meta/campaigns/write.js:8-12`

Move to `src/services/meta/utils.js`. Import in all 3 files.

---

## Phase 1: Unified BrandKit

**Files to create:**
- `src/lib/brand/schema.js` — JSDoc type definition (~30 lines)

```javascript
/**
 * Canonical BrandKit shape.
 * Used by pipeline, chat, and all AI features.
 *
 * @typedef {Object} BrandKit
 * @property {string} id
 * @property {string} business_name
 * @property {string|null} business_type - "product" | "service" | "saas" | "agency"
 * @property {string|null} industry
 * @property {string|null} tagline
 * @property {string|null} value_proposition
 * @property {string|null} website_url
 * @property {string|null} target_audience
 * @property {Array<{hex: string, role: string, label: string}>} colors
 * @property {Array<{family: string, role: string, weights: number[]}>} typography
 * @property {Object} visual_profile - { density, mood, style_tags }
 * @property {Object} voice - { tone, style, words_to_avoid }
 * @property {string|null} logo_url
 * @property {Array<Object>} assets - product images, lifestyle photos
 * @property {boolean} has_product_images
 * @property {Object} ad_guidance
 */
```

- `src/lib/brand/buildBrandKit.js` — Supabase queries → BrandKit object (~60 lines). Fixes existing bugs: queries `business_profiles` first to get `business_id`, then `branding` with correct `.eq("business_id", businessId)`.
- `src/lib/brand/formatBrandContext.js` — BrandKit → text string for system prompt (~40 lines)
- `src/lib/brand/index.js` — barrel export

**Files to modify:**
- `src/services/data-context.js` → replace `fetchBrandContext` internals with `buildBrandKit()` + `formatBrandContext()`
- `src/app/api/ads/generate/route.js` → delete inline `fetchBrandKit()`, use `buildBrandKit()`

**Test:** Run existing pipeline with new BrandKit. Output should be identical to before.

---

## Phase 2: Creative Angles System + Quick Pipeline

### 2A. Angle definitions

**File:** `src/lib/ads/pipeline/angles/angleTypes.js`

Define 8 angle types with metadata:
- `benefit` — Feature/benefit focused. Works for all funnels.
- `promo` — Discount/offer focused. Best for warm/hot audiences.
- `social_proof` — Testimonials, reviews, stats. Works for cold/warm.
- `curiosity` — Question/hook based, pattern interrupt. Best for cold.
- `lifestyle` — Aspirational imagery, identity-based. Best for cold.
- `comparison` — Before/after or vs competitor. Best for warm.
- `authority` — Expert endorsement, trust signals. Works for cold/warm.
- `stat_driven` — Data/numbers focused ("9 out of 10 dermatologists"). Works for cold/warm.

Each type maps to a `concept_type` and `design_approach` that the creative direction step already understands.

### 2B. Angle selector

**File:** `src/lib/ads/pipeline/angles/selectAngles.js`

Selects best angles based on: `brandKit`, `adGoal`, `budgetTier`, `funnelStage`.

Budget-aware count:
- Micro ($5-15/day): 2-3 angles
- Small ($15-50/day): 3-4 angles
- Medium ($50-200/day): 4 angles (default)
- Large ($200+/day): 4-6 angles

Logic: always include `benefit` (universal performer), then pick from remaining angles based on funnel stage and brand type (e.g., service brands skip `comparison`, brands without reviews skip `social_proof`).

### 2C. Modify creative direction to accept angle constraints

**File:** `src/lib/ads/pipeline/steps/creativeDirection.js`

**Audit finding:** Currently fully AI-generated with no parameterization. `concept_type` can be: `"stat-driven"`, `"question-based"`, `"benefit-focused"`, `"lifestyle"`, `"promo-centric"`. `design_approach` can be: `"minimal"`, `"dynamic"`, `"feature-focused"`, `"bold"`.

Add optional `context.creative_angle` parameter. Modify the LLM prompt to include:
```
If a creative_angle is specified, align your concept_type and design_approach:
- "benefit" → concept_type: "benefit-focused", design_approach: "feature-focused"
- "social_proof" → concept_type: "stat-driven", include social proof elements
- "curiosity" → concept_type: "question-based", design_approach: "bold"
- "lifestyle" → concept_type: "lifestyle", design_approach: "dynamic"
- "promo" → concept_type: "promo-centric", design_approach: "bold"
- "comparison" → concept_type: "benefit-focused", include before/after or comparison
- "authority" → concept_type: "stat-driven", include trust/authority signals
- "stat_driven" → concept_type: "stat-driven", emphasize data/numbers
```

Copy generation already follows `creativeDirection.concept_type` — no changes needed there.

### 2D. Quick pipeline + variation orchestrator

**File:** `src/lib/ads/pipeline/quickPipeline.js`

Two exported functions:

**`runQuickPipeline(params, supabase, userId)`** — Single ad generation:
- Steps: analyze → creativeDirection → layoutDesign → copyGeneration → heroHandling → background+elements (parallel) → typographyDecisions → **compositeAdWithTextBehind** (includes behind-product text) → **save base composite** → renderTypographyStep (in-front text) → mergeTypographyStep → save final
- Note: The pipeline uses a **two-phase typography system**. `typographyDecisions` (step 8 in existing pipeline) happens first, then `compositeAdWithTextBehind` (step 10, local wrapper in pipeline.js:47) bakes behind-product text into the composite, then `renderTypographyStep` (step 12) and `mergeTypographyStep` (step 13) handle in-front text. The base composite saved between phases is what enables fast text edits (only in-front text re-rendered).
- **Must extract:** `compositeAdWithTextBehind` is currently a private function inside `pipeline.js:47`. Extract to shared utility or re-implement in `quickPipeline.js`.
- Skips: all 4 quality check steps, color grading, retry logic
- Saves full `pipeline_data` (per Phase 0B)
- **MUST set `original_prompt`** (TEXT NOT NULL) — e.g., `"Creative test: {ad_goal}"`
- **MUST use status `'generated'`** (not `'completed'` — not in CHECK constraint)
- Returns: `{ id, image_url, pipeline_data, duration_ms }`
- Target: ~15-20s

**`runCreativeTestBatch(params, supabase, userId)`** — Angle-based batch:
1. Run `analyzeRequest` once (shared across all angles)
2. Call `selectAngles(brandKit, adGoal, budgetTier, funnelStage)` → get N angles
3. Run `handleHero` once (shared — same product image across all variations)
4. For each angle, run in parallel:
   - `generateCreativeDirection` (with `creative_angle` constraint)
   - `designLayout`
   - `generateCopy`
   - `generateBackground` + `generateElements` (parallel within branch)
   - `generateTypographyDecisions`
   - `compositeAd`
   - Save base composite
   - `mergeTypography`
   - Save final
5. Return array of `{ id, image_url, angle, headline, cta, pipeline_data }`
- Each variation gets its own `generated_ads` row (created upfront with status `'generating'`, updated to `'generated'` on completion)
- Each row's `metadata` gets `{ "batch_id": "uuid", "angle": "...", "generation_type": "creative_test" }`
- Target: ~25-30s for 4 variations (shared analysis + hero + parallel branches)

**Canvas format note:** `CANVAS_FORMATS` in `config.js` defines `square, landscape, portrait`. `pipeline.js` additionally handles `story` format in its `getCanvasDimensions`. Quick pipeline should use `getCanvasDimensions` from pipeline.js for consistency.

**Model router note:** Existing pipeline steps (`analyze.js`, `creativeDirection.js`, `copyGeneration.js`) call `generateText` directly, bypassing the fallback router. For batch generation (4+ parallel LLM calls), this increases rate limit risk. Quick pipeline should use `generateTextWithFallback` from `src/lib/ai/router.js` for resilience.

**Progress events note:** Tools execute as async functions within the Vercel AI SDK and cannot stream SSE events mid-execution. For MVP, use the existing `TOOL_THINKING_STEPS` mechanism with a descriptive message like "Generating your creative test batch..." at the start. Intermediate progress (per-angle) will not be streamed.

**Test:** Generate 4 angle variations for a product brand. Verify they're visually distinct, conceptually different (different headlines/approaches), and all on-brand. Measure wall-clock time.

---

## Phase 3: Chat Tools

### 3A. Creative generation tools

**File:** `src/lib/ai/tools/blotCampaignTools.js`

**`generate_creative_test`** — Primary generation tool:
```javascript
generate_creative_test: tool({
  description: "Generate a creative test batch — multiple on-brand ad creatives, each with a different strategic angle. Use when the user asks to create ads, design creatives, or run a creative test.",
  inputSchema: z.object({
    ad_goal: z.enum(["awareness", "conversion", "promo"]).default("awareness"),
    format: z.enum(["square", "portrait", "story", "landscape"]).default("square"),
    promo_text: z.string().optional(),
    product_focus: z.string().optional(),
    custom_instructions: z.string().optional(),
    budget_daily: z.number().optional().describe("Daily ad budget in dollars"),
    funnel_stage: z.enum(["cold", "warm", "hot"]).optional(),
  }),
  execute: async (params) => {
    // brandKit, supabase, userId captured via closure
    const results = await runCreativeTestBatch({
      brandKit, ...params,
      format: userAspectRatio || params.format,
    }, supabase, userId);
    // Return structured data — ChatMessage.jsx detects "creative_test_batch" type
    // and renders <CreativeTestBatch> component instead of raw text.
    // This data is stored in chat_messages.metadata.tool_data (JSONB).
    return JSON.stringify({
      type: "creative_test_batch",
      batch_id: results[0]?.batch_id,
      variations: results.map(r => ({
        id: r.id,
        image_url: r.image_url,
        angle: r.angle,
        headline: r.copy_data?.headline?.full_text,
        cta: r.copy_data?.cta?.text,
      })),
    });
  },
}),
```

**`generate_winner_variations`** — Scale a winning angle:
```javascript
generate_winner_variations: tool({
  description: "Generate 3 new variations of a winning ad's angle. Use after performance data identifies a winning creative — this creates new executions of the same strategic angle with different copy and layout.",
  inputSchema: z.object({
    winning_ad_id: z.string(),
    variation_count: z.number().default(3),
  }),
  execute: async ({ winning_ad_id, variation_count }) => {
    // Load winning ad's pipeline_data, extract angle
    // Run N new pipelines with same angle but different seeds
    // Return array of new variations
  },
}),
```

### 3B. Edit tools

**`edit_ad_text`** — Re-render in-front text on existing ad:
```javascript
edit_ad_text: tool({
  description: "Edit in-front text on any previously generated ad. Changes the specified text and re-renders. Works on any ad by ID. Note: text placed BEHIND the product image cannot be edited — that requires regeneration.",
  inputSchema: z.object({
    ad_id: z.string(),
    headline: z.string().optional(),
    subhead: z.string().optional(),
    cta: z.string().optional(),
    promo_text: z.string().optional(),
  }),
  execute: async ({ ad_id, ...textChanges }) => {
    // 1. Load pipeline_data + copy_data from generated_ads
    // 2. Build adContext from pipeline_data (canvas, layout, typography, hero, etc.)
    // 3. Call editText(adContext, textChanges) → returns { typography, copy } (handles decisions + rendering)
    // 4. Call organizeTypographyLayers(typography) → split into behind/inFront
    //    ⚠️ Must export organizeTypographyLayers from typography.js:500 first!
    // 5. Fetch base composite from pipeline_data.baseCompositeUrl (Supabase URL)
    // 6. Call compositeTypography(baseImage, inFrontLayers, canvas) → typography.js:608
    // 7. Save new image to Supabase storage
    // 8. Update copy_data, pipeline_data, and image_url in generated_ads
    // 9. Return new image_url
    // ~3-5 seconds
  },
}),
```

**`swap_product`** — Change the product image:
```javascript
swap_product: tool({
  description: "Swap the product image in any previously generated ad. Keeps layout, text, and style.",
  inputSchema: z.object({
    ad_id: z.string(),
    product_description: z.string().optional(),
  }),
  execute: async ({ ad_id, product_description }) => {
    // 1. Load pipeline_data
    // 2. Find matching product in brandKit.assets
    // 3. Re-run: heroHandling → composite → save base → typography → save final
    // 4. Update pipeline_data and image_url
    // 5. Return new image_url
    // ~8-12 seconds
  },
}),
```

### 3C. Push-to-Meta tools

**`propose_launch_ads`** — Orchestrated launch (works with `maxSteps: 1`):
```javascript
propose_launch_ads: tool({
  description: "Launch selected ads to Meta. Creates a campaign, ad set, and ads — all PAUSED until user approves.",
  inputSchema: z.object({
    ad_ids: z.array(z.string()),
    campaign_name: z.string(),
    daily_budget: z.number(),
    optimization_goal: z.string().default("LINK_CLICKS"),
    targeting: z.object({
      age_min: z.number().optional(),
      age_max: z.number().optional(),
      genders: z.array(z.number()).optional(),
      interests: z.array(z.string()).optional(),
      geo_locations: z.object({ countries: z.array(z.string()) }).optional(),
    }).optional(),
  }),
  execute: async (params) => {
    // This is a PROPOSAL tool — returns pendingAction, does not execute
    return {
      action: "launch_ads",
      payload: params,
      reason: `Launch ${params.ad_ids.length} ads in campaign "${params.campaign_name}" with $${params.daily_budget}/day budget`,
    };
  },
}),
```

The actual execution happens in `runAction.js` after user approval:
1. For each ad: fetch image URL from `generated_ads` → upload to Meta `/adimages` → get `image_hash`
2. Create campaign (PAUSED)
3. Create ad set with targeting + budget
4. For each ad: create creative (using `image_hash` + `page_id` from `user_integrations.metadata`) → create ad
5. Return created IDs

**`propose_add_to_adset`** — Add ads to existing ad set:
- Same image upload + creative creation, but targets existing ad set
- Useful for adding winner variations to a running test

**`analyze_ad_performance`** — Performance analysis:
```javascript
analyze_ad_performance: tool({
  description: "Pull performance data for a campaign or ad set and provide analysis with recommendations.",
  inputSchema: z.object({
    campaign_id: z.string().optional(),
    adset_id: z.string().optional(),
    time_range: z.enum(["last_3d", "last_7d", "last_14d", "last_30d"]).default("last_7d"),
  }),
  execute: async ({ campaign_id, adset_id, time_range }) => {
    // Uses existing insights service (comprehensive — CTR, CPC, ROAS, quality rankings, breakdowns)
    // Returns: metrics summary, winner/loser identification, specific recommendations
    // Blot interprets by budget tier
  },
}),
```

### 3D. New Meta services

**`src/services/meta/images/upload.js`** — Image upload to Meta:
```javascript
export async function uploadAdImage(accessToken, adAccountId, imageUrl) {
  // 1. Fetch image from URL (Supabase storage URL — `ads` bucket is public, URL works directly)
  // 2. Convert to base64
  // 3. POST to /{adAccountId}/adimages with { bytes: base64 }
  // 4. Return { imageHash: response.images[filename].hash }
}
```

**`src/services/meta/pages/read.js`** — Page fetching:
```javascript
export async function getPages(accessToken) {
  // GET /me/accounts?fields=id,name,access_token
  // Return array of { id, name, accessToken }
}
```

### 3E. Facebook Page ID flow

**Audit finding:** No `page_id` stored anywhere. `createCreative()` requires `objectStorySpec` which needs a `page_id`. This blocks all ad creative creation on Meta.

Implementation (mirrors existing ad account selection pattern):
1. Add `getPages()` call to OAuth callback (`src/app/api/integrations/meta/callback/route.js`) — fetch pages alongside ad accounts
2. Store pages in `user_integrations.metadata.pages` (same shape as `metadata.ad_accounts`)
3. Create `src/app/api/integrations/meta/select-page/route.js` — mirrors `select-account` route
4. Store selected `page_id` in `metadata.selected_page_id`
5. Add `getPages()` method to `createMetaClient()` in `src/services/integrations/meta/oauth.js`
6. Update `getMetaIntegration` helper to surface `page_id`

### 3F. Update `ALLOWED_ACTIONS` and `runAction.js`

**Audit finding:** Current `ALLOWED_ACTIONS` in execute route:
```javascript
const ALLOWED_ACTIONS = ["create_campaign", "duplicate_campaign", "update_campaign", "push_campaign"];
```

Add:
- `launch_ads` — orchestrated campaign + ad set + creatives + ads creation
- `add_to_adset` — add new ads to existing ad set
- `pause_ad` — set ad status to PAUSED
- `scale_adset` — increase ad set budget

Wire each in `src/app/api/ads/meta/actions/execute/runAction.js`.

---

## Phase 4: System Prompt — Blot as Ad Strategist

**File:** `src/lib/ai/homeActionsPrompt.js`

Rewrite from ~60 lines of basic tool routing to a comprehensive ad strategist prompt:

**Pre-flight questions:** Before generating ads, ask:
- What's your daily ad budget?
- Who's your target audience?
- What's the goal (sales, leads, traffic)?
- Do you have a Meta Pixel installed?
- Any current promos or offers?

**Budget-tier intelligence:**
- Micro ($5-15/day): 2-3 creatives, link clicks, single ad set. "Focus on one winning angle. Every dollar counts."
- Small ($15-50/day): 3-4 creatives, landing page views. "Good testing budget. We'll find your winning angle."
- Medium ($50-200/day): 4 creatives, conversions (if Pixel). "Solid budget. Testing 4 angles with CBO."
- Large ($200+/day): 4-6 creatives, conversions + value opt. "Full testing framework. We'll find winners fast."

**Funnel stage awareness:**
- Cold audiences → curiosity, lifestyle, social proof angles. Broad appeal copy.
- Warm audiences → benefit, comparison angles. Specific, feature-focused copy.
- Hot audiences → promo, authority angles. Direct, urgency-driven copy.

**Creative testing framework (60-30-10 rule):**
- 60% budget on proven winners
- 30% on new angle tests
- 10% on experimental/wildcard
- Test angles first (different creative hypotheses), then scale winners with execution variations

**Tracking readiness:**
- Check for Meta Pixel before recommending conversion optimization
- Without Pixel: recommend link clicks or landing page views
- With Pixel but insufficient data (<50 events/week): recommend landing page views, explain why

**Offer evaluation:**
- Assess discount strength (10% is weak, 30% is strong)
- Check for urgency elements (limited time, limited stock)
- Evaluate free shipping / bonus offer presence
- Suggest stronger offers if current one is weak

**Landing page congruence:**
- Remind that ad headline/offer must match landing page
- Flag if landing page URL is missing

**Tool routing:**
- "Create ads for Instagram" → `generate_creative_test`
- "Change the headline" → `edit_ad_text`
- "Use my other product" → `swap_product`
- "Push to Meta" / "Launch these" → `propose_launch_ads`
- "How are my ads doing?" → `analyze_ad_performance`
- "Scale the winner" / "Make variations of #2" → `generate_winner_variations`
- "Generate a photo" / "Make a product shot" → `generate_ad_image` (existing, for raw images)

---

## Phase 5: Chat UI Components

Following `ARCHITECTURE.md` rules (50-80 lines/file, component folders with index.js):

### CreativeTestBatch

**Files:**
- `src/components/features/chat/CreativeTestBatch/CreativeTestBatch.jsx` — Grid of 4-6 ad cards with angle labels, numbered (~60 lines)
- `src/components/features/chat/CreativeTestBatch/CreativeTestCard.jsx` — Single card: image, angle label, headline, CTA, select/download buttons (~50 lines)
- `src/components/features/chat/CreativeTestBatch/index.js` — barrel export

### PerformanceReport

**Files:**
- `src/components/features/chat/PerformanceReport/PerformanceReport.jsx` — Performance data display with metrics, winner/loser badges, recommendations (~70 lines)
- `src/components/features/chat/PerformanceReport/MetricRow.jsx` — Single metric display (~30 lines)
- `src/components/features/chat/PerformanceReport/index.js` — barrel export

### ApprovalCard extension

**File:** `src/components/features/chat/ApprovalCard/` (may already exist)

Extend to handle `launch_ads` action type with campaign details preview (campaign name, budget, targeting summary, number of ads).

### Wire into ChatMessage

**File:** `src/components/features/chat/ChatMessage/ChatMessage.jsx`

Tool results are stored in `chat_messages.metadata.tool_data` (JSONB, default `'{}'`). The stream handler already saves `metadata` — extend to include parsed tool result JSON.

- Detect `message.metadata?.tool_data?.type === "creative_test_batch"` → render `CreativeTestBatch`
- Detect `message.metadata?.tool_data?.type === "performance_report"` → render `PerformanceReport`
- Fallback: existing markdown rendering for simple tool results (e.g., single image URLs)

---

## Phase 6: Edge Cases + Polish

- **No brand kit:** AI explains and links to Brand Kit setup page. Cannot generate ads without brand data.
- **No Meta Pixel:** AI recommends link click optimization, warns about conversion tracking limitations, suggests Pixel setup.
- **No Facebook Page:** AI prompts user to connect page in settings before pushing ads. Blocks `propose_launch_ads`.
- **Pipeline failure:** AI displays error, offers to retry with different parameters. Log failure for debugging.
- **Edit with stale ad_id:** Validate ad exists in DB and has valid `pipeline_data` before editing. Return clear error if not found.
- **Progress events:** Tools execute as async functions within the Vercel AI SDK and CANNOT stream SSE events mid-execution. Use the existing `TOOL_THINKING_STEPS` mechanism for a single "Generating your creative test batch..." message at the start. True intermediate progress (per-angle updates) is a V1 enhancement (requires architecture change — e.g., polling endpoint or WebSocket).
- **Download:** PNG download from Supabase URL, filename `blot-ad-{angle}-{format}-{timestamp}.png`
- **Existing users without page_id:** Graceful degradation — can generate and edit ads, but cannot push to Meta until page is connected. Show clear message.

---

## File Structure (New Files)

```
src/
├── lib/
│   ├── brand/                                    # NEW — unified brand data
│   │   ├── schema.js                             # BrandKit type definition
│   │   ├── buildBrandKit.js                      # Supabase → BrandKit
│   │   ├── formatBrandContext.js                  # BrandKit → text for system prompt
│   │   └── index.js                              # Barrel export
│   │
│   └── ads/
│       └── pipeline/
│           ├── quickPipeline.js                  # NEW — fast pipeline + batch orchestrator
│           └── angles/                           # NEW — creative angles system
│               ├── angleTypes.js                 # 8 angle type definitions
│               ├── selectAngles.js               # Budget/funnel-aware angle selector
│               └── index.js                      # Barrel export
│
├── services/
│   └── meta/
│       ├── utils.js                              # NEW — shared utilities (normalizeAdAccountId)
│       ├── images/
│       │   └── upload.js                         # NEW — upload image to Meta /adimages
│       └── pages/
│           └── read.js                           # NEW — fetch Facebook pages
│
├── app/
│   └── api/
│       └── integrations/
│           └── meta/
│               └── select-page/
│                   └── route.js                  # NEW — page selection (mirrors select-account)
│
├── components/
│   └── features/
│       └── chat/
│           ├── CreativeTestBatch/                # NEW — display 4-6 angle-based variations
│           │   ├── CreativeTestBatch.jsx
│           │   ├── CreativeTestCard.jsx
│           │   └── index.js
│           └── PerformanceReport/                # NEW — display performance analysis
│               ├── PerformanceReport.jsx
│               ├── MetricRow.jsx
│               └── index.js
```

## Files Modified

```
src/
├── lib/
│   ├── ads/
│   │   └── pipeline/
│   │       ├── pipeline.js                       # Save full pipeline_data + base composite + extract compositeAdWithTextBehind
│   │       └── steps/
│   │           ├── creativeDirection.js           # Accept angle constraints
│   │           └── typography.js                  # Export organizeTypographyLayers (currently private)
│   │
│   └── ai/
│       ├── chat.js                               # Accept brandKit/supabase/userId
│       ├── homeActionsPrompt.js                   # Full ad strategist system prompt
│       └── tools/
│           └── blotCampaignTools.js              # All new tools
│
├── app/
│   └── api/
│       ├── chat/stream/
│       │   ├── route.js                          # Fetch BrandKit, pass params, add maxDuration
│       │   └── streamHandler.js                  # Thread brandKit/supabase/userId
│       ├── ads/
│       │   ├── generate/route.js                 # Use buildBrandKit
│       │   └── meta/actions/execute/
│       │       ├── route.js                      # Update ALLOWED_ACTIONS
│       │       └── runAction.js                  # Add new action handlers
│       └── integrations/meta/
│           └── callback/route.js                 # Fetch pages during OAuth
│
├── services/
│   ├── data-context.js                           # Use buildBrandKit + formatBrandContext
│   ├── integrations/meta/oauth.js                # Add getPages() to client
│   └── meta/
│       ├── ads/write.js                          # Import normalizeAdAccountId from utils
│       ├── adsets/write.js                       # Import normalizeAdAccountId from utils
│       ├── campaigns/write.js                    # Import normalizeAdAccountId from utils
│       └── index.js                              # Export new services
│
├── components/
│   └── features/
│       └── chat/
│           └── ChatMessage/ChatMessage.jsx       # Render CreativeTestBatch + PerformanceReport
│
└── lib/utils/
    └── getMetaIntegration.js                     # Surface page_id
```

---

## What We Explicitly Do NOT Build in MVP

- Fabric.js editor (V1)
- Ad Document JSON schema (V1)
- Frontend rendering of text (V1 — MVP uses Sharp/SVG)
- Click-to-edit / drag-and-drop (V1)
- Style memory / presets (V1)
- Reference image input (V1)
- Scene-aware backgrounds (V1 quality improvement)
- Programmatic color grading (V1 quality improvement)
- Headless browser typography (V1)
- A/B test creation UI (V1 — MVP uses chat)
- Multi-platform support (V1 — MVP is Meta only)
- Automated scheduling (V1)
- Conversions API (CAPI) server-side tracking (V1)

---

## Success Criteria for MVP

**Ship when:**
- A user can generate angle-based creative test batches from chat
- Budget-aware creative count works (2-6 based on daily budget)
- Variations are visually distinct AND conceptually different (different angles, not just colors)
- Text edits work (new image in < 5 seconds)
- Product swap works (new image in < 12 seconds)
- Push-to-Meta works (campaign + ad set + ads created, PAUSED until approval)
- Performance analysis returns actionable insights
- Download works
- Pipeline reliably completes (>85% success rate)

**Move to V1 when you observe:**
- Users making 5+ edit requests per ad (chat editing too slow → need editor)
- Users requesting spatial edits ("move the text", "make the logo smaller" → need drag-and-drop)
- Users wanting fine-tuned control (exact font sizes, precise colors → need property panel)
- Demand for multi-platform ad sizes (need batch generation with format variants)
- Pipeline quality validated as "good enough to post" by real users

---

## Risk Assessment

| Risk | Severity | Mitigation |
|------|----------|------------|
| Vercel timeout (25-30s pipeline) | High | `maxDuration: 55`, Vercel Pro plan, optimize shared steps |
| `original_prompt` NOT NULL constraint | High | Quick pipeline MUST explicitly set this field on INSERT |
| `status` CHECK missing 'completed' | High | Use `'generated'` status (already in CHECK) or add migration |
| Meta API rate limits during launch | Low | Sequential calls ~200ms each, total ~2-3s for 4 ads |
| LLM rate limits in batch generation | Medium | Use `generateTextWithFallback` (model router) instead of direct `generateText` |
| Image quality variance across angles | Medium | Share hero image + brand colors, only diverge concept/copy/layout |
| Facebook Page ID migration | Medium | Graceful fallback — generate/edit works, push blocked until page connected |
| `maxSteps: 1` limits agentic behavior | Medium | Orchestrated tools (launch_ads does everything in one call) |
| Behind-product text edits | Low | System prompt explains limitation; full regen available as fallback |
| SVG text rendering quality | Low | Acceptable for MVP, V1 fixes with browser-based rendering |

---

## Transition to V1

When ready, the migration path is:

1. Add `buildAdDocument()` that converts existing `pipeline_data` to Ad Document JSON
2. Modify quick pipeline to output base image (no text) + Ad Document instead of flat PNG
3. Build Fabric.js editor that renders the Ad Document
4. Replace `edit_ad_text` implementation from "server re-composite" to "modify Ad Document JSON" (keep same tool interface)
5. `swap_product` stays server-side (still needs image processing)
6. Add Fabric.js export-to-PNG for final output
7. Add multi-format batch generation (1:1, 4:5, 9:16 from one Ad Document)

The tool names, chat flow, and user experience stay the same. Only the rendering and editing layer changes. Users won't notice the transition — their ads will just look better (browser typography) and edit faster (instant text changes).
