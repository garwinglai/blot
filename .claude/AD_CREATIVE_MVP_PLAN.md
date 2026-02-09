# Blot Ad Creative — MVP Plan

> Ship this first. ~1 week with Cursor. Chat-based ad creation with flat PNG output. No editor, no Fabric.js. Learn from real users, then build V1 (see `AD_CREATIVE_V1_PLAN.md`).

---

## What the MVP Delivers

User types in the home chat → Blot generates 2-3 on-brand static ad creatives → user picks one → edits via chat ("change the headline", "swap the product") → downloads the final PNG.

No canvas editor. No drag-and-drop. The chat IS the editing interface. Every edit produces a new image in ~3-10 seconds.

### User Flow

```
User: "Create an Instagram ad for my brand, summer promo 20% off"

Blot: Here are 3 options:
      [image 1] [image 2] [image 3]
      Pick the one you like and I can adjust it.

User: "I like #2 but change the headline to SUMMER GLOW"

Blot: Updated:
      [new image with "SUMMER GLOW"]

User: "Use my moisturizer product instead"

Blot: Swapped the product:
      [new image with moisturizer]

User: "Perfect, I'll use this one"

Blot: [download button]
```

### What We're Testing with the MVP

- Do users actually ask Blot to create ads from chat?
- Are the generated ads good enough that users would post them?
- What edits do users request most? (text changes? product swaps? color changes? layout changes?)
- Which brand types work well (product brands, service brands, promo-heavy)?
- How many edit rounds before users are satisfied?
- Do users want more control (signals for V1 editor), or are 1-2 edits enough?

---

## Architecture Decisions (V1-Compatible)

Every decision here is made so the MVP code can evolve into V1 without a rewrite.

### BrandKit: Unified schema shared by chat and pipeline

**Why:** The current codebase has two different brand data shapes — `data-context.js` builds a text string for chat, `fetchBrandKit()` in the generate route builds a structured object for the pipeline. The fields, table queries, and formats don't match. Both the MVP and V1 need consistent brand data.

**What we build:**
- `src/lib/brand/schema.js` — canonical BrandKit type definition (JSDoc)
- `src/lib/brand/buildBrandKit.js` — single function: Supabase → BrandKit object
- `src/lib/brand/formatBrandContext.js` — BrandKit → text string for system prompt injection
- `src/lib/brand/index.js` — barrel export

**V1 compatibility:** V1 uses the exact same BrandKit. No changes needed.

### Pipeline: Quick variant, full PNG output (including text)

**Why for MVP:** We keep the full pipeline output (flat PNG with text composited by Sharp). This is simpler than building an editor. Text rendering quality is "good enough" for MVP — we're testing product-market fit, not typography perfection.

**What we build:**
- `src/lib/ads/pipeline/quickPipeline.js` — abbreviated pipeline that skips quality checks
- Pipeline still uses Sharp for everything including text compositing
- Saves pipeline context (layout, copy, creative direction, asset URLs) to database for edits

**V1 compatibility:** V1 replaces the text rendering with browser-based rendering (Fabric.js). The pipeline decision-making steps (analyze, creative direction, layout, copy, hero, background) are identical. The only thing that changes is the output format: MVP outputs a flat PNG, V1 outputs an Ad Document JSON.

### Edit tools: Server-side re-composite

**Why for MVP:** Without a frontend editor, every edit requires re-running pipeline steps on the server. Slow (3-10 seconds per edit) but functional.

**What we build:**
- `edit_ad_text` tool — re-runs: copy update → typography → composite → return new PNG
- `swap_product` tool — re-runs: hero handling → composite → return new PNG
- `regenerate_ad` tool — re-runs full quick pipeline with modified params

**V1 compatibility:** V1 replaces `edit_ad_text` with instant client-side edits (modify Ad Document JSON). `swap_product` stays server-side in both MVP and V1 (it needs image processing). The tool names and interfaces stay the same — only the implementation changes.

### Saved pipeline context: Foundation for V1 editing

**Why:** Even in the MVP, we save the full pipeline context so edits can re-use previous decisions. In V1, this same data becomes the Ad Document.

