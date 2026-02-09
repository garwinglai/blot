# Blot Ad Creative — V1 Full Plan

> This is the post-MVP plan. Build the MVP first (chat-based pipeline, no editor). Come back to this after MVP ships and you have real user feedback.

---

## Context & Decision Log

### What Blot Should Do
1. Users prompt something like "build a promo 20% off ad for me for summer" — works for SaaS (no product images), restaurants (lots of images), CPG brands
2. Blot does the heavy lifting to create static creatives using the brand kit and provided assets
3. Produces a few variations, lets users expand on the ones they like
4. User selects a creative they like, then can edit it — both manual editing (click-and-edit like Canva) and chat editing ("remove the tree in the background")

### Why the Current Pipeline Architecture Doesn't Work for V1
The current pipeline outputs a **flat PNG**. Once Sharp composites everything, the ad is pixels — you can't click the headline, drag elements, or swap products without re-running the server pipeline. For Canva-style editing, you need a **document model** (structured JSON) that a frontend editor can render and manipulate.

### The Right Architecture: Pipeline Produces a Document, Not an Image
Split into three layers:
1. **AI Decision Engine (server)** — keeps most of the current pipeline brain. Outputs an Ad Document JSON.
2. **Frontend Canvas Editor (client)** — renders the Ad Document live in the browser. Editable, draggable, real-time.
3. **Export Engine** — renders the final Ad Document to production-quality PNG.

---

## Ad Document Schema

The source of truth for an ad. The user never sees this JSON — they see a rendered creative in the editor.

```json
{
  "id": "ad_123",
  "canvas": { "width": 1080, "height": 1080, "format": "square" },
  "baseImage": {
    "src": "https://...background-with-product-composited.png",
    "generatedFrom": {
      "backgroundUrl": "...",
      "productUrl": "...",
      "heroSpec": { "position": {}, "shadow": {}, "lighting": {} }
    }
  },
  "layers": [
    {
      "id": "headline",
      "type": "text",
      "content": "SUMMER SALE",
      "font": "Playfair Display",
      "weight": 700,
      "size": 72,
      "color": "#2E4057",
      "position": { "x": 80, "y": 120 },
      "maxWidth": 600,
      "letterSpacing": 2,
      "shadow": { "color": "rgba(0,0,0,0.3)", "blur": 10, "y": 4 },
      "locked": false
    },
    {
      "id": "promo",
      "type": "text",
      "content": "20% OFF",
      "font": "Bebas Neue",
      "weight": 400,
      "size": 96,
      "color": "#E8B4B8",
      "position": { "x": 80, "y": 220 },
      "locked": false
    },
    {
      "id": "subhead",
      "type": "text",
      "content": "Premium skincare for your best glow",
      "font": "Inter",
      "weight": 400,
      "size": 24,
      "color": "rgba(255,255,255,0.85)",
      "position": { "x": 80, "y": 750 },
      "locked": false
    },
    {
      "id": "cta",
      "type": "button",
      "content": "Shop Now",
      "font": "Inter",
      "weight": 600,
      "size": 18,
      "color": "#FFFFFF",
      "backgroundColor": "#2E4057",
      "borderRadius": 6,
      "padding": { "x": 24, "y": 12 },
      "position": { "x": 80, "y": 850 },
      "locked": false
    },
    {
      "id": "logo",
      "type": "image",
      "src": "https://...logo.png",
      "position": { "x": 920, "y": 40 },
      "width": 120,
      "locked": false
    }
  ],
  "metadata": {
    "brandKitId": "...",
    "creativeDirection": {},
    "stylePresetId": null
  }
}
```

### The Hybrid Trick: Base Image + Editable Layers

Two kinds of elements in an ad:

- **Things users rarely edit:** background, product placement, shadows, lighting, depth effects → composited into a single "base image" PNG using Sharp (keeps all the sophisticated compositing)
- **Things users always edit:** headline, promo text, CTA, logo position, fonts, colors → rendered by the browser on a canvas on top of the base image (perfect typography, instant editing)

---

## What to Keep from Current Pipeline

- `analyze.js` → same, outputs analysis JSON
- `creativeDirection.js` → same, outputs creative direction JSON
- `layoutDesign.js` → modify to output Ad Document layer positions
- `copyGeneration.js` → same, outputs copy JSON
- `heroHandling.js` → same, selects/fetches product image
- `backgroundGeneration.js` → same, generates background via Fal
- `composite.js` → **simplified** — only composites background + product + elements into base image. No text. No logo.
- Color matching, shadows, depth blur, AO, specular highlights → all stay, applied to base image
- Font library, pairings → keep, used to populate Ad Document text layer properties

