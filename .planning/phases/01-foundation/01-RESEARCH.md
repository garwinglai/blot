# Phase 1: Foundation - Research

**Researched:** 2026-03-03
**Domain:** Meta Marketing API compliance, Meta Pixel detection, Brand Kit product pricing, price scraping
**Confidence:** HIGH

## Summary

Phase 1 covers five requirements (BRND-01 through BRND-05) across three domains: product pricing in Brand Kit, Meta Pixel status detection, and Meta API version upgrade. The codebase already has well-established patterns for all three areas -- extending `assets` table for pricing, extending `user_integrations.metadata` for pixel status, and updating version constants in `oauth.js` / `asyncCopy.js`.

The Meta API version must jump from v21.0 to v25.0 (the current latest, released February 2026). Versions older than v22.0 were deprecated September 2025. The jump is safe because Blot already uses Advantage+ campaigns and broad targeting -- the breaking changes in v24/v25 (legacy ASC/AAC deprecation) do not affect Blot's campaign creation path since it uses the standard campaign API with `ADVANTAGE_PLUS` campaign type.

**Primary recommendation:** Upgrade Meta API to v25.0, add `price_cents` column to `assets` and `profit_margin_percent` to `business_profiles`, detect pixel via `GET /act_{id}/adspixels?fields=name,id,last_fired_time` during ad account selection, and extend the existing smartCrawl pipeline with Firecrawl's JSON extraction format for price scraping.

<user_constraints>

## User Constraints (from CONTEXT.md)

### Locked Decisions
- Price attaches to individual product image assets (not a separate product catalog)
- One profit margin % set at the business level (on `business_profiles`), not per product
- Price field appears inline on each product image card in the existing ProductImagesSection
- No enforcement for missing prices in Brand Kit -- Blot asks for prices in chat during campaign planning if a selected product has no price set
- Scraped prices auto-fill silently onto matching product images -- no confirmation step
- If prices cannot be found on the website, skip silently -- no error or warning shown
- Price scraping runs during initial Brand Kit import AND anytime the user updates their website URL or triggers a brand refresh
- Colored status badge on the existing Meta integration card (green = Active, yellow = Cold Start, red = Missing)
- Tooltip on hover explains what the status means for their ads
- If pixel is missing, include a link to Meta's pixel setup guide alongside the badge; Blot adapts strategy internally regardless
- Pixel detection runs once during Meta account connection (in the OAuth callback after account selection)

### Claude's Discretion
- Meta API version upgrade approach (v21.0 -> v25.0) and validation strategy
- Price-to-image matching algorithm during scraping (AI-based, page-level, or hybrid)
- Strategy engine implementation for pixel-driven decisions (conversion vs traffic optimization)
- Exact tooltip text, badge styling, and color values
- Database migration approach (new columns vs JSONB fields)

### Deferred Ideas (OUT OF SCOPE)
None -- discussion stayed within phase scope.

</user_constraints>

<phase_requirements>

## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| BRND-01 | Brand Kit: add product price and margin per product | `assets.price_cents` column + `business_profiles.profit_margin_percent` column; extend `ProductImagesSection` with inline price input; extend `brandKitSchema` and `buildBrandKit` to surface pricing data |
| BRND-02 | Brand Kit: scrape website for product prices during setup | Extend smartCrawl to extract prices via Firecrawl JSON extraction or AI-based markdown parsing; match scraped prices to existing product assets by image URL or AI description matching |
| BRND-03 | Meta integration page: detect and verify Meta Pixel during account connection | Call `GET /act_{ad_account_id}/adspixels?fields=name,id,last_fired_time` after ad account selection; classify pixel status from `last_fired_time`; display status badge on IntegrationCard |
| BRND-04 | Store pixel status (active, cold_start, stale, missing) for strategy engine consumption | Store in `user_integrations.metadata.pixel_status`; update `BusinessProfile.js` to read actual status instead of boolean `hasPixel` |
| BRND-05 | Upgrade Meta API version from v21.0 to v25.0 | Update `META_API_VERSION` constant in `oauth.js` (line 6), `asyncCopy.js` (line 11), `disconnect/route.js` (line 37); update `buildAuthUrl` dialog URL version |

