# Technology Stack

**Project:** Blot -- Creative Generation Pipeline & Quality Validation
**Researched:** 2026-03-03
**Scope:** Stack additions for improved image generation, quality validation, upscaling, Meta Pixel detection, and product catalog scraping. This is a subsequent milestone -- all existing stack is preserved.

## Existing Stack (Do Not Change)

Already in place: Next.js 15, React 19, Tailwind CSS 4, Supabase, Vercel AI SDK 6.x (`ai@^6.0.77`), `@fal-ai/client@^1.8.1`, `@mendable/firecrawl-js@^4.10.0`, `exa-js@^2.0.11`, Meta Marketing API (v21.0), Claude Sonnet 4, GPT-5.2, Gemini 2.5 Pro/Flash, o4-mini, Claude Haiku 4.5.

---

## Recommended Stack Additions

### 1. Image Generation Models (Fal.ai Upgrades)

**Confidence: HIGH** -- verified via fal.ai official model pages and pricing docs

These are endpoint upgrades, not library changes. The `@fal-ai/client` API (`fal.subscribe()`) is identical -- only endpoint ID strings change.

| Technology | Endpoint | Purpose | Why | Cost |
|------------|----------|---------|-----|------|
| FLUX.2 [pro] | `fal-ai/flux-2-pro` | Primary photorealistic generation | Replaces `fal-ai/flux-pro/v1.1`. Zero-config quality (no inference steps/guidance scale to tune). Enhanced text rendering without post-processing. Hex color specification in JSON-structured prompts for brand consistency. Multi-reference via @ symbol. | $0.03/MP |
| FLUX.2 [pro] Edit | `fal-ai/flux-2-pro/edit` | Multi-reference image editing | Replaces `fal-ai/nano-banana-pro/edit`. Supports up to 10 reference images, 4MP output, natural language edits with hex color control. | $0.03/MP |
| FLUX.2 [dev] | `fal-ai/flux-2` | Cost-effective generation for iterations | Full 32B model with adjustable steps and guidance scale. Use for internal iterations (prompt testing, draft generation) before final Pro render. | $0.012/MP |
| Recraft V4 | `fal-ai/recraft/v4/text-to-image` | Design/marketing graphics | Replaces `fal-ai/recraft-v3`. Purpose-built for professional design and marketing. RGB color palette input (`colors` array), accurate text rendering, clean composition. Best for Canva-style ad graphics, text-heavy designs, promotional banners. | $0.04/image |
| FLUX.1 Kontext [pro] | `fal-ai/flux-pro/kontext` | Context-aware product photo editing | New addition. Handles both text and reference images as inputs. Targeted local edits (product placement in lifestyle scenes, background swaps, object modifications) without affecting unrelated areas. No fine-tuning needed. | Compute-based |

**Migration path:** Update `FAL_MODELS` and `STYLE_TO_MODEL` maps in `src/services/fal/generate.js`:

```javascript
// Updated model map
const FAL_MODELS = {
  "flux-2-pro":     "fal-ai/flux-2-pro",       // was fal-ai/flux-pro/v1.1
  "flux-2-dev":     "fal-ai/flux-2",            // new: cost-effective option
  "recraft-v4":     "fal-ai/recraft/v4/text-to-image", // was fal-ai/recraft-v3
  "kontext":        "fal-ai/flux-pro/kontext",   // new: context-aware editing
};

const STYLE_TO_MODEL = {
  photo:      "flux-2-pro",     // photorealistic
  design:     "recraft-v4",     // marketing graphics, text-heavy
  concept:    "flux-2-dev",     // quick iterations (cheapest)
  edit:       "kontext",        // product photo editing
};
```

**Input schema notes:**
- FLUX.2 Pro uses `image_size` enum (`square_hd`, `square`, `portrait_4_3`, `landscape_16_9`, etc.) instead of `aspect_ratio` string + `resolution`
- Recraft V4 uses `image_size` enum and `colors` array of RGB objects instead of the V3 schema
- Kontext accepts `image_url` for reference image + `prompt` for edit instructions

---

### 2. Image Quality Validation (Vision Model Pipeline)

**Confidence: HIGH** -- verified via Vercel AI SDK official docs on multimodal message format