## What to Remove

- SVG typography rendering (`renderer.js`) → replaced by browser rendering
- Typography compositing (`compositeTypography`) → not needed
- 3 of 4 quality check steps → user IS the quality check
- Color grading step → apply to base image or skip

## What to Build New

- Ad Document schema (`src/lib/ads/adDocument.js`)
- Pipeline-to-Document converter (`buildAdDocument()`)
- Frontend canvas editor (Fabric.js)
- Export function (canvas → PNG)
- Chat edit tools (modify Ad Document from chat)

---

## Implementation Phases

### Phase 0: Test Harness + Ad Document Schema (1-2 days)

**Step 0.1:** Define Ad Document JSON schema in `src/lib/ads/adDocument.js`. Document every field.

**Step 0.2:** Create pipeline test script — runs pipeline, saves all intermediate outputs to `test-output/[timestamp]/`:
- `01-analysis.json`, `02-creative-direction.json`, `03-layout.json`, `04-copy.json`
- `05-hero.json` + hero image, `06-background.png`, `07-elements/`
- `08-base-image.png` (composite without text)
- `09-ad-document.json`
- `timing.json`, `quality-scores.json`

**Step 0.3:** Create 3 test brands in database:
1. Product brand with images (skincare, studio photography, elegant)
2. Service brand without images (SaaS, typography-first, modern)
3. Promo-heavy brand (food delivery, bold, has promo text)

**Test:** Write schema, validate against 3 manually-created example documents.

### Phase 1: Simplify Pipeline → Output Ad Document (2-3 days)

**Step 1.1:** Create canonical BrandKit schema + `buildBrandKit()` function:
- `src/lib/brand/schema.js` — type definition
- `src/lib/brand/buildBrandKit.js` — single Supabase query function
- `src/lib/brand/formatBrandContext.js` — flattens BrandKit to text for chat system prompt
- Update `data-context.js` and `/api/ads/generate/route.js` to use it

**Step 1.2:** Simplify `composite.js`:
- Only composite: background + product + floating elements + shadows + lighting + color matching
- No text rendering. No logo. No CTA.
- Output: single PNG URL (the base image)

**Step 1.3:** Create `buildAdDocument()`:
- Takes pipeline context → outputs Ad Document JSON
- Maps layout positions to pixel coordinates
- Maps typography decisions to text layer properties
- Includes base image as bottom layer

**Step 1.4:** Wire it together — pipeline runs abbreviated steps, calls `buildAdDocument()` at the end.

**Test:** Run pipeline. Get JSON document. Inspect: right text? Right fonts? Right positions? Open base image: product look good?

### Phase 2: Frontend Canvas Editor (3-5 days)

**Step 2.1:** Set up Fabric.js in a new component. Fabric.js because:
- Built for design editors (text editing, selection, dragging, resizing)
- Custom fonts via CSS `@font-face`
- Exports to PNG/SVG
- Large community

**Step 2.2:** Build `AdCanvas` component:
- Load base image as non-editable background layer
- Render text layers as Fabric.js Text objects (editable, draggable)
- Render logo as Fabric.js Image object (draggable, resizable)
- Render CTA as Fabric.js group (rectangle + text)
- Load Google Fonts before rendering

**Step 2.3:** Build editing UI:
- Click text → edit inline
- Drag to reposition
- Selection → property panel (font, size, color, weight)
- "Export" button → canvas to PNG

**Step 2.4:** Build variation picker:
- Pipeline returns 3 Ad Documents → show 3 thumbnail previews
- Click one → loads in full editor
- "Regenerate" button

**Test:** Hardcode an Ad Document. Verify: base image renders, text editable, elements draggable, export produces clean PNG. Test all 3 brand types.

### Phase 3: Wire Pipeline → Chat → Editor (1-2 days)

**Step 3.1:** Create quick pipeline variant (`quickPipeline.js`) — abbreviated steps, no quality checks, ~15-20 seconds.

**Step 3.2:** Add `generate_ad_creative` tool to chat:
- Returns Ad Document JSON + thumbnail for chat preview
- Accepts: headline_suggestion, promo_text, ad_goal, format, custom_instructions

**Step 3.3:** Build chat UI flow:
- User prompts → AI calls tool → chat shows preview card(s)
- "Edit" button → opens canvas editor with Ad Document loaded
- User edits → saves back

**Step 3.4:** Generate 2-3 variations:
- Fork creative direction after analysis step
- Run branches in parallel
- Return all Ad Documents