</phase_requirements>

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| Next.js | 15 | App Router, API routes | Already in project |
| Supabase | latest | Postgres DB, RLS, Auth | Already in project |
| Zod | latest | Schema validation (brandKitSchema) | Already in project |
| Firecrawl JS SDK | 4.10.0 | Web scraping, structured extraction | Already in project |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| SWR | latest | Data fetching hooks | Client-side data (assets, integrations) |
| Vercel AI SDK | 6.x | AI text generation | Price-to-product matching fallback |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Firecrawl JSON extract for prices | AI parsing of scraped markdown | JSON extract costs 4 extra credits/page but is more reliable for structured data. Recommend hybrid: try JSON-LD/structured data first (free), fall back to AI parsing of markdown |
| New `products` table | `price_cents` on `assets` | User decided: price attaches to assets, no separate product catalog |

## Architecture Patterns

### Database Schema Changes

```sql
-- On assets table (per-product pricing)
ALTER TABLE assets ADD COLUMN IF NOT EXISTS price_cents INTEGER;

-- On business_profiles table (business-level margin)
ALTER TABLE business_profiles ADD COLUMN IF NOT EXISTS profit_margin_percent NUMERIC(5,2);

-- No new table needed; pixel_status goes in existing user_integrations.metadata JSONB
```

**Rationale for columns over JSONB:** Price and margin are queried, sorted, and computed on -- columns give type safety, indexability, and SQL aggregation. Pixel status is read-only metadata that travels with the integration record -- JSONB in `metadata` is the established pattern (see `ad_accounts`, `setup_required`, `needs_account_selection` already in metadata).

### Pattern 1: Meta Pixel Detection

**What:** After ad account selection, query the Pixel API to determine pixel status
**When to use:** During OAuth callback (single account) or select-account route (multi-account)

```javascript
// In the callback/select-account flow, after ad_account_id is known:
async function detectPixelStatus(accessToken, adAccountId) {
  const client = createMetaClient(accessToken);
  try {
    const result = await client.request(
      `/${adAccountId}/adspixels`,
      { params: { fields: "name,id,last_fired_time,creation_time" } }
    );
    const pixels = result.data || [];
    if (pixels.length === 0) return "missing";

    // Use the most recently fired pixel
    const mostRecent = pixels
      .filter(p => p.last_fired_time)
      .sort((a, b) => new Date(b.last_fired_time) - new Date(a.last_fired_time))[0];

    if (!mostRecent || !mostRecent.last_fired_time) return "cold_start";

    const hoursSinceLastFire = (Date.now() - new Date(mostRecent.last_fired_time).getTime()) / (1000 * 60 * 60);

    if (hoursSinceLastFire <= 48) return "active";
    if (hoursSinceLastFire <= 168) return "stale"; // 7 days
    return "cold_start";
  } catch (error) {
    console.error("[Pixel Detection] Failed:", error.message);
    return "missing"; // Fail safe to most conservative status
  }
}
```

**Classification logic:**
- `active`: Pixel fired within last 48 hours -- can optimize for conversions
- `cold_start`: Pixel exists but no recent events (>7 days) -- use traffic optimization first
- `stale`: Pixel fired 2-7 days ago -- borderline, treat as cold start
- `missing`: No pixel found on the ad account -- traffic optimization only

### Pattern 2: Price Scraping Strategy (Hybrid)

**What:** Extract product prices from website pages during Brand Kit import
**When to use:** During `smartCrawlBrand()` execution

The recommended approach is a three-layer extraction strategy:

1. **Structured data first (free):** Parse the scraped markdown/HTML for JSON-LD `schema.org/Product` blocks. Most ecommerce platforms (Shopify, WooCommerce, Squarespace) embed these automatically. Look for `"@type": "Product"` with `"offers"` containing `"price"`.

2. **Firecrawl JSON extraction (4 credits/page):** If no structured data found, use Firecrawl's `scrape()` with `json` format and a Zod schema for product names and prices. This uses AI to find prices in unstructured content.

3. **AI markdown parsing (fallback):** Use `generateTextWithFallback("fast", ...)` to extract prices from the scraped markdown. This is the most flexible but least reliable approach.