No new library needed. Uses existing models from `CHAINS.vision` and standard Vercel AI SDK image input format.

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| Vercel AI SDK `generateText` with image parts | `ai@^6.0.77` (existing) | Vision-based quality checks | Pass images as `{ type: 'image', image: imageUrl }` in message content array to any vision-capable model. Returns structured assessment. |
| GPT-5.2 (primary vision) | Existing in `CHAINS.vision[0]` | Detailed image analysis | Best vision quality in current registry. Use for comprehensive checks: text overlay %, composition quality, brand color match, Meta compliance. |
| Claude Haiku 4.5 (fast checks) | Existing in `CHAINS.fast` | Quick binary decisions | Fast and cheap for single-dimension checks: "Does this image have > 20% text? YES/NO." Use for pre-flight screening before expensive detailed analysis. |

**Implementation pattern:**

```javascript
import { generateText } from "ai";
import { MODELS } from "@/lib/ai/core/modelRegistry";

async function validateImage(imageUrl, brandColors, checkType = "full") {
  const { text } = await generateText({
    model: MODELS["gpt-5.2"].model,
    messages: [{
      role: "user",
      content: [
        { type: "image", image: imageUrl },
        { type: "text", text: buildValidationPrompt(brandColors, checkType) }
      ]
    }]
  });
  return parseValidationResult(text);
}
```

**What to validate:**
1. Text overlay percentage (< 20% for Meta compliance) -- CRITICAL
2. Brand color presence (primary brand colors visible)
3. Image quality (blur, artifacts, resolution)
4. Composition (product visibility, whitespace balance)
5. Ad effectiveness heuristics (clear CTA area, contrast, visual hierarchy)

---

### 3. Image Enhancement & Upscaling

**Confidence: HIGH** -- verified via fal.ai official API pages for each model

| Technology | Endpoint | Purpose | Why | Cost |
|------------|----------|---------|-----|------|
| ESRGAN | `fal-ai/esrgan` | Primary upscaler for user uploads | Scale 1-8x (default 2x). 6 model variants: `RealESRGAN_x4plus` (default, best general), `RealESRGAN_x2plus` (lighter 2x), `RealESRGAN_x4plus_anime_6B` (illustration style), plus 3 v3 variants. `face` mode for portraits. Cheapest option. | $0.00111/compute-sec |
| AuraSR v2 | `fal-ai/aura-sr` | Fallback 4x upscaler | Fixed 4x upscale. GAN-based (GigaGAN derivative). `overlapping_tiles` option for seamless results (doubles inference time). v1 and v2 checkpoints. Cleaner on some photo types where ESRGAN introduces artifacts. | $0.001/compute-sec |
| Clarity Upscaler | `fal-ai/clarity-upscaler` | Premium AI-enhanced upscaling | ControlNet-based with prompt guidance. Adjustable: `upscale_factor` (1-4x), `resemblance` (0-1, image preservation), `creativity` (0-1, model deviation), `guidance_scale` (0-20). Use ONLY when ESRGAN/AuraSR output still looks poor -- 10-30x more expensive. | $0.03/MP |
| BiRefNet v2 | `fal-ai/birefnet/v2` | Background removal | Already in codebase (`decompose.js`). 5 model variants including "General Use (Dynamic)" for 256-2304px. Foreground refinement accelerated 8x in June 2025 update. | $0.001/compute-sec |

**Recommended upscaling strategy:**

```
User uploads image
  --> Check dimensions
  --> If both dimensions >= 1024px: skip upscaling
  --> If any dimension < 1024px:
      --> Calculate needed scale (target: longest side = 1536px for quality headroom)
      --> If scale <= 2x: ESRGAN with RealESRGAN_x2plus
      --> If scale 2-4x: ESRGAN with RealESRGAN_x4plus
      --> If scale > 4x: ESRGAN at 4x, then check quality with vision model
      --> If ESRGAN result has visible artifacts: retry with AuraSR
```

---

### 4. Meta Pixel Detection

