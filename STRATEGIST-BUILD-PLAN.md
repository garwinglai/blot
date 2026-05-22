# Strategist Architecture Build Plan

**Status:** Draft, pre-build
**Created:** 2026-05-21
**Author:** Design session with Garwing
**Memory references:** see `/.claude/projects/.../memory/` — [continuous-monitoring-analyzer], [layered-llm-architecture], [threshold-cascade], [compliance-policy-pattern], [brand-context-feedstock], [ad-outcomes-layer], [creative-editor-architecture], [reviews-hybrid-storage], [no-invented-scores]

## Scope

Build out the analyzer + creative editor + threshold/compliance systems that let Blot function as a continuous-monitoring strategist rather than a one-shot plan generator. Implements decisions from the 2026-05-21 design session.

**What this plan covers:**
- Foundation tables for per-ad outcomes + cohort vision caching + reviews + brand feedstock
- Compliance policy playbook (sourced from Meta)
- Threshold generator service (cascade pattern)
- Cohort vision pass (LLM-driven distinctness + compliance + quality checks)
- New 3-column creative editor (replaces existing CreativesTab) + placement preview tabs
- Save-to-assets pattern for AI-generated images
- Launch Review pre-launch gates
- 9-pass continuous analyzer
- BrandKit panel updates for feedstock fields
- Synthetic eval suite for regression testing

**Explicitly NOT in scope** (deferred):
- Image generation via Fal (outpainting, compositing, text overlay)
- CAPI implementation / detailed recommendation flow
- Brand consistency vision check
- 3rd-party reviews app integration (Judge.me, Yotpo, Stamped, Loox)
- Cross-conversation creative reference search
- Multi-product portfolio analysis
- Production calibration loop (until data accumulates, ~3 months post-launch)
- Pre-Blot Meta history pulling
- Meta Catalog connection for ASC
- Brand-level learning aggregation as a materialized table (computed view if needed)
- Multi-language compliance (English Meta policies only for v1)
- Video creative vision pass (static-first; video gets basic treatment in v1)
- Pre-emptive library-wide compliance flagging (only on cohort selection)

**Sequencing principle:** dependencies first (foundation tables, compliance playbook research), services in middle, UI last. Each phase has clear acceptance criteria. User reviews each phase before next begins.

## Critical path

```
Phase 1 (foundation tables) ──┬──→ Phase 3 (threshold generator) ──┬──→ Phase 7 (analyzer)
                              ├──→ Phase 4 (cohort vision pass) ───┤
                              ├──→ Phase 8 (BrandKit UI fields)     │
                              │                                      │
Phase 2 (compliance policy) ──┘──────────────────────────────────────┤
                                                                      │
Phase 5A (placement preview components) ──┐                          │
Phase 5B (cohort state machine) ──────────┤                          │
Phase 5C-E (editor layout + save + picker)┼──→ Phase 6 (Launch Review)
                                          │
Phase 9 (eval suite) ─────────────────────┴─→ Phase 10 (integration)
```

**Parallelizable:** Phase 1 + Phase 2 + Phase 5A can run concurrently (different files, no shared state). Phase 8 (BrandKit UI) can start once Phase 1 lands.

**Estimated total scope:** 4-6 weeks for solo-dev, depending on iteration cycles per phase.

---

## Phase 1 — Foundation Tables

**Goal:** Land all new database tables and column additions. Set up writer services. Make schema available so later phases can target it.

### Deliverables

- Migration: `ad_outcomes` table (per-ad granular verdict capture)
- Migration: `cohort_vision_cache` table (vision pass results)
- Migration: `product_reviews` table + `products.review_summary` JSONB column
- Migration: branding column additions (`pain_points`, `use_cases`, `brand_story`, `positioning_notes`, `restricted_topics`, `brand_voice_examples`)
- Migration: `campaign_thresholds` table (versioned threshold storage, referenced by ad_outcomes via threshold_set_id)
- Bucket utility: `src/lib/ai/agents/strategist/bucketing.js` — shared core dimensions + `canonicalBucketForOutcomes()` function
- Writer service: `src/services/analysis/writeAdOutcome.js`
- Hook: `src/hooks/useProductReviews.js` (read + sync trigger)
- API route: `src/app/api/product-reviews/[productId]/route.js` (GET + POST sync)
- Update: `src/services/analysis/buildCampaignContext.js` — optionally include recent ad_outcomes in `[CAMPAIGN CONTEXT]`
- Tests for each migration + writer service + bucketing util

### Files to create

```
supabase/migrations/
  20260522_create_ad_outcomes.sql
  20260522_create_cohort_vision_cache.sql
  20260522_create_product_reviews.sql
  20260522_extend_branding_feedstock.sql
  20260522_create_campaign_thresholds.sql

src/lib/ai/agents/strategist/
  bucketing.js                       (shared core dimensions + canonicalBucketForOutcomes)
  __tests__/bucketing.test.js

src/services/analysis/
  writeAdOutcome.js
  __tests__/writeAdOutcome.test.js

src/hooks/
  useProductReviews.js
  __tests__/useProductReviews.test.js

src/app/api/product-reviews/[productId]/
  route.js
  __tests__/route.test.js
```

### Files to modify

```
src/services/analysis/buildCampaignContext.js — add ad_outcomes pull (last 7 days)
src/hooks/brand/useBrandKit.js — add new field accessors
```

### Schemas (locked at build time)