**Price-to-product matching:** Match scraped prices to existing product assets using:
- **Image URL overlap:** If scraped image URL matches an asset's `source_url`, direct match
- **AI description matching:** Use the asset's `description` field (set during image classification) and the scraped product name to find fuzzy matches

### Pattern 3: Strategy Engine Pixel Integration

**What:** Strategy engine reads pixel status to choose campaign optimization
**When to use:** When `buildBusinessProfile()` is called during campaign planning

```javascript
// Updated BusinessProfile flow:
// 1. Read pixel_status from user_integrations.metadata
// 2. Map to isColdStart and hasPixel with more granularity

const pixelStatus = integration?.metadata?.pixel_status || "missing";
const hasPixel = pixelStatus === "active";
const isColdStart = pixelStatus !== "active"; // cold_start, stale, missing all = cold start
```

In `strategyEngine.js`, the existing cold start logic already handles this correctly -- `isColdStart = true` forces 1 broad ad set, which is the right strategy for all non-active pixel states. The key change is making `isColdStart` derived from actual pixel status rather than just "has an ad account connected."

### Anti-Patterns to Avoid
- **Separate products table:** User explicitly decided against this -- prices live on assets
- **Price enforcement in Brand Kit:** User explicitly decided against this -- missing prices are asked for in chat
- **Pixel status polling/cron:** User decided pixel detection runs once during connection only
- **Hardcoding pixel thresholds:** Use constants for the 48h/168h boundaries so they can be tuned

### Recommended File Structure for New/Modified Code

```
src/
├── services/
│   ├── meta/
│   │   └── pixel.js                    # NEW: detectPixelStatus()
│   └── scraping/
│       └── priceScraper.js             # NEW: extractPricesFromCrawl(), matchPricesToAssets()
├── lib/
│   ├── brand/
│   │   ├── schema.js                   # MODIFY: add price_cents to assetSchema
│   │   └── buildBrandKit.js            # MODIFY: select price_cents from assets
│   └── ads/
│       └── business/
│           └── BusinessProfile.js      # MODIFY: read pixel_status from metadata
├── components/
│   └── features/
│       ├── brand/
│       │   └── ProductImagesSection/
│       │       └── ProductImagesSection.jsx  # MODIFY: add inline price input
│       └── settings/
│           └── IntegrationsSection/
│               ├── IntegrationCard.jsx       # MODIFY: add pixel status badge
│               └── PixelStatusBadge.jsx      # NEW: badge + tooltip component
├── app/
│   └── api/
│       ├── integrations/
│       │   └── meta/
│       │       ├── callback/route.js         # MODIFY: add pixel detection
│       │       └── select-account/route.js   # MODIFY: add pixel detection
│       ├── brand-kit/
│       │   └── import/route.js               # MODIFY: add price scraping step
│       └── assets/
│           └── [id]/
│               └── price/route.js            # NEW: PATCH endpoint for inline price edit
supabase/
└── migrations/
    └── 20260303_foundation_pricing_pixel.sql  # NEW: all schema changes
```

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Product price extraction from web | Custom HTML parser for each ecommerce platform | JSON-LD structured data parsing + Firecrawl JSON extraction | Shopify, WooCommerce, Squarespace all emit `schema.org/Product` JSON-LD. Parsing this covers ~80% of ecommerce sites without platform-specific code |
| Price-to-product matching | Custom image comparison / visual matching | Match by source_url first, then AI text matching on descriptions | Images already have `source_url` and `description` from the import pipeline -- matching on these is simpler and more reliable than visual similarity |
| Pixel status UI | Custom tooltip implementation | Extend existing `IntegrationCard` patterns + Tailwind `group-hover` | The card already has status labels, action buttons, and conditional rendering |
| API version upgrade validation | Test suite for all endpoints | Incremental upgrade (change constant, test campaign creation manually) | The API is backward-compatible for standard operations. Advantage+ campaigns use the same creation path across v21-v25 |

**Key insight:** All five requirements extend existing patterns rather than creating new ones. The codebase already has the exact extension points identified in CONTEXT.md.

## Common Pitfalls