**Confidence: MEDIUM** -- endpoint path `/{adAccountId}/adspixels` confirmed by multiple third-party sources and SDK references. Could not fetch official Meta developer docs directly. API pattern matches existing codebase conventions exactly.

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| Meta Graph API `GET /{adAccountId}/adspixels` | v21.0 -> v22.0 | List pixels for ad account | No new library. Same `createMetaClient(accessToken).request()` pattern used everywhere in `services/meta/`. OAuth already requests `ads_read` + `ads_management`. |

**Implementation:**

```javascript
// services/meta/pixel.js
const PIXEL_FIELDS = ["id", "name", "last_fired_time", "is_unavailable", "creation_time"].join(",");

export async function getAdPixels(accessToken, adAccountId) {
  const client = createMetaClient(accessToken);
  const response = await client.request(`/${adAccountId}/adspixels`, {
    params: { fields: PIXEL_FIELDS }
  });
  return response.data || [];
}
```

**Pixel status classification:**

```javascript
// lib/ads/business/pixelStatus.js
export function classifyPixelStatus(pixels) {
  if (!pixels || pixels.length === 0) return { status: "missing", pixel: null };

  const activePixel = pixels.find(p => !p.is_unavailable);
  if (!activePixel) return { status: "unavailable", pixel: pixels[0] };

  const lastFired = activePixel.last_fired_time
    ? new Date(activePixel.last_fired_time)
    : null;
  const daysSinceLastFire = lastFired
    ? (Date.now() - lastFired.getTime()) / (1000 * 60 * 60 * 24)
    : Infinity;

  if (daysSinceLastFire <= 7) return { status: "active", pixel: activePixel };
  if (daysSinceLastFire <= 30) return { status: "stale", pixel: activePixel };
  return { status: "cold_start", pixel: activePixel };
}
```

**Strategy engine impact:**
- `active`: Use conversion optimization (Purchase/AddToCart events)
- `stale` / `cold_start`: Use traffic optimization initially, switch after 50+ events
- `missing`: Warn user, suggest pixel installation, use traffic optimization
- `unavailable`: Treat as missing

**Meta API version:** Consider updating from v21.0 to v22.0 in `src/services/integrations/meta/oauth.js`. v22.0 was released in 2025 with stricter rate limits but expanded endpoints. Test with existing campaign operations first -- version bump can be done separately.

---

### 5. Product Catalog Scraping & Price Extraction

**Confidence: HIGH** -- Firecrawl `/extract` already integrated and tested in codebase. Schema-based extraction is a documented feature.

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| Firecrawl `/extract` | `@mendable/firecrawl-js@^4.10.0` (existing) | Extract product data from eCommerce URLs | Already integrated. Define product-specific JSON schema. Handles dynamic pages (React/Next.js rendered). |
| Firecrawl `/agent` (FIRE-1) | Same package (v4.15.0) | Domain-wide product discovery | Successor to `/extract`. Describe what you need in plain English, AI agent navigates and extracts without specifying exact URLs. Use for "find all products on this website." |

**Product extraction schema:**

```json
{
  "type": "object",
  "properties": {
    "products": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "name": { "type": "string" },
          "price": { "type": "number" },
          "currency": { "type": "string" },
          "original_price": { "type": "number", "description": "Pre-sale price if on sale" },
          "image_url": { "type": "string" },
          "description": { "type": "string" },
          "url": { "type": "string", "description": "Product page URL" },
          "in_stock": { "type": "boolean" }
        },
        "required": ["name", "price"]
      }
    }
  },
  "required": ["products"]
}
```

**Important caveat on Zod schemas:** Firecrawl has a known bug where Zod schema objects cause "Invalid JSON schema" errors. Always convert to plain JSON Schema format before passing to the API. Do NOT use `z.object()` directly with `firecrawl.extract()`.

**Two extraction modes:**
1. **Single product page** (`/extract` with specific URL): When user provides a product URL during intake. Fast, reliable.
2. **Store-wide catalog** (`/agent` with domain): When scraping all products during Brand Kit setup. Slower but comprehensive. Requires Firecrawl v4.10.0+.

---

### 6. Prompt Improvement Pipeline

**Confidence: HIGH** -- uses existing AI models, no new dependencies

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| Fast-tier models (o4-mini, Gemini 2.5 Flash, Claude Haiku 4.5) | Existing `CHAINS.fast` | Rewrite vague prompts into model-optimized generation prompts | Fast, cheap. Effective at translating "make it look professional" into detailed prompts with composition, lighting, color, and style cues specific to the target Fal.ai model. |