**ad_outcomes:**
```sql
CREATE TABLE ad_outcomes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ad_id UUID REFERENCES generated_ads(id) ON DELETE CASCADE,
  campaign_id TEXT,
  plan_id UUID REFERENCES campaign_plans(id),
  user_id UUID REFERENCES auth.users(id),
  bucket_key TEXT NOT NULL,
  verdict TEXT CHECK (verdict IN ('scaled','killed','inconclusive','still_running','fading')),
  verdict_at TIMESTAMPTZ,
  trigger_fired TEXT,
  metrics_at_verdict JSONB,
  threshold_at_verdict JSONB,            -- snapshot of thresholds active at verdict
  threshold_set_id UUID REFERENCES campaign_thresholds(id),  -- pointer to specific version
  user_approved BOOLEAN,
  user_modified JSONB,
  outcome_observed JSONB,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX idx_ad_outcomes_bucket ON ad_outcomes(bucket_key, verdict);
CREATE INDEX idx_ad_outcomes_campaign ON ad_outcomes(campaign_id);
```

**campaign_thresholds:**
```sql
CREATE TABLE campaign_thresholds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id UUID REFERENCES campaign_plans(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id),
  bucket_key TEXT NOT NULL,
  generated_at TIMESTAMPTZ DEFAULT now(),
  generated_by TEXT CHECK (generated_by IN ('llm','learnings','cache','research','fallback')),
  llm_confidence NUMERIC,
  llm_reasoning TEXT,
  thresholds JSONB,                       -- { fatigue_frequency: {low,mid,high,sources,...}, kill_spend_multiplier: {...}, ... }
  parent_threshold_id UUID REFERENCES campaign_thresholds(id),
  is_current BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Only one current threshold set per plan (partial unique index)
CREATE UNIQUE INDEX idx_campaign_thresholds_current
  ON campaign_thresholds(plan_id) WHERE is_current = true;
CREATE INDEX idx_campaign_thresholds_bucket
  ON campaign_thresholds(bucket_key, generated_at DESC);
```

**bucketing.js shape** (the bucket function for ad_outcomes + thresholds — separate from funnelEstimator):

```javascript
// Shared core (don't drift between buckets):
function coreBucketDimensions({ product, intent }) {
  return { industry, product_type, price_tier, audience_role, geo_tier };
}

// ad_outcomes / thresholds bucket — adds budget + objective + optimization_event
function canonicalBucketForOutcomes({ product, intent }) {
  return {
    ...coreBucketDimensions({ product, intent }),
    budget_tier,
    optimization_event,
    objective,
  };
}
// → JSON.stringify + sha256 → bucket_key string
```

funnelEstimator's `canonicalBucket()` in `funnelEstimateCache.js` stays untouched. Different use case = different dimensions.

**cohort_vision_cache:**
```sql
CREATE TABLE cohort_vision_cache (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id UUID REFERENCES campaign_plans(id) ON DELETE CASCADE,
  cache_key TEXT NOT NULL,
  result JSONB,
  model TEXT,
  cached_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(plan_id, cache_key)
);
```

**product_reviews:**
```sql
CREATE TABLE product_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID REFERENCES products(id) ON DELETE CASCADE,
  source TEXT NOT NULL,
  source_review_id TEXT,
  rating INTEGER CHECK (rating BETWEEN 1 AND 5),
  body TEXT,
  reviewer_name TEXT,
  reviewer_verified BOOLEAN,
  created_at TIMESTAMPTZ,
  synced_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(product_id, source, source_review_id)
);
ALTER TABLE products ADD COLUMN review_summary JSONB;
```

**branding extensions:**
```sql
ALTER TABLE branding ADD COLUMN pain_points JSONB DEFAULT '[]'::jsonb;
ALTER TABLE branding ADD COLUMN use_cases JSONB DEFAULT '[]'::jsonb;
ALTER TABLE branding ADD COLUMN brand_story TEXT;
ALTER TABLE branding ADD COLUMN positioning_notes TEXT;
ALTER TABLE branding ADD COLUMN restricted_topics JSONB DEFAULT '[]'::jsonb;
ALTER TABLE branding ADD COLUMN brand_voice_examples TEXT[] DEFAULT '{}'::text[];
```

### Acceptance criteria

- [ ] All migrations run cleanly on a fresh database
- [ ] RLS policies set for ad_outcomes (user-scoped) and cohort_vision_cache (plan-owner-scoped)
- [ ] writeAdOutcome service writes correctly given a sample input
- [ ] useProductReviews hook fetches + caches via SWR
- [ ] buildCampaignContext still works (no regression) and optionally includes ad_outcomes when present
- [ ] Tests cover happy path + edge cases (null fields, bucket_key generation)

### Dependencies

- **Upstream:** None
- **Downstream:** Phases 3, 4, 5, 7, 8

### Risks

| Risk | Mitigation |
|---|---|
| ad_outcomes schema needs adjustment after real data | Versioned via migration; can add columns later |
| bucket_key generation logic — needs to match funnelEstimator's canonical bucket | Reuse `canonicalBucket()` from funnelEstimateCache.js |
| review_summary JSONB shape may need iteration | Use loose JSONB shape; tighten via versioned changes |

### Decisions to lock at build

- `bucket_key` generation — new `canonicalBucketForOutcomes()` function (NOT the funnelEstimator function). Shared core dimensions extracted into `coreBucketDimensions()`; ad_outcomes/threshold bucket adds budget_tier, optimization_event, objective. 7 dimensions total.
- cohort_vision_cache TTL — no TTL; invalidate on asset_set hash change only
- review_summary JSONB shape — `{ avg_rating, count, distribution: {5..1}, top_praise_themes[], top_complaint_themes[], last_synced_at }`
- campaign_thresholds versioning — partial unique index ensures one `is_current = true` per plan; regeneration creates new row with `parent_threshold_id` lineage
- RLS — user-scoped read/write + service role bypass (same pattern as product_learnings)