### Pitfall 1: Meta API Pixel Permissions
**What goes wrong:** The `adspixels` edge requires `ads_management` or `ads_read` permission on the ad account
**Why it happens:** Different permission scopes return different data from Meta API
**How to avoid:** Blot already requests `ads_management` and `ads_read` scopes during OAuth (verified in `buildAuthUrl` in `oauth.js`). These permissions are sufficient.
**Warning signs:** Empty `data` array when you expect pixels to exist

### Pitfall 2: Price in Cents Precision
**What goes wrong:** Storing prices as floats leads to rounding errors ($19.99 becomes 19.990000000000002)
**Why it happens:** IEEE 754 floating point
**How to avoid:** Store as `INTEGER` (cents) in DB, convert to dollars only for display. Use `price_cents` column name to make this obvious.
**Warning signs:** Prices displaying with many decimal places

### Pitfall 3: Meta API Version Jump
**What goes wrong:** Jumping from v21.0 to v25.0 could introduce breaking changes from intermediate versions
**Why it happens:** Each version deprecates different things
**How to avoid:** The breaking changes in v22-v25 are: (1) Advantage+ Creative standard enhancements bundle deprecated (v22) -- Blot doesn't use this, (2) `promotions` field replaced by `promotion_details` (v22) -- Blot doesn't use this, (3) ASC/AAC legacy creation deprecated (v24/v25) -- Blot uses standard campaign API, not ASC-specific APIs, (4) `metadata=1` query param deprecated (v25) -- Blot doesn't use this. The standard campaign/adset/ad CRUD operations are stable across versions.
**Warning signs:** 400 errors from Meta API after upgrade; check `error.code` and `error.subcode` for specific deprecation messages

### Pitfall 4: Pixel Detection Timing
**What goes wrong:** Detecting pixel during OAuth callback adds latency to an already slow redirect flow
**Why it happens:** OAuth callback already does: code exchange -> long-lived token -> fetch user + ad accounts -> DB insert -> redirect
**How to avoid:** For single-account users, pixel detection happens in the callback (one extra API call, ~200ms). For multi-account users, detection happens in `select-account` route (after user picks account). Both are acceptable latency additions.
**Warning signs:** OAuth flow taking >5 seconds total

### Pitfall 5: Price Scraping Match Failures
**What goes wrong:** Scraped prices don't match any existing product images, so prices are never applied
**Why it happens:** Product images and product prices might come from different pages, or image URLs don't match
**How to avoid:** Use a multi-signal matching approach: (1) exact source_url match, (2) product name from URL slug matching asset description, (3) AI-based fuzzy matching as fallback. Also, the user decision says to skip silently on failure -- so partial matches are fine.
**Warning signs:** Price scraping runs successfully but no assets get updated

### Pitfall 6: Stale Pixel Status
**What goes wrong:** Pixel status detected during connection becomes outdated (user installs/removes pixel later)
**Why it happens:** Detection runs once at connection time per user decision
**How to avoid:** This is acceptable per the user's decision. The status is a starting point for strategy, not a guarantee. Future improvement could re-check during campaign creation, but that's out of scope for Phase 1.
**Warning signs:** Strategy engine recommends traffic optimization for a user who actually has an active pixel

## Code Examples

### Meta Pixel Status Badge Component

```jsx
// PixelStatusBadge.jsx
// Source: Extends existing IntegrationCard pattern
const STATUS_CONFIG = {
  active: {
    color: "bg-emerald-500",
    label: "Pixel Active",
    tooltip: "Your Meta Pixel is active -- we can track purchases and optimize for sales.",
  },
  cold_start: {
    color: "bg-amber-400",
    label: "Pixel Cold Start",
    tooltip: "Your Meta Pixel hasn't sent events recently. We'll start with traffic campaigns to build signal.",
  },
  stale: {
    color: "bg-amber-400",
    label: "Pixel Stale",
    tooltip: "Your Meta Pixel hasn't fired in a few days. We'll use traffic optimization until it's active again.",
  },
  missing: {
    color: "bg-red-400",
    label: "No Pixel",
    tooltip: "No Meta Pixel detected. We'll optimize for link clicks instead of conversions.",
    helpUrl: "https://www.facebook.com/business/help/952192354843755",
  },
};
```

### Inline Price Input on Product Image Card

