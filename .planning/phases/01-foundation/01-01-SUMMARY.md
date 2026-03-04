---
phase: 01-foundation
plan: 01
subsystem: database, brand, api
tags: [supabase, meta-api, brand-kit, pricing, zod]

# Dependency graph
requires: []
provides:
  - "price_cents column on assets table for per-product pricing"
  - "profit_margin_percent column on business_profiles for business-level margin"
  - "PATCH /api/assets/[id]/price endpoint for inline price editing"
  - "Profit margin input in Brand Kit Business Context section"
  - "Brand Kit schema with pricing fields (assetSchema.price_cents, brandKitSchema.profit_margin_percent)"
  - "Meta API v25.0 across all integration files"
affects: [02-intake-rewrite, 03-creative-pipeline]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Inline price editing via PATCH endpoint + optimistic UI"
    - "Sub-component pattern for product image cards (ProductImageCard)"

key-files:
  created:
    - "supabase/migrations/20260303_foundation_pricing_pixel.sql"
    - "src/app/api/assets/[id]/price/route.js"
    - "src/components/features/brand/ProductImagesSection/ProductImageCard.jsx"
  modified:
    - "src/lib/brand/schema.js"
    - "src/lib/brand/buildBrandKit.js"
    - "src/components/features/brand/ProductImagesSection/ProductImagesSection.jsx"
    - "src/services/integrations/meta/oauth.js"
    - "src/services/meta/campaigns/asyncCopy.js"
    - "src/app/api/integrations/meta/disconnect/route.js"
    - "src/components/features/brand/BusinessContextSection/BusinessContextSection.jsx"
    - "src/app/api/brand-kit/route.js"

key-decisions:
  - "Used sub-component ProductImageCard to keep ProductImagesSection under 80 lines"
  - "Price input saves on blur/enter via PATCH to avoid excessive API calls"

patterns-established:
  - "Inline PATCH editing: client component holds local state, saves on blur via dedicated PATCH endpoint"
  - "ProductImageCard as reusable sub-component within ProductImagesSection folder"

requirements-completed: [BRND-01, BRND-05]

# Metrics
duration: 6min
completed: 2026-03-04
---

# Phase 1 Plan 01: Foundation Pricing & Meta v25.0 Summary

**Per-product price_cents column, profit margin input in Brand Kit, and Meta API upgrade from v21.0 to v25.0 across all integration files**

## Performance

- **Duration:** 6 min
- **Started:** 2026-03-04T06:36:43Z
- **Completed:** 2026-03-04T06:43:23Z
- **Tasks:** 3
- **Files modified:** 11

## Accomplishments
- Database migration adds price_cents (integer) on assets and profit_margin_percent (numeric) on business_profiles
- Product image cards in Brand Kit show inline "$" price input that persists via PATCH endpoint
- Business Context section includes profit margin percentage input wired through existing Brand Kit API save flow
- All Meta API references upgraded from v21.0 to v25.0 (oauth.js, asyncCopy.js, disconnect route)
- Brand Kit schema and buildBrandKit return pricing data end-to-end

## Task Commits

Each task was committed atomically:

1. **Task 1: Database migration + Brand Kit schema + buildBrandKit update** - `4bea1fc` (feat)
2. **Task 2: Product price inline input + PATCH endpoint + Meta API v25.0 upgrade** - `111dcb1` (feat)
3. **Task 3: Profit margin input in Business Context + Brand Kit API wiring** - `66cdbd3` (feat)

## Files Created/Modified
- `supabase/migrations/20260303_foundation_pricing_pixel.sql` - ALTER TABLE for price_cents and profit_margin_percent
- `src/lib/brand/schema.js` - Added price_cents to assetSchema, profit_margin_percent to brandKitSchema
- `src/lib/brand/buildBrandKit.js` - Select and return pricing fields in both buildBrandKit functions
- `src/app/api/assets/[id]/price/route.js` - PATCH endpoint for inline price editing
- `src/components/features/brand/ProductImagesSection/ProductImageCard.jsx` - Sub-component with price input
- `src/components/features/brand/ProductImagesSection/ProductImagesSection.jsx` - Refactored to use ProductImageCard
- `src/services/integrations/meta/oauth.js` - META_API_VERSION v21.0 -> v25.0, buildAuthUrl dialog URL updated
- `src/services/meta/campaigns/asyncCopy.js` - META_API_VERSION v21.0 -> v25.0
- `src/app/api/integrations/meta/disconnect/route.js` - Hardcoded v21.0 -> v25.0 in permissions URL
- `src/components/features/brand/BusinessContextSection/BusinessContextSection.jsx` - Profit margin input field
- `src/app/api/brand-kit/route.js` - GET/POST handlers read and write profit_margin_percent

## Decisions Made
- Used sub-component ProductImageCard to keep file sizes under 80 lines per project convention
- Price input saves on blur/enter rather than on every keystroke to reduce API calls

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
- Stale `.next` cache caused `pages-manifest.json` ENOENT build error unrelated to changes -- resolved by clearing build artifacts

## User Setup Required

None - no external service configuration required. Database migration should be applied to Supabase.

## Next Phase Readiness
- Pricing columns ready for downstream plan-document and intake work
- Meta API v25.0 upgrade complete, unblocking any new Meta API feature usage
- Brand Kit schema includes all pricing fields for AI context injection

## Self-Check: PASSED

All 11 files verified present. All 3 task commits verified (4bea1fc, 111dcb1, 66cdbd3).

---
*Phase: 01-foundation*
*Completed: 2026-03-04*