---

## Phase 2 — Compliance Policy Research + Playbook Draft

**Goal:** Research Meta's published compliance policies and produce a cited, structured rulebook before any compliance UI uses it.

**Can run in parallel with Phase 1.**

### Deliverables

- Sourced research notes on Meta's restricted content categories
- `playbooks/compliancePolicy.js` with structured rules + citations + verification dates
- Mapping integration with existing `industriesMeta` SAC categories
- Maintenance documentation for quarterly reviews

### Files to create

```
playbooks/
  compliancePolicy.js
  __tests__/compliancePolicy.test.js

docs/
  COMPLIANCE_MAINTENANCE.md  (quarterly review checklist)
```

### Structure of compliancePolicy.js

```javascript
export const COMPLIANCE_POLICIES = [
  {
    id: 'before_after_health_beauty',
    applies_to_sac: ['health_wellness', 'beauty'],
    applies_to_industry: ['skincare', 'fitness', 'supplements', 'weight_management'],
    restricted_visuals: ['before_after_comparison', 'transformation_grid', 'body_weight_imagery'],
    policy_title: "Meta's Health & Wellness Imagery Restrictions",
    policy_url: 'https://www.facebook.com/business/help/...',
    last_verified: '2026-05-22',
    severity: 'critical',  // ad will be rejected
    example_violation: 'Side-by-side before/after weight-loss photo',
    example_compliant: 'Single product shot with results stated in caption text',
  },
  // ... 15-25 rules covering major SAC categories
];

export function rulesForIndustry(industryLabel, sacCategories) { ... }
export function findApplicableRules({ industry, sac }) { ... }
```

### Categories to cover (minimum for v1)

- Health & Wellness (skincare, supplements, fitness, weight management)
- Financial Services (loans, crypto, investing)
- Housing
- Employment
- Personal Attributes (age targeting language, identity)
- Social Issues (political, advocacy)
- Beauty/Cosmetic claims
- Alcohol
- Dating
- Text-in-image (post 20% rule deprecation — still affects performance)

### Acceptance criteria

- [ ] Minimum 15 rules covering the categories above
- [ ] Each rule has policy URL + verification date
- [ ] Each rule has example_violation + example_compliant
- [ ] Severity tier (critical vs warning) per rule
- [ ] `findApplicableRules()` correctly filters by industry + SAC
- [ ] Tests verify schema integrity + filtering logic
- [ ] Maintenance doc explains quarterly review process

### Dependencies

- **Upstream:** None (independent research)
- **Downstream:** Phase 4 (vision pass uses it), Phase 6 (Launch Review uses it)

### Risks

| Risk | Mitigation |
|---|---|
| Meta's policy URLs change | Snapshot policy text in rule; rely on text + verification date, not URL freshness |
| Some rules don't translate cleanly to visual patterns | Mark as "copy-only" rule; surfaced at copy review, not vision pass |
| Initial research misses categories | Quarterly review process; community feedback channel |

### Build-time research approach

1. Read Meta's Business Help Center Advertising Policies sections systematically
2. For each restricted category, identify visual + textual patterns
3. Cross-reference industry-specific policies
4. Test against known examples (rejected ads where possible)
5. Draft rule, get review, iterate

---

## Phase 3 — Threshold Generator Service

**Goal:** Build the generic threshold cascade pattern. Modeled on `funnelEstimator.js`.

### Deliverables

- `src/lib/ai/agents/strategist/thresholdGenerator.js`
- Bucket-aware caching (extends funnelEstimateCache pattern)
- Seasonal cache invalidation logic
- LLM prompt for threshold generation
- Tests covering all cascade tiers

### Files to create

```
src/lib/ai/agents/strategist/
  thresholdGenerator.js
  thresholdGeneratorCache.js
  thresholdGeneratorPrompt.js
  __tests__/thresholdGenerator.test.js
```

### Files to modify

```
src/lib/ai/agents/strategist/funnelEstimateCache.js — extract shared cache utilities if needed
(campaign_thresholds table already exists from Phase 1 — generator writes to it)
```

### Input / Output

Input shape:
```javascript
{
  campaign_context: {
    industry, product_type, price_tier, objective, optimization_event,
    audience_role, budget_tier, geo_tier
  },
  triggers_needed: ['fatigue_frequency', 'kill_spend_multiplier', 'scale_roas_floor', ...]
}
```

Output shape (per trigger):
```javascript
{
  fatigue_frequency: {
    low: 3.5, mid: 4.0, high: 4.5,
    confidence: 'moderate',
    sources: [{ name: 'Foxwell 2025', year: 2025, note: '...' }],
    reasoning: '...',
    fallback_tier: 'llm'  // 'learnings' | 'cache' | 'llm' | 'research'
  },
  // ... per trigger
}
```

### Cascade implementation

```
1. Check learnings tier (ad_outcomes WHERE bucket_key matches, GROUP BY trigger)
   - If ≥5 samples: compute empirical ranges, use them
2. Check cache (cohort_vision_cache pattern, season-aware)
   - If hit + same season: use cached
3. LLM call (Claude Sonnet, cited sources required)
4. LLM research call (web search via Anthropic tools) on decline
5. Return decline with "AI temporarily unavailable" message
```

### Acceptance criteria

- [ ] Returns ranges with low/mid/high/confidence/sources for each requested trigger
- [ ] Sources cited for every threshold (2024+ years)
- [ ] Cache hit on identical bucket + same season
- [ ] Cache miss on season boundary cross
- [ ] Learnings tier returns empty for v1 (no data); falls through cleanly
- [ ] Decline gracefully if LLM unavailable
- [ ] Tests cover all cascade tiers