**What we save to `generated_ads.pipeline_data`:**
```json
{
  "brandKitId": "...",
  "analysis": { ... },
  "creativeDirection": { ... },
  "layout": { ... },
  "copy": { "headline": {...}, "subhead": {...}, "cta": {...}, "promo": {...} },
  "typographyDecisions": { ... },
  "hero": { "type": "product", "image_url": "...", "needs_background_removal": false },
  "background": { "url": "...", "prompt": "..." },
  "elements": [...],
  "canvas": { "width": 1080, "height": 1080 },
  "baseImageUrl": null,
  "finalImageUrl": "https://...composited.png"
}
```

**V1 compatibility:** V1 adds `baseImageUrl` (composite without text) and converts the rest into an Ad Document with editable layers. The saved data has everything needed for that conversion.

---

## Implementation: Day-by-Day

### Day 1: BrandKit Schema + Quick Pipeline

#### Morning: BrandKit

Create `src/lib/brand/schema.js`:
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

Create `src/lib/brand/buildBrandKit.js`:
- Query `business_profiles` + `branding` + `assets` tables
- Normalize color formats (handle both flat array and grouped primary/secondary)
- Generate signed URLs for assets
- Return null if no brand kit exists

Create `src/lib/brand/formatBrandContext.js`:
- Takes BrandKit object → returns text string for system prompt
- Same content as current `fetchBrandContext()` but from structured data

Update consumers:
- `src/services/data-context.js` → use `buildBrandKit()` + `formatBrandContext()`
- `src/app/api/ads/generate/route.js` → use `buildBrandKit()` (delete inline `fetchBrandKit()`)

**Test:** Run existing pipeline with new BrandKit. Output should be identical to before.

#### Afternoon: Quick Pipeline

Create `src/lib/ads/pipeline/quickPipeline.js`:

Steps included (from existing pipeline):
1. `analyzeRequest` (from `analyze.js`)
2. `generateCreativeDirection` (from `creativeDirection.js`)
3. `designLayout` (from `layoutDesign.js`)
4. `generateCopy` (from `copyGeneration.js`)
5. `handleHero` (from `heroHandling.js`)
6. `generateBackground` + `generateElements` (parallel, from existing)
7. `generateTypographyDecisionsStep` (from `typography.js`)
8. `compositeAd` (from `composite.js` — full composite including text)
9. `mergeTypographyStep` (from `typography.js`)
10. `saveComposite` (save final PNG)

Steps removed:
- All 4 quality check steps (pre-composite, post-composite, typography, final)
- Color grading step
- Retry logic for quality failures

Additional behavior:
- Save pipeline context to `generated_ads.pipeline_data` (see schema above)
- Return: `{ id, image_url, pipeline_data, duration_ms }`
- Target: 15-20 seconds

**Test:** Run quick pipeline via test script. Compare output to full pipeline. Should be ~90% quality in ~40% time. Check all 3 brand archetypes if test brands are set up.

---

### Day 2: Variations + Chat Tool

#### Morning: Variations

Modify `quickPipeline.js` to support `variationCount` param:

1. Run `analyzeRequest` once (shared across all variations)
2. For each variation, run `generateCreativeDirection` with different seeds/constraints:
   - Variation A: original (no modification)
   - Variation B: force different `design_approach` (if A got "minimal", B gets "bold")
   - Variation C: force different `concept_type` (if A got "benefit-focused", C gets "promo-centric")
3. For each variation, run remaining steps in parallel branches
4. Return array of results: `[{ id, image_url, pipeline_data }, ...]`

Implementation detail: modify the creative direction prompt to accept an `override` parameter that forces a specific approach. The analysis stays the same — only creative direction diverges.

**Test:** Generate 3 variations for one brand. Verify they're visually distinct but all on-brand. Measure wall-clock time — should be ~25-30 seconds total (parallel execution).

#### Afternoon: Chat Tool

Add `generate_ad_creative` to `src/lib/ai/tools/blotCampaignTools.js`:

```javascript
generate_ad_creative: tool({
  description: "Generate on-brand ad creatives using the full design pipeline. Use when the user asks to create an ad, make a creative, design an ad for a platform, or requests promo graphics. Returns 2-3 variations. Display all images and ask which one the user prefers.",
  inputSchema: z.object({
    ad_goal: z.enum(["awareness", "conversion", "promo"]).default("awareness"),
    format: z.enum(["square", "portrait", "story", "landscape"]).default("square"),
    promo_text: z.string().optional().describe("Promo text like '20% OFF', 'FREE SHIPPING'"),
    product_focus: z.string().optional().describe("Which product to feature"),
    custom_instructions: z.string().optional().describe("Any specific user requests"),
  }),
  execute: async ({ ad_goal, format, promo_text, product_focus, custom_instructions }) => {
    // brandKit captured via closure from buildBlotTools
    const results = await runQuickPipeline({
      brandKit,
      ad_goal,
      format: userAspectRatio || format,
      promo_text,
      product_focus,
      custom_instructions,
      variationCount: 3,
    }, supabase, userId);

    return JSON.stringify({
      variations: results.map(r => ({
        id: r.id,
        image_url: r.image_url,
        headline: r.pipeline_data.copy?.headline?.full_text,
        cta: r.pipeline_data.copy?.cta?.text,
      })),
    });
  },
}),
```

Update `buildBlotTools` signature to accept `brandKit`, `supabase`, `userId`:
```javascript
export function buildBlotTools(imageModel, userAspectRatio, brandKit, supabase, userId)
```

**Test:** Call the tool directly with test data. Verify it returns 3 variations with image URLs and copy data.

---

### Day 3: Wire Chat + Edit Tools

#### Morning: Wire Pipeline to Chat

Update `/api/chat/stream/route.js`:
- Import `buildBrandKit` from `src/lib/brand`
- Fetch user's BrandKit at the start of the request
- Pass it to `buildBlotTools(imageModel, aspectRatio, brandKit, supabase, user.id)`

Update `src/lib/ai/homeActionsPrompt.js` — add tool instructions:
```
AD CREATIVE GENERATION (generate_ad_creative tool)
- When the user asks to CREATE an ad, DESIGN a creative, or MAKE an ad for any platform — call generate_ad_creative.
- This generates full on-brand ad creatives with text, layout, product imagery, and brand colors.
- It returns 2-3 variations. Display ALL of them using markdown images and ask which one the user prefers.
- After the user picks one, remember its ID. Use it for subsequent edit requests.
- Do NOT use generate_ad_image for ad creatives — that tool is for raw photos and images without text overlay.

When to use generate_ad_creative vs generate_ad_image:
- "Create an ad for Instagram" → generate_ad_creative
- "Make a promo graphic, 20% off" → generate_ad_creative
- "Design a Facebook ad for my product" → generate_ad_creative
- "Generate a lifestyle photo" → generate_ad_image
- "Make a product photo on a marble background" → generate_ad_image
- "Create a mood board" → generate_ad_image
```

#### Afternoon: Edit Tools

Add edit tools to `blotCampaignTools.js`:

**`edit_ad_text`** — change headline, subhead, CTA, or promo text:
```javascript
edit_ad_text: tool({
  description: "Edit text on a previously generated ad creative. Changes the specified text and re-renders the ad. Use when the user wants to change the headline, subhead, CTA, or promo text on an ad they've already generated.",
  inputSchema: z.object({
    ad_id: z.string().describe("ID of the ad to edit"),
    headline: z.string().optional(),
    subhead: z.string().optional(),
    cta: z.string().optional(),
    promo_text: z.string().optional(),
  }),
  execute: async ({ ad_id, headline, subhead, cta, promo_text }) => {
    // 1. Load pipeline_data from generated_ads
    // 2. Update copy fields
    // 3. Re-run: typography decisions → composite → typography merge → save
    // 4. Return new image URL
    // ~3-5 seconds
  },
}),
```

**`swap_product`** — change the product image:
```javascript
swap_product: tool({
  description: "Swap the product image in a previously generated ad creative. Use when the user wants to use a different product image but keep the same layout, text, and style.",
  inputSchema: z.object({
    ad_id: z.string().describe("ID of the ad to edit"),
    product_description: z.string().optional().describe("Description of which product to use, matched against brand kit assets"),
  }),
  execute: async ({ ad_id, product_description }) => {
    // 1. Load pipeline_data from generated_ads
    // 2. Find matching product in brand kit assets
    // 3. Re-run: hero handling → background (reuse) → composite → typography → save
    // 4. Return new image URL
    // ~8-12 seconds
  },
}),
```