**Model-specific prompt styles:**

The prompt improvement system prompt must be model-aware because FLUX and Recraft respond to different prompt patterns:

- **FLUX.2 Pro**: Responds well to photographic descriptions -- lighting direction, camera angle, depth of field, material textures. Supports hex color codes inline.
- **Recraft V4**: Responds to design language -- layout composition, whitespace, typography placement, color palette references. Uses structured `colors` parameter instead of inline hex.
- **Kontext**: Needs explicit reference to the input image and specific edit instructions -- "change the background to...", "place the product on..."

---

## Package Updates Required

```bash
# Update fal.ai client to latest (new model endpoint support)
npm install @fal-ai/client@^1.9.4

# Update Firecrawl for /agent endpoint support
npm install @mendable/firecrawl-js@^4.15.0
```

Both are minor version bumps. The `@fal-ai/client` API surface (`fal.subscribe()`, `fal.storage.upload()`, `fal.config()`) is unchanged. The `@mendable/firecrawl-js` API surface (`.extract()`, `.scrapeUrl()`) is unchanged -- `.agent()` is additive.

**No new `package.json` dependencies.** Every capability maps to existing packages with new endpoints or features.

---

## Alternatives Considered

| Category | Recommended | Alternative | Why Not |
|----------|-------------|-------------|---------|
| Image gen (photorealistic) | FLUX.2 [pro] | Seedream 5.0 Lite, ImagineArt 1.5 | FLUX.2 is established on fal.ai with production track record. Hex color control. Better text rendering. Seedream dropped Feb 2026 -- too new for production. |
| Image gen (design/marketing) | Recraft V4 | FLUX.2 [pro] with design prompts | Recraft V4 purpose-built for marketing use cases. RGB color palette input aligns with Brand Kit. Clean composition without prompt hacking. |
| Image editing (local edits) | FLUX.1 Kontext [pro] | FLUX.2 [max] Edit ($0.07/MP) | Kontext is purpose-built for context-aware edits. Max is higher quality but 2.3x the cost -- overkill for product-in-lifestyle scenes. |
| Image editing (composition) | FLUX.2 [pro] Edit | Kontext for everything | FLUX.2 Edit handles multi-reference composition (up to 10 images). Kontext is better for single-image local edits. Use both for their strengths. |
| Upscaling (primary) | ESRGAN (`fal-ai/esrgan`) | AuraSR, Clarity Upscaler | Cheapest ($0.001/s), adjustable 1-8x scale, 6 model variants for different image types. AuraSR: fixed 4x only. Clarity: 30x more expensive. |
| Upscaling (premium) | Clarity Upscaler | Topaz (`fal-ai/topaz/upscale/image`), Ideogram Upscale | Clarity has prompt-guided enhancement + resemblance/creativity controls. Topaz is similar cost but less configurable. Ideogram maxes at 2x. |
| Vision quality check | Existing GPT-5.2/Gemini via AI SDK | Dedicated IQA model (CLIP-based), NTIRE 2025 models | Massive over-engineering. GPT-5.2 and Gemini handle binary quality decisions (text %, blur, brand match) with prompt engineering. No ML model hosting or training needed. |
| Product scraping | Firecrawl `/extract` + `/agent` | Zyte, Apify, ScraperAPI | Already integrated. Firecrawl LLM-powered extraction with JSON schemas handles dynamic eCommerce pages without CSS selector maintenance. Adding a new vendor increases cost and complexity. |
| Meta Pixel detection | Graph API `GET /adspixels` | Firecrawl/Puppeteer website scraping | API is authoritative and instant. Scraping unreliable -- pixel may load via GTM, async scripts, or be in a tag manager. The API definitively answers "what pixels does this ad account have." |
| Prompt improvement | Existing fast-tier LLMs | Fine-tuned prompt rewriting model | Prompt rewriting is a simple task. Fine-tuning adds maintenance burden for marginal quality improvement. System prompt engineering on fast models is sufficient. |

---

## What NOT to Use