### Dependencies

- **Upstream:** Phase 1 (ad_outcomes table, even if empty)
- **Downstream:** Phase 7 (analyzer reads thresholds)

### Risks

| Risk | Mitigation |
|---|---|
| LLM threshold generation produces inconsistent ranges | Validation rules (sort low/mid/high, widen narrow bands) modeled on funnelEstimator |
| Bucket dimensionality too coarse → all campaigns get same thresholds | Test against varied campaign profiles; refine bucket if needed |
| Seasonal boundary edge cases (start of Q4) | Tests for boundary days |

### Decisions to lock at build

- Bucket dimensions for thresholds — **7 dimensions** via `canonicalBucketForOutcomes()` (industry × product_type × price_tier × audience_role × geo_tier × budget_tier × optimization_event × objective). Function lives in `bucketing.js` from Phase 1.
- Storage location — **separate `campaign_thresholds` table** (created in Phase 1) with `is_current` flag + `parent_threshold_id` lineage. Enables history queries + ad_outcomes referencing specific versions.
- Regeneration flow — at intervention moments: compute new thresholds → mark old row `is_current=false` → insert new row with `parent_threshold_id` pointing to predecessor.
- Seasonal window definitions — already documented in memory; codify in shared util.

---

## Phase 4 — Cohort Vision Pass Service

**Goal:** Build the single LLM vision call that analyzes a cohort's assets for distinctness, quality, and compliance.

### Deliverables

- `src/services/analysis/runCohortVisionPass.js`
- Zod schema for vision pass output
- System prompt with compliance policy injection
- Caching by asset-set hash via `cohort_vision_cache` table
- Tests with fixture cohorts

### Files to create

```
src/services/analysis/
  runCohortVisionPass.js
  cohortVisionSchema.js   (Zod schema)
  __tests__/runCohortVisionPass.test.js

src/lib/ai/agents/strategist/
  cohortVisionPrompt.js   (system prompt)
```

### Vision pass output schema

```javascript
{
  cohort_distinctness: 'distinct' | 'partially_redundant' | 'highly_redundant',
  redundant_groups: [{ asset_ids: [], reason: '' }],
  shot_types_present: ['studio', 'lifestyle', ...],
  shot_types_missing: ['ugc', 'detail', ...],
  quality_flags: [{ asset_id, issue, detail }],
  compliance_flags: [{ asset_id, policy_id, severity, detail }],
  recommendations: [{ type, detail }]
}
```

### LLM call configuration

- Model: Claude Sonnet 4.6 (vision)
- Input: image URLs (multiple) + system prompt with relevant compliance policies + cohort metadata (industry, products)
- Output: structured JSON per schema
- Approximate cost: $0.012 per 4-asset cohort

### Caching strategy

```javascript
cache_key = sha256(sortedAssetIds.join(','))

onRead(plan_id):
  current_key = compute(current_asset_ids)
  if cached.cache_key === current_key: return cached.result
  else: invalidate, run fresh

onAssetChange(plan_id):
  // cache automatically invalidates on read with different key
  // no explicit invalidation needed
```

### Acceptance criteria

- [ ] Returns structured output matching schema for sample cohorts
- [ ] Cache hit on identical asset_ids
- [ ] Cache invalidates on asset_id change
- [ ] Compliance flags reference compliancePolicy.js policy IDs
- [ ] Quality flags include resolution_score from assets table
- [ ] Tests cover: distinct cohort, redundant cohort, quality issues, compliance issues
- [ ] Cost confirmed within expected range

### Dependencies

- **Upstream:** Phase 1 (cohort_vision_cache table)
- **Upstream:** Phase 2 (compliancePolicy.js for context injection)
- **Downstream:** Phase 5 (creative editor surfaces findings)

### Risks

| Risk | Mitigation |
|---|---|
| Vision pass output inconsistency | Tight Zod schema + validation rules |
| Compliance detection accuracy | Eval against known violations during Phase 9 |
| Cost overrun if cache invalidates too often | Monitor cache hit rate; tune if needed |
| Video assets (vs images) — different analysis needs | v1: still images only; flag video assets in cohort as "manual review" |

---

## Phase 5 — Creative Editor UI

**Biggest phase. Broken into 5 sub-phases for safer iteration.**

**Goal:** Replace existing CreativesTab implementation with the new 3-column editor + placement preview tabs.

### Sub-phase 5A — Placement Preview Components

Build the three preview components in isolation first. Visual iteration before integration.

#### Deliverables
- `FeedAdPreview.jsx` — 1:1 or 4:5 layout with primary text, headline, CTA
- `StoriesAdPreview.jsx` — 9:16 with Stories UI overlays
- `ReelsAdPreview.jsx` — 9:16 with Reels UI overlays
- Storybook-like preview page (`/app/(platform)/design-preview/creative-previews/`)

#### Files to create

```
src/components/features/ads/AdCampaign/CampaignDetailPage/CreativesTab/PlacementPreviews/
  FeedAdPreview.jsx
  StoriesAdPreview.jsx
  ReelsAdPreview.jsx
  index.js
  __tests__/PlacementPreviews.test.jsx

src/app/(platform)/design-preview/creative-previews/
  page.jsx  (visual testing page)
```

#### Acceptance criteria

- [ ] Each component renders with sample data (asset URL, copy variants, CTA)
- [ ] Approximates Meta UI visual style (font sizes, padding, overlays)
- [ ] Empty state when no asset of correct aspect ratio
- [ ] Mobile-first dimensions (viewport behaviors)
- [ ] Visual review checkpoint with user before moving to 5B

### Sub-phase 5B — Cohort State Machine