```jsx
// Inside ProductImagesSection, each image card gets:
<input
  type="number"
  step="0.01"
  min="0"
  placeholder="Price"
  value={img.price_cents ? (img.price_cents / 100).toFixed(2) : ""}
  onChange={(e) => handlePriceUpdate(img.id, Math.round(parseFloat(e.target.value) * 100))}
  className="w-20 text-xs px-1.5 py-0.5 border border-slate/20 rounded"
/>
```

### Price Extraction from JSON-LD

```javascript
// priceScraper.js - Extract prices from scraped content
function extractPricesFromJsonLd(markdown) {
  // JSON-LD blocks appear in markdown as code blocks or raw JSON
  const jsonLdRegex = /<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi;
  const prices = [];

  let match;
  while ((match = jsonLdRegex.exec(markdown)) !== null) {
    try {
      const data = JSON.parse(match[1]);
      const products = findProducts(data);
      products.forEach(p => {
        if (p.name && p.offers?.price) {
          prices.push({
            name: p.name,
            priceCents: Math.round(parseFloat(p.offers.price) * 100),
            currency: p.offers.priceCurrency || "USD",
            imageUrl: p.image?.[0] || p.image || null,
          });
        }
      });
    } catch { /* skip malformed JSON-LD */ }
  }
  return prices;
}

function findProducts(data) {
  if (Array.isArray(data)) return data.flatMap(findProducts);
  if (data?.["@type"] === "Product") return [data];
  if (data?.["@graph"]) return findProducts(data["@graph"]);
  return [];
}
```

### BusinessProfile Pixel Status Reading

