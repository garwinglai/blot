# Phase 1: Foundation - Context

**Gathered:** 2026-03-03
**Status:** Ready for planning

<domain>
## Phase Boundary

Meta API compliance audit, pixel detection, and Brand Kit product data. This phase builds the infrastructure that downstream phases (intake, planning, strategy) depend on: product pricing for AOV/margin calculations, pixel status for strategy decisions, and a verified Meta API version.

</domain>

<decisions>
## Implementation Decisions

### Product pricing in Brand Kit
- Price attaches to individual product image assets (not a separate product catalog)
- One profit margin % set at the business level (on `business_profiles`), not per product
- Price field appears inline on each product image card in the existing ProductImagesSection
- No enforcement for missing prices in Brand Kit — Blot asks for prices in chat during campaign planning if a selected product has no price set

### Price scraping experience
- Scraped prices auto-fill silently onto matching product images — no confirmation step
- If prices can't be found on the website, skip silently — no error or warning shown
- Price scraping runs during initial Brand Kit import AND anytime the user updates their website URL or triggers a brand refresh

### Pixel status communication
- Colored status badge on the existing Meta integration card (green = Active, yellow = Cold Start, red = Missing)
- Tooltip on hover explains what the status means for their ads (e.g., "Your Meta Pixel is active — we can track purchases and optimize for sales")
- If pixel is missing, include a link to Meta's pixel setup guide alongside the badge; Blot adapts strategy internally regardless
- Pixel detection runs once during Meta account connection (in the OAuth callback after account selection)

### Claude's Discretion
- Meta API version upgrade approach (v21.0 → v22.0+) and validation strategy
- Price-to-image matching algorithm during scraping (AI-based, page-level, or hybrid)
- Strategy engine implementation for pixel-driven decisions (conversion vs traffic optimization)
- Exact tooltip text, badge styling, and color values
- Database migration approach (new columns vs JSONB fields)

</decisions>

<specifics>
## Specific Ideas

No specific requirements — open to standard approaches.

</specifics>

<code_context>
## Existing Code Insights

### Reusable Assets
- `ProductImagesSection.jsx`: Displays product images with category labels — extend with inline price field
- `IntegrationCard.jsx`: Shows Meta connection status — extend with pixel badge
- `smartCrawl.js`: Multi-page brand crawling already visits product pages for images — extend to extract pricing
- `BusinessProfile.js`: Assembles business context with `hasPixel` flag — update to use actual pixel status
- `brandKitSchema` (Zod): Canonical Brand Kit shape — extend with pricing fields

### Established Patterns
- Brand Kit data flows through `buildBrandKit.js` → Supabase → `brandKitSchema` validation
- Meta API calls use `createMetaClient(accessToken).request(endpoint)` pattern in `oauth.js`
- Strategy engine reads `BusinessProfile` and outputs campaign recommendations
- Scraping uses streaming SSE responses via `/api/brand-kit/import` route

### Integration Points
- `business_profiles` table: Add `profit_margin_percent` column
- `assets` table: Add `price_cents` column for per-product pricing
- `user_integrations.metadata`: Add `pixel_status` field after OAuth callback
- `strategyEngine.js`: Read actual pixel status instead of just account connection check
- Meta API version constant in `oauth.js` (line 6) and `asyncCopy.js` (line 11)

</code_context>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope.

</deferred>

---

*Phase: 01-foundation*
*Context gathered: 2026-03-03*