#### Deliverables
- `creative_cohort_drafts` table (or JSONB on plan — decision below)
- `useCohortDraft.js` hook for state management
- Chat ↔ wizard sync logic

#### Files to create

```
supabase/migrations/[date]_create_creative_cohort_drafts.sql

src/hooks/cohort/
  useCohortDraft.js
  __tests__/useCohortDraft.test.js
```

#### Schema (locked at build time)

Decision: separate `creative_cohort_drafts` table (not JSONB on plan). Reasons: cleaner queries, durable across sessions, supports multiple drafts per plan in future.

```sql
CREATE TABLE creative_cohort_drafts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id UUID REFERENCES campaign_plans(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id),
  creatives JSONB,  -- array of ad records
  locked_state JSONB,  -- per-ad bitmask of which rows are locked
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);
```

`creatives` JSONB shape per ad:
```javascript
{
  ad_index: 0,
  ad_set_role: 'cold' | 'retargeting',
  angle: { label, framework, awareness_level },
  hook: 'string',
  asset_id: 'uuid',
  cta: 'SHOP_NOW',
  copy: {
    primary_texts: [{ text, length }],
    headlines: [{ text, length }],
    descriptions: [{ text, length }]
  },
  status: 'empty' | 'in_progress' | 'complete'
}
```

#### Acceptance criteria

- [ ] State persists across reload
- [ ] Two-way sync: chat updates wizard, manual wizard edits trigger chat echo
- [ ] Lock state correctly enforced (Blot respects locks unless user asks to unlock)
- [ ] Tests cover: create draft, update single row, lock/unlock, complete

### Sub-phase 5C — Editor Layout

#### Deliverables
- New 3-column CreativesTab implementation
- PlanBriefV5 mode-switch logic
- Replace existing CreativesTab (preserve underlying useCreatives + assign/unassign logic)

#### Files to create

```
src/components/features/ads/AdCampaign/CampaignDetailPage/CreativesTab/CohortEditor/
  CohortEditor.jsx             (main 3-column container)
  AdNavColumn.jsx              (left column)
  TodolistColumn.jsx           (center column)
  PlacementPreviewColumn.jsx   (right column, wraps the previews from 5A)
  TodolistRow/                 (Angle, Hook, Asset, CTA, Copy row components)
    AngleRow.jsx
    HookRow.jsx
    AssetRow.jsx
    CtaRow.jsx
    CopyRow.jsx
    CopyExpansion.jsx          (sub-view for editing variants)
  index.js
  __tests__/CohortEditor.test.jsx
```

#### Files to modify

```
src/components/features/ads/AdCampaign/CampaignDetailPage/CreativesTab/CreativesTab.jsx
  — replace existing 4-column grid with CohortEditor

src/components/features/ads/AdCampaign/CampaignDetailPage/CampaignDetailContent.jsx
  — refine mode-switch: draft → plan view; approved → creative editor; pushed → plan + monitoring
```

#### Acceptance criteria

- [ ] 3-column layout renders on desktop (≥1280px)
- [ ] Left nav shows ads grouped by ad set when >1 ad set
- [ ] Center todolist shows 5 rows per ad with state indicators
- [ ] Right column shows placement previews from 5A
- [ ] Lock state visible (checkmarks)
- [ ] Click any ad in nav → switches active ad
- [ ] Inline action buttons work (Pick from library, Upload, Generate variants, Select CTA)
- [ ] Mobile-responsive: ≤1280px stacks asset on top of content

### Sub-phase 5D — Save-to-Assets Pattern

#### Deliverables
- `chat_messages.metadata.generated_images` envelope structure
- Save button on AI-generated images in chat
- "Auto-saved" tag on upload-via-chat assets
- Asset library integration (saved images appear in library)

#### Files to create

```
src/components/features/chat/GeneratedImageCard/
  GeneratedImageCard.jsx        (renders generated image with save button)
  SavedIndicator.jsx
  index.js
  __tests__/GeneratedImageCard.test.jsx
```

#### Files to modify

```
src/components/features/chat/ChatMessage/ChatMessage.jsx
  — render GeneratedImageCard when metadata.generated_images present

src/lib/ai/tools/  (whichever tools generate images, e.g., bg removal)
  — emit standardized metadata.generated_images envelope

src/hooks/brand/useAssets.js
  — handle save mutation
```

#### Metadata envelope (locked)

```javascript
chat_messages.metadata.generated_images = [
  {
    id: 'generation_uuid',
    url: 'storage_url',
    derivation_type: 'bg_removed' | 'item_removed' | ...,
    source_asset_id: 'parent_asset_uuid' | null,
    saved_to_asset_id: 'asset_uuid' | null,  // populated on save
    generated_at: 'ISO_timestamp'
  }
]
```

#### Acceptance criteria

- [ ] Save button visible on every generated image in chat
- [ ] Click save → creates asset row + populates `saved_to_asset_id`
- [ ] Save button state changes to "Saved" after action
- [ ] Saved state durable across reload (reads `saved_to_asset_id`)
- [ ] Uploads in chat auto-save with "Auto-saved" tag
- [ ] Blot can reference saved asset_id in subsequent turns (cohort assignment)

### Sub-phase 5E — Asset Picker UI

#### Deliverables
- `#` mention picker in chat input
- Click-based asset picker on Asset todolist row
- Inline upload action

#### Files to create

```
src/components/features/chat/AssetMention/
  AssetMentionPicker.jsx
  index.js

src/components/features/ads/AdCampaign/CampaignDetailPage/CreativesTab/CohortEditor/AssetPicker/
  AssetPickerModal.jsx
  AssetPickerGrid.jsx
  index.js
```