**`regenerate_ad`** — start over with new style:
```javascript
regenerate_ad: tool({
  description: "Regenerate an ad creative with a completely different style. Use when the user wants to start over or try a different approach entirely.",
  inputSchema: z.object({
    ad_goal: z.enum(["awareness", "conversion", "promo"]).default("awareness"),
    format: z.enum(["square", "portrait", "story", "landscape"]).default("square"),
    promo_text: z.string().optional(),
    custom_instructions: z.string().optional(),
  }),
  execute: async (params) => {
    // Same as generate_ad_creative but single variation
    // ~15-20 seconds
  },
}),
```

Update system prompt to explain edit tools:
```
AD EDITING (edit_ad_text, swap_product, regenerate_ad tools)
- After the user picks a variation, remember its ad ID.
- "Change the headline to X" → edit_ad_text with the ad ID and new headline
- "Use my other product" / "swap to the moisturizer" → swap_product
- "Try something completely different" → regenerate_ad
- Always display the updated image after an edit.
```

**Test:** Full chat flow:
1. "Create an ad for my brand, 20% off summer sale" → 3 variations appear
2. "I like #2 but change the headline to SUMMER GLOW" → updated image appears
3. "Use my other product" → product swapped, new image appears
4. Verify each step works. Test with product brand and service brand (no product images).

---

### Day 4: Chat UI + Download

#### Morning: Variation Display in Chat

The pipeline tool returns JSON with image URLs. The AI displays them with markdown. But for a better UX, build a lightweight component for ad creative results.

Create `src/components/features/chat/AdCreativeCard/AdCreativeCard.jsx`:
- Displays the generated ad image
- Shows metadata below: headline, CTA, format, generation time
- "Download" button (downloads the PNG)
- Stores the ad ID in chat context so the AI knows which ad to edit

Create `src/components/features/chat/AdVariationPicker/AdVariationPicker.jsx`:
- Grid of 2-3 AdCreativeCards
- Click one to "select" it (highlights, stores ad ID for subsequent edits)
- "Regenerate all" button

Wire into `ChatMessage.jsx`:
- Detect when a message contains ad creative tool results
- Render `AdVariationPicker` instead of raw markdown images

#### Afternoon: Polish + Edge Cases

Handle edge cases:
- Brand kit doesn't exist → AI explains and links to Brand Kit setup
- No product images for product-focused request → pipeline falls back to typography-first layout
- Pipeline fails → AI displays error and offers to retry
- User tries to edit an ad from a previous conversation → load from database by ID

Add download functionality:
- PNG download from the stored Supabase URL
- Proper filename: `blot-ad-{format}-{timestamp}.png`

**Test:** Full end-to-end testing with all 3 brand archetypes:
1. Product brand: "Create a skincare ad, 20% off" → 3 variations with product
2. Service brand: "Design a SaaS ad for awareness" → 3 variations, typography-first
3. Promo brand: "Make a food delivery promo, free delivery" → 3 variations with promo badge
4. Edit flow for each: change text, swap product (where applicable), download

---

### Day 5: Testing + Fixes

Spend the full day testing and fixing.

**Test matrix:**

| Test | Product Brand | Service Brand | Promo Brand |
|------|--------------|---------------|-------------|
| Generate 3 variations | ☐ | ☐ | ☐ |
| Variations are visually distinct | ☐ | ☐ | ☐ |
| Brand colors present | ☐ | ☐ | ☐ |
| Text is readable | ☐ | ☐ | ☐ |
| Product image composited (if applicable) | ☐ | ☐ | N/A |
| Promo text displayed (if applicable) | ☐ | N/A | ☐ |
| Logo present | ☐ | ☐ | ☐ |
| Edit headline | ☐ | ☐ | ☐ |
| Swap product | ☐ | N/A | ☐ |
| Download PNG | ☐ | ☐ | ☐ |
| Regenerate | ☐ | ☐ | ☐ |
| Pipeline completes < 25 seconds | ☐ | ☐ | ☐ |
| Text edit completes < 5 seconds | ☐ | ☐ | ☐ |
| Product swap completes < 12 seconds | ☐ | ☐ | ☐ |