| Technology | Why Avoid |
|------------|-----------|
| `sharp` or `jimp` for image processing | Server-side image manipulation adds build complexity (native binaries), memory usage on Vercel, and deployment issues. Fal.ai handles all processing (upscale, crop, background removal, editing) remotely via API. |
| OpenAI `gpt-image-1` / DALL-E | Locked to OpenAI API, not available on fal.ai. More expensive than FLUX/Recraft. Less control over output. Cannot use hex color specification or brand palette controls. |
| Dedicated IQA libraries (CLIP, GigaGAN scoring) | Over-engineering for the use case. Vision models via Vercel AI SDK handle quality assessment with prompt engineering. No model training, hosting, or GPU infrastructure needed. |
| Puppeteer/Playwright for pixel detection | Scraping a website to find pixel code is fragile (async loading, tag managers, SPAs), slow (browser launch), and inaccurate. The Meta API provides definitive data in one fast call. |
| New scraping services (Zyte, Apify, ScraperAPI) | Firecrawl already integrated and handles eCommerce extraction. Adding another vendor increases API key management, billing, and code surface area. |
| `@ai-sdk/fal` provider package | Exists on npm but wraps fal.ai in Vercel AI SDK's text generation interface. Image generation is fundamentally different from LLM text generation -- `fal.subscribe()` provides the right abstraction (async model execution with progress). |
| Canvas/Konva for text overlay measurement | Already in project for other purposes but using it for text % calculation adds complexity vs. asking a vision model "what percentage of this image is covered by text?" -- the vision model approach is simpler, more accurate, and handles edge cases. |

---

## Architecture Note: Zero New Dependencies

Every capability maps to existing packages:

1. **New fal.ai model endpoints** via existing `@fal-ai/client` (endpoint string changes only)
2. **Vision quality checks** via existing Vercel AI SDK `generateText()` with image parts
3. **Product scraping** via existing Firecrawl with product-specific JSON schemas
4. **Meta Pixel detection** via existing Meta API client with `/adspixels` endpoint
5. **Prompt improvement** via existing fast-tier LLMs with new system prompts

This strictly adheres to the project constraint: **"No new libraries without explicit approval."**

---

## Sources

- [fal.ai FLUX.2 Pro](https://fal.ai/models/fal-ai/flux-2-pro) -- Endpoint, pricing, capabilities
- [fal.ai FLUX.2 Models Overview](https://fal.ai/flux-2) -- All FLUX.2 variants and pricing
- [fal.ai FLUX Kontext Models](https://fal.ai/flux) -- Kontext endpoint IDs and capabilities
- [fal.ai Recraft V4](https://fal.ai/models/fal-ai/recraft/v4/text-to-image) -- V4 endpoint, RGB color input, pricing
- [fal.ai ESRGAN API](https://fal.ai/models/fal-ai/esrgan/api) -- Full API schema, 6 model variants, scale 1-8x
- [fal.ai AuraSR](https://fal.ai/models/fal-ai/aura-sr) -- Endpoint, 4x fixed scale, pricing
- [fal.ai Clarity Upscaler](https://fal.ai/models/fal-ai/clarity-upscaler) -- Prompt-guided upscaling, parameters
- [fal.ai BiRefNet v2](https://fal.ai/models/fal-ai/birefnet/v2/api) -- Dynamic resolution support
- [@fal-ai/client npm](https://www.npmjs.com/package/@fal-ai/client) -- Latest version 1.9.4
- [Vercel AI SDK Prompts Docs](https://ai-sdk.dev/docs/ai-sdk-core/prompts) -- Image input format for vision
- [Firecrawl Extract Docs](https://docs.firecrawl.dev/features/extract) -- Schema-based extraction, /agent endpoint
- [Firecrawl Zod Bug](https://github.com/mendableai/firecrawl/issues/1649) -- Known issue with Zod schemas
- [@mendable/firecrawl-js npm](https://www.npmjs.com/package/@mendable/firecrawl-js) -- Latest version 4.15.0
- [Meta Ads API Guide](https://admanage.ai/blog/meta-ads-api) -- Graph API v22.0, endpoints, permissions
- [Meta SDK Pixel Issue](https://github.com/facebook/facebook-java-business-sdk/issues/357) -- adspixels field reference