#### Acceptance criteria

- [ ] Typing `#` in chat opens asset picker (debounced search)
- [ ] Selecting asset injects reference token into chat message
- [ ] Click "Pick from library" on Asset row → opens AssetPickerModal
- [ ] Filtering by tag / aspect ratio / recent works
- [ ] Selected asset populates the row + thumbnail

### Phase 5 overall dependencies

- **Upstream:** Phase 1 (cohort_vision_cache + ad_outcomes tables)
- **Upstream:** Phase 4 (vision pass — for warnings displayed in editor)
- **Internal:** 5A → 5B → 5C → 5D → 5E (some gating between sub-phases)
- **Downstream:** Phase 6 (Launch Review reads cohort state)

### Phase 5 risks

| Risk | Mitigation |
|---|---|
| Visual fidelity of placement previews | Build 5A first in isolation; visual review checkpoint |
| Chat ↔ wizard sync complexity | Tests for sync edge cases; clear ownership rules (single source of truth: cohort_draft) |
| Replacing existing CreativesTab without breaking flows | Behind a feature flag during transition; preserve hook interfaces |
| Mobile responsiveness of 3-column | Stack layout at <1280px; tested at common viewport sizes |
| Asset picker performance with large libraries | Pagination + search + recent-first ordering |

---

## Phase 6 — Launch Review Extensions

**Goal:** Add pre-launch gates and recap surfaces to LaunchReviewView.

### Deliverables

- New pre-launch checks: Meta account connected, Facebook page selected, funding source, placement coverage warning, compliance recap
- Visual treatment for gates vs warnings
- Wiring to existing approve-creatives + push flows

### Files to create

```
src/components/features/ads/AdCampaign/CampaignDetailPage/LaunchReviewView/
  PreLaunchGates/
    MetaAccountGate.jsx
    FacebookPageGate.jsx
    FundingSourceGate.jsx
    PlacementCoverageWarning.jsx
    ComplianceRecapWarning.jsx
    index.js

src/services/meta/checks/
  checkMetaAccountConnected.js
  checkFacebookPageSelected.js
  checkFundingSource.js
```

### Files to modify

```
src/components/features/ads/AdCampaign/CampaignDetailPage/LaunchReviewView/LaunchReviewView.jsx
  — add PreLaunchGates section
  — wire gate status to launch button enablement

src/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/WizardFooter.jsx
  — disable "Launch to Meta" when hard-block gates fail
```

### Gate behavior matrix

| Check | Type | Behavior |
|---|---|---|
| Meta ad account connected | Hard gate | Launch button disabled, CTA: "Connect Meta account" → opens settings |
| Facebook page selected | Hard gate | Launch disabled, CTA: "Select page" → opens settings |
| Funding source | Hard gate | Launch disabled, CTA: "Configure billing in Meta Ads Manager" |
| Placement coverage | Soft warning | Launch enabled with override; copy: "Missing 9:16 — ~60% inventory unfilled" |
| Compliance recap | Soft warning (critical: stronger) | Launch enabled with override; cite policy IDs |

### Acceptance criteria

- [ ] Each gate detects state correctly (Meta API calls if needed)
- [ ] Hard gates disable launch button + show clear CTA
- [ ] Soft warnings displayed with severity + override option
- [ ] Compliance recap cites policy IDs from compliancePolicy.js
- [ ] Placement coverage warning shows specific aspect ratios missing
- [ ] No regression on existing audience/compliance ack flows

### Dependencies

- **Upstream:** Phase 2 (compliancePolicy.js for compliance recap)
- **Upstream:** Phase 5 (cohort state — read assets for placement coverage)
- **Upstream:** Existing Meta service wrappers (may need new check services)

### Risks

| Risk | Mitigation |
|---|---|
| Meta API check endpoints may not exist | Build new wrapper services as needed |
| Page check timing — when do we verify | Check on view-mount + manual refresh button |
| Gate UX feeling too restrictive | Use clear CTAs; per [No Hard Blocks], every gate has path forward |

---

## Phase 7 — Analyzer (9-Pass Diagnostic)

**Goal:** Build the continuous monitoring analyzer that runs daily and produces structured findings + recommendations.

### Deliverables

- Deterministic snapshot pipeline (Layer 1)
- LLM analyst service implementing 9 passes (Layer 2)
- Deterministic guardrails on LLM output (Layer 3)
- Daily cron job
- Intervention notification creation (Layer 4 — HITL surface)
- ad_outcomes writes when interventions fire

### Files to create

```
src/services/analysis/
  runCampaignSnapshot.js         (Layer 1 — deterministic metric assembly)
  runAnalysisPasses.js           (orchestrator)
  analysisPasses/
    pass0a_criticalSignals.js
    pass0b_stabilizationGate.js
    pass1_accountHealth.js
    pass2_signalQuality.js
    pass3_structureDelivery.js
    pass4_funnelWaterfall.js
    pass5_leakDiagnosis.js
    pass6_perAdDifferentiation.js
    pass7_audienceDiagnosis.js
    pass8_actionRecommendation.js
  runAnalystLlm.js               (Layer 2 — LLM synthesis)
  validateAnalystOutput.js       (Layer 3 — guardrails)

src/lib/ai/agents/strategist/
  analyzerSystemPrompt.js

src/app/api/cron/run-analyzer/
  route.js

supabase/migrations/[date]_create_pending_interventions.sql  (if needed)
```

### Pass structure (each pass)

```javascript
async function passN({ snapshot, plan, brandContext }) {
  return {
    pass_name: 'pass2_signalQuality',
    status: 'healthy' | 'flagged' | 'halt',
    findings: [{ severity, detail, evidence }],
    halt_downstream: boolean
  };
}
```