```javascript
// Updated BusinessProfile.js - read pixel_status from metadata
const { data: integration } = await supabase
  .from("user_integrations")
  .select("access_token, ad_account_id, metadata")
  .eq("user_id", userId)
  .eq("platform", "meta")
  .eq("is_active", true)
  .not("ad_account_id", "is", null)
  .maybeSingle();

const pixelStatus = integration?.metadata?.pixel_status || "missing";
const hasPixel = pixelStatus === "active";
const isColdStart = pixelStatus !== "active";
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Meta API v21.0 | v25.0 is current latest | Feb 2026 | v21.0 was deprecated Sep 2025; must upgrade |
| `hasPixel = Boolean(token && account)` | Actual pixel detection via `adspixels` edge | This phase | Strategy engine gets real pixel data instead of connection proxy |
| ASC-specific campaign creation | Standard Advantage+ campaign API | v24/v25 (Oct 2025 - Feb 2026) | Blot's existing ADVANTAGE_PLUS campaign type uses the standard path, not the deprecated ASC path -- no migration needed |
| `smart_promotion_type` flag | `advantage_state` field | v25.0 | Blot doesn't set `smart_promotion_type`; standard campaigns automatically get `advantage_state` when configured with Advantage+ budget/audience/placement |

**Deprecated/outdated:**
- Meta API v21.0: Deprecated since Sep 2025. Must upgrade.
- Meta API v22.0, v23.0: Also deprecated or approaching deprecation. Go straight to v25.0.
- `promotions` field on ad creatives: Replaced by `promotion_details` in v22.0.
- `instagram_actor_id`: Replaced by `instagram_user_id` in v22.0.
- `metadata=1` query parameter: Deprecated in v25.0, removed May 2026.

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | None configured (per CLAUDE.md) |
| Config file | none -- see Wave 0 |
| Quick run command | `npm run lint` |
| Full suite command | `npm run build` |

### Phase Requirements -> Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| BRND-01 | Price field on assets, margin on business_profiles | manual | Verify via UI: Brand Kit shows price inputs on product images | No |
| BRND-02 | Scraping fills prices on matching assets | manual | Import a known ecommerce site and verify prices populate | No |
| BRND-03 | Pixel detected and displayed after Meta connect | manual | Connect Meta account, check IntegrationCard for badge | No |
| BRND-04 | pixel_status stored in metadata | manual | Check Supabase `user_integrations.metadata` after connect | No |
| BRND-05 | Meta API v25.0 upgrade works | manual | Create a test campaign via chat, verify no deprecation errors | No |

### Sampling Rate
- **Per task commit:** `npm run lint && npm run build`
- **Per wave merge:** `npm run build` (production build catches type issues)
- **Phase gate:** Manual verification of all 5 requirements against success criteria

### Wave 0 Gaps
- No test framework configured in this project
- All verification is manual (lint + build + UI testing)
- This is acceptable given the project's current state and scope of Phase 1 changes

## Open Questions

1. **Firecrawl HTML vs Markdown for JSON-LD extraction**
   - What we know: Firecrawl returns both `markdown` and `html` formats. JSON-LD blocks are in `<script>` tags which appear in HTML but may be stripped from markdown.
   - What's unclear: Whether the current `scrapeWithScreenshot` (which requests `html` format) preserves JSON-LD script tags
   - Recommendation: Request `html` format alongside markdown during crawl; parse HTML for JSON-LD. The import route already uses HTML format.

2. **Meta API v25.0 OAuth dialog URL**
   - What we know: `buildAuthUrl()` hardcodes `v21.0` in the Facebook dialog URL. The Graph API version in the dialog URL should match the API version used for token exchange.
   - What's unclear: Whether using v25.0 in the dialog URL requires any additional app review or permissions
   - Recommendation: Update dialog URL to v25.0 alongside the API base URL. No additional permissions needed -- the scopes (`ads_management`, `ads_read`, `business_management`) are unchanged.

3. **Profit margin input location in UI**
   - What we know: Margin is business-level (on `business_profiles`), not per product
   - What's unclear: Where in the Brand Kit UI should the margin input appear? Top of the page? In a settings section?
   - Recommendation: Add a small "Business Margins" section at the top of the Brand Kit page, above ProductImagesSection. One input field for profit margin percentage.

## Sources

### Primary (HIGH confidence)
- **Codebase analysis** - `oauth.js`, `asyncCopy.js`, `BusinessProfile.js`, `strategyEngine.js`, `buildBrandKit.js`, `schema.js`, `smartCrawl.js`, `firecrawl.js`, `IntegrationCard.jsx`, `ProductImagesSection.jsx`, callback/select-account routes
- **Meta API version deprecation timeline** - v21.0 deprecated Sep 2025, v25.0 released Feb 2026

### Secondary (MEDIUM confidence)
- [Swipe Insight - Marketing API v22.0 changes](https://web.swipeinsight.app/posts/marketing-api-v22-0-brings-changes-to-advantage-plus-creative-features-14108) - Advantage+ Creative deprecation details
- [PPC Land - Meta deprecates legacy campaign APIs](https://ppc.land/meta-deprecates-legacy-campaign-apis-for-advantage-structure/) - ASC/AAC deprecation and Advantage+ migration path
- [Swipe Insight - Graph API v25 and Marketing API v25](https://web.swipeinsight.app/posts/facebook-launches-graph-api-v25-and-marketing-api-v25-updates-22544) - v25.0 release details
- [Releasebot - Graph API release notes](https://releasebot.io/updates/meta/graph-api) - Version timeline
- [Social Media Today - Marketing API updates](https://www.socialmediatoday.com/news/meta-updates-marketing-api-to-align-with-latest-ad-shifts/812648/) - v24/v25 overview

### Tertiary (LOW confidence)
- Meta `adspixels` endpoint fields (`last_fired_time`, `creation_time`) - confirmed via community documentation and SDK issues; official docs not directly accessible but field names are well-established
- Firecrawl JSON extraction format (4 credits/page) - confirmed via [Firecrawl scrape docs](https://docs.firecrawl.dev/features/scrape) and SDK source code analysis

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH - all libraries already in project, no new dependencies
- Architecture: HIGH - all extension points identified and verified in codebase
- Meta API upgrade: HIGH - breaking changes documented and verified against Blot's usage patterns
- Pixel detection: MEDIUM - `adspixels` endpoint fields verified via multiple sources but official Meta docs not directly accessible; the endpoint and fields are well-established
- Price scraping: MEDIUM - JSON-LD approach is well-proven for ecommerce; matching scraped prices to assets needs implementation-time validation
- Pitfalls: HIGH - all identified from direct codebase analysis and API documentation

**Research date:** 2026-03-03
**Valid until:** 2026-04-03 (30 days -- Meta API versions are stable for 2+ year cycles once released)