**Common issues to watch for:**
- Background colors don't match brand → note for post-MVP color grading improvement
- Text overflows canvas → check layout constraints and copy character limits
- Product image fails to load → check asset URLs and signed URL expiration
- Pipeline timeout on Vercel → check if quick pipeline fits within serverless function limits (may need to increase timeout or use edge runtime)
- Font rendering looks bad in SVG → note for V1 (Fabric.js will fix this)

**Fix the worst issues. Accept the rest as known limitations for MVP.**

---

## File Structure (New Files)

```
src/
├── lib/
│   ├── brand/                          # NEW — unified brand data
│   │   ├── schema.js                   # BrandKit type definition
│   │   ├── buildBrandKit.js            # Supabase → BrandKit
│   │   ├── formatBrandContext.js        # BrandKit → text for system prompt
│   │   └── index.js                    # Barrel export
│   │
│   └── ads/
│       └── pipeline/
│           └── quickPipeline.js        # NEW — abbreviated pipeline for chat
│
├── components/
│   └── features/
│       └── chat/
│           ├── AdCreativeCard/          # NEW — display single ad creative
│           │   ├── AdCreativeCard.jsx
│           │   └── index.js
│           └── AdVariationPicker/       # NEW — display 2-3 variations
│               ├── AdVariationPicker.jsx
│               └── index.js
```

## Files Modified

```
src/
├── services/
│   └── data-context.js                 # Use buildBrandKit + formatBrandContext
│
├── lib/
│   └── ai/
│       ├── tools/
│       │   └── blotCampaignTools.js    # Add generate_ad_creative, edit_ad_text, swap_product, regenerate_ad
│       └── homeActionsPrompt.js        # Add tool instructions for ad creative generation
│
├── app/
│   └── api/
│       ├── chat/stream/route.js        # Fetch BrandKit, pass to buildBlotTools
│       └── ads/generate/route.js       # Use buildBrandKit (delete inline fetchBrandKit)
│
├── components/
│   └── features/
│       └── chat/
│           └── ChatMessage/
│               └── ChatMessage.jsx     # Render AdVariationPicker for ad creative results
```

---

## What We Explicitly Do NOT Build in MVP

- ❌ Fabric.js editor (V1)
- ❌ Ad Document JSON schema (V1)
- ❌ Frontend rendering of text (V1 — MVP uses Sharp/SVG)
- ❌ Click-to-edit / drag-and-drop (V1)
- ❌ Style memory / presets (V1)
- ❌ Reference image input (V1)
- ❌ Scene-aware backgrounds (V1 quality improvement)
- ❌ Programmatic color grading (V1 quality improvement)
- ❌ Headless browser typography (V1)
- ❌ Performance feedback loop (V1 long-term)
- ❌ Campaign batch generation (V1)

---

## Success Criteria for MVP

**Ship when:**
- A user can generate ad creatives from chat for all 3 brand archetypes
- Variations are visually distinct and on-brand
- Text edits work (new image in < 5 seconds)
- Product swap works (new image in < 12 seconds)
- Download works
- Pipeline reliably completes (>85% success rate)

**Move to V1 when you observe:**
- Users making 5+ edit requests per ad (chat editing too slow → need editor)
- Users requesting spatial edits ("move the text", "make the logo smaller" → need drag-and-drop)
- Users wanting fine-tuned control (exact font sizes, precise colors → need property panel)
- Pipeline quality validated as "good enough to post" by real users

---

## Transition to V1

When ready, the migration path is:

1. Add `buildAdDocument()` that converts existing `pipeline_data` to Ad Document JSON
2. Modify quick pipeline to output base image (no text) + Ad Document instead of flat PNG
3. Build Fabric.js editor that renders the Ad Document
4. Replace `edit_ad_text` implementation from "server re-composite" to "modify Ad Document JSON" (keep same tool interface)
5. `swap_product` stays server-side (still needs image processing)
6. Add Fabric.js export-to-PNG for final output

The tool names, chat flow, and user experience stay the same. Only the rendering and editing layer changes. Users won't notice the transition — their ads will just look better (browser typography) and edit faster (instant text changes).