Orchestrator runs passes in order, halts on first `halt: true`, aggregates findings, sends to LLM for synthesis.

### LLM analyst layer

System prompt receives:
- Snapshot data (deterministic measurements)
- Pass findings (which passes flagged, which halted)
- Brand context (via assembleCampaignContext)
- Threshold values active (from Phase 3 threshold generator)

LLM produces:
- Diagnosis (one sentence)
- Recommended action (one — sequential triage)
- Confidence (0-100)
- Reasoning (cited from snapshot data)

### Confidence threshold for surfacing

- Confidence < 70%: silent (note in internal log, no user surface)
- Confidence 70-90%: silent for v1 (per "drop the 70-90% early signal tier" decision)
- Confidence ≥ 90%: surface as intervention notification

### Cron schedule

Daily run, ~3am user-local timezone (configurable). Per-campaign. Skip if campaign paused or pushed status.

### Acceptance criteria

- [ ] Each of 9 passes implemented + unit-tested
- [ ] Snapshot pipeline pulls correct metrics from campaign_funnel_daily, campaign_metrics_daily, etc.
- [ ] LLM analyst produces structured output with confidence
- [ ] Confidence ≥ 90% surfaces notification; below = silent
- [ ] ad_outcomes written when intervention triggers (regardless of user response)
- [ ] No auto-action — HITL on every recommendation
- [ ] Pass 0a critical signals bypass stabilization gate correctly
- [ ] Halt-downstream semantics work correctly (e.g., signal-quality issue blocks funnel analysis)
- [ ] Tests cover each pass independently + end-to-end orchestration

### Dependencies

- **Upstream:** Phase 1 (ad_outcomes table for writes)
- **Upstream:** Phase 3 (threshold generator for threshold lookups)
- **Upstream:** existing campaign_funnel_daily + metrics tables
- **Downstream:** Notifications system (already exists per memory)

### Risks

| Risk | Mitigation |
|---|---|
| Cron failures → missed interventions | Retry logic + monitoring + manual trigger route |
| Notification spam during initial tuning | Confidence threshold + per-day rate limit per campaign |
| Pass 0a critical signals false positives | Tight definitions + tests with known scenarios |
| LLM analyst hallucinating metrics | Layer 3 guardrails verify cited metrics exist in snapshot |
| Calibration drift over time | Production calibration loop (deferred to v1.5) + manual review weekly |

---

## Phase 8 — BrandKit Panel Updates

**Goal:** Add UI for new branding feedstock fields. Integrate auto-derive with existing Firecrawl pipeline.

### Deliverables

- New fields in BrandInfoTab: pain_points, use_cases, brand_story, positioning_notes, restricted_topics, brand_voice_examples
- Auto-derive on initial scrape (extend Firecrawl pipeline)
- Soft prompts when fields are sparse

### Files to create

```
src/components/features/brand/
  BrandFeedstockSection/
    BrandFeedstockSection.jsx
    PainPointsField.jsx          (chip input)
    UseCasesField.jsx            (chip input)
    BrandStoryField.jsx          (textarea)
    PositioningNotesField.jsx    (textarea, free-form)
    RestrictedTopicsField.jsx    (chip input with reasons)
    BrandVoiceExamplesField.jsx  (multi-line example sentences)
    index.js
```

### Files to modify

```
src/components/features/settings/BrandKitSection/BrandInfoTab.jsx
  — add BrandFeedstockSection

src/hooks/brand/useBrandKit.js
  — accessors + mutators for new fields

src/components/features/settings/BrandKitSection/useImportBrand.js
  — extend to populate new fields from Firecrawl scrape

src/services/firecrawl/
  — derive pain_points, use_cases, brand_story, positioning_notes from scraped content
```

### Acceptance criteria

- [ ] All 6 new fields visible + editable in BrandKitPanel
- [ ] Auto-derive populates fields on first scrape where possible
- [ ] Empty-state messaging: "Adding [field] helps Blot write better creative angles"
- [ ] Saves via existing brand_kit update pattern
- [ ] No regression on existing brand kit fields

### Dependencies

- **Upstream:** Phase 1 (branding column additions)

### Risks

| Risk | Mitigation |
|---|---|
| Auto-derive quality from Firecrawl | LLM call to extract from scraped content; tunable |
| User skips fields → LLM creative generic | Soft prompt during creative phase if fields sparse |
| Reviews not yet synced → pain_points empty | Acceptable; LLM uses what's available |

---

## Phase 9 — Eval Suite (Synthetic)

**Goal:** Build regression test infrastructure for LLM-driven decisions.

### Deliverables

- `evals/` directory at repo root
- 5-8 business profile fixtures
- Expected-shape definitions
- Deterministic checks
- LLM judges
- Runner CLI
- Output report format

### Files to create

```
evals/
  README.md
  profiles/
    skincare-dtc-50day.json
    b2b-saas-200day.json
    local-services-30day.json
    creator-product-100day.json
    luxury-ecom-500day.json
    supplements-restricted-niche.json
    high-aov-furniture.json
  expected-shapes/
    [matching profile names].expected.md
  runners/
    runPlanEval.js
    runCohortEval.js
    runAnalyzerEval.js
    runVisionPassEval.js
  checks/
    budgetMath.js
    compliance.js
    metaConstraints.js
    internalConsistency.js
    citationValidity.js
  judges/
    angleQualityJudge.js
    hookQualityJudge.js
    strategyCoherenceJudge.js
  package.json scripts (npm run eval, npm run eval:profile)
```

### Acceptance criteria