**Test:** Type "Create a summer sale ad, 20% off." Verify: 3 variations in ~20-25s, clicking opens editor, text editable, export works. Test all 3 brands.

### Phase 4: Chat-Based Editing (1-2 days)

**Step 4.1:** Add editing tools to chat:
- `edit_ad_text` — change text content in a layer by ID → instant (modify JSON)
- `edit_ad_style` — change font, color, size → instant (modify JSON)
- `swap_product` — re-run hero → composite for base image → ~5-10 seconds
- `edit_background` — inpainting/modification on base image → ~5-10 seconds

**Step 4.2:** Wire chat to editor state:
- "Change headline to NEW ARRIVAL" → AI calls `edit_ad_text` → document updates → editor re-renders live
- "Swap to my moisturizer" → AI calls `swap_product` → new base image → editor re-renders

**Test:** Open editor with ad. Type "change headline to WINTER COLLECTION." Verify headline updates without regenerating.

### Phase 5: Style Memory + Refinement (1-2 days)

**Step 5.1:** Save style presets:
- Store `creativeDirection` + typography decisions + layout pattern as `style_preset` in Supabase
- Linked to user and brand

**Step 5.2:** "More like this":
- `style_preset_id` param on `generate_ad_creative`
- When provided, skip creative direction generation → use saved preset
- New content, same visual DNA

**Step 5.3:** Reference image input:
- Accept a reference image URL
- Vision model extracts: layout pattern, color palette, typography style, energy, composition
- Feed as constraints into creative direction step

**Test:** Generate → favorite → "more like this" → verify visual consistency. Upload competitor ad → "make mine like this" → verify style captured.

---

## Quality Improvements to Make During or After V1

### Scene-Aware Backgrounds
Change background step from "abstract advertising background" to specific scene descriptions based on product and audience. Kitchen for food brands, marble countertop for luxury skincare, gym floor for fitness. Creative direction step outputs a scene description, not just "warm mood, diffused lighting."

### Curated Creative Concepts
Replace generic categories ("benefit-focused", "promo-centric") with 20-30 specific concepts:
- "Before/after split"
- "Ingredient spotlight"
- "Customer quote overlay"
- "Product in context scene"
- "Bold stat with supporting visual"
- "Minimal typography hero"
- etc.

Each concept has a specific layout pattern, background strategy, and copy format. AI picks the right concept for the brand + goal.

### Pipeline Reliability
- Collapse analyze + creative direction into one LLM call
- Collapse layout + copy into one LLM call
- Replace LLM quality checks with programmatic checks (contrast ratios, color histograms, bounds checking)
- Better fallbacks for every step that can fail

### Post-Processing Color Grading
- Strip hex color instructions from background prompts
- After generation, use Sharp to shift background palette toward brand colors programmatically
- More reliable than prompt-based color control

### Performance Feedback Loop (Long-Term)
- Track performance metrics (CTR, ROAS) when ads push to Meta
- Feed winning ad characteristics back into creative direction
- System gets better at making ads for each specific brand over time

---

## Estimated Timeline (with Cursor)

| Phase | Duration | Cumulative |
|-------|----------|------------|
| Phase 0: Test harness + schema | 1-2 days | 1-2 days |
| Phase 1: Pipeline → Ad Document | 2-3 days | ~1 week |
| Phase 2: Frontend canvas editor | 3-5 days | ~2 weeks |
| Phase 3: Chat → editor wiring | 1-2 days | ~2.5 weeks |
| Phase 4: Chat-based editing | 1-2 days | ~3 weeks |
| Phase 5: Style memory | 1-2 days | ~3.5 weeks |

**Total: ~3-4 weeks of focused work.**

Bottleneck won't be writing code — it'll be running the pipeline, looking at output, and iterating on visual quality.

---

## MVP vs V1 Decision

**Ship the MVP first** (chat-based pipeline, flat PNG output, chat editing via re-render). Takes ~1 week. Learn:
- Do users actually ask Blot to create ads?
- Are the ads good enough to post?
- What edits do users request most?
- Which brand types work / don't work?

**Build V1 (this plan) when you see these signals:**
- Users making 5+ edit requests per ad (chat editing too slow)
- Users asking "can I move this text" (spatial edits awkward via chat)
- Users want fine-tuned font sizes, exact colors, precise positioning
- Pipeline quality validated, bottleneck is editing speed

If users are happy with 1-2 chat edits and downloading, the editor may not be the next priority — maybe style memory or Meta push matters more.