- [ ] `npm run eval` runs all profiles
- [ ] `npm run eval -- --profile skincare-dtc-50day` runs single profile
- [ ] Per-profile report with pass/fail per check + LLM judge scores
- [ ] Aggregate score + regression diff vs last run
- [ ] CI integration (optional for v1)

### Dependencies

- **Upstream:** Phases 3, 4, 7 (the systems being evaluated)

### Risks

| Risk | Mitigation |
|---|---|
| Eval design — what's "right" for a creative angle | Initial human review; calibrate over time |
| LLM judge reliability — judges have variance | Multi-judge consensus for important checks |
| Maintenance cost — fixtures need updating | Quarterly review aligned with compliance review |

---

## Phase 10 — Polish + Integration Testing

**Goal:** End-to-end testing, error handling polish, performance.

### Deliverables

- E2E test scenarios (plan creation → creative editor → launch → analyzer)
- Performance profiling (cohort vision pass latency, analyzer cron duration)
- Error handling polish (AI-down scenarios, network failures)
- Documentation updates

### Files to create / modify

Various touch-ups across the codebase; final integration tests; updated dev docs.

### Acceptance criteria

- [ ] E2E happy path works: intake → plan → creative editor → launch → analyzer cron → intervention surface
- [ ] Error paths gracefully degrade (AI down, Meta API down, pixel data gaps)
- [ ] No regression on existing v5 flows
- [ ] Performance acceptable (analyzer cron <5min/100 campaigns)

### Dependencies

- All prior phases

---

## Cross-cutting concerns

### Model registry confirmation

Verify in `src/lib/ai/core/modelRegistry.js`:
- Claude Sonnet 4.6 Vision is available in chat tier or vision tier
- Claude Opus 4.7 is available for high-effort synthesis tasks
- Fallback chains are defined

### Existing system integration

Risk: existing v5 flows (plan generation, intake) must not break. Mitigation:
- All new functionality additive where possible
- Feature flag for the new CreativesTab during 5C rollout
- Tests verify existing API contracts unchanged

### Cost monitoring

New LLM calls:
- Threshold generator per plan (~$0.05 per plan, cached aggressively)
- Cohort vision pass per cohort assignment (~$0.012 per cohort, cached on no-change)
- Analyzer LLM call per campaign per day (~$0.05 per day per campaign)

Estimate at 100 active campaigns: ~$15/day in new LLM spend. Trivial against ad spend.

### Data continuity

ad_outcomes table dormant for months but capture from day 1. Ensure write path is sound from Phase 1. Avoid retroactive backfill needs.

### Notification deduplication

Per-campaign rate limit on interventions (e.g., max 1 per day, max 1 active per type). Prevent spam during early calibration.

---

## Open questions

### Phase 1 — RESOLVED
- ✓ bucket_key: separate `canonicalBucketForOutcomes()`, not funnelEstimator's (different use case)
- ✓ RLS: user-scoped + service role bypass (mirrors product_learnings)

### Phase 2 — RESOLVED
- ✓ Initial coverage: all 10 SAC categories
- ✓ Source attribution: URL + verification date

### Phase 3 — RESOLVED
- ✓ Storage: separate `campaign_thresholds` table (created in Phase 1) with `is_current` + lineage
- ✓ Threshold dimensions: 7 bucket dimensions

### Phase 5 — RESOLVED
- ✓ Placement preview: React components (Meta's `ad_preview` API requires ad to exist on Meta first; not usable pre-launch)
- ✓ Direct replacement of CreativesTab (no feature flag)

### Phase 7 — DEFER (revisit at phase entry)
- [ ] Cron schedule: 3am user timezone, or UTC?
- [ ] Rate limit per campaign for interventions: 1/day or 1/3-days?

### Phase 9 — DEFER (revisit at phase entry)
- [ ] How many fixtures for v1: minimum 5 or aim for 8?
- [ ] LLM judge model: Sonnet (cheap) or Opus (more rigorous)?

---

## Estimated timeline (rough)

| Phase | Estimate | Parallelizable |
|---|---|---|
| 1 — Foundation tables | 3-4 days | Can parallel with 2 |
| 2 — Compliance policy research | 4-5 days | Can parallel with 1 |
| 3 — Threshold generator | 3-4 days | After Phase 1 |
| 4 — Cohort vision pass | 2-3 days | After Phase 2 |
| 5A — Placement previews | 3-4 days | Can start anytime, visual iteration |
| 5B — Cohort state machine | 2-3 days | After Phase 1 |
| 5C — Editor layout | 4-5 days | After 5A + 5B |
| 5D — Save-to-assets | 2-3 days | After 5C |
| 5E — Asset picker | 2-3 days | After 5C |
| 6 — Launch Review extensions | 2-3 days | After 5 |
| 7 — Analyzer (9-pass) | 7-10 days | After 1 + 3 |
| 8 — BrandKit UI | 2-3 days | After Phase 1 |
| 9 — Eval suite | 4-5 days | After 3 + 4 + 7 |
| 10 — Polish + E2E | 3-5 days | Last |

**Total: ~6-8 weeks of focused solo dev work**, with parallelization compressing some.

---

## Process

For each phase:
1. Pre-build: confirm decisions in "Open questions" section
2. Build: focused work on deliverables per acceptance criteria
3. Self-test: run tests, manual verification
4. Report: what was built, what surprised, what's next
5. User review: pushes back if needed
6. Iterate or move to next

**After each phase commit:** push to remote (per [proactive-push] memory).

---

## Next step

User reviews this plan. Resolves open questions per phase. Approves to proceed with Phase 1.

If approved, Phase 1 starts: foundation tables. Should take 3-4 days. Then Phase 2 (compliance research) can start in parallel.
