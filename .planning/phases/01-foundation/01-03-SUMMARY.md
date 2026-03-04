---
phase: 01-foundation
plan: 03
subsystem: scraping, api, brand
tags: [firecrawl, json-ld, price-scraping, ai-extraction, brand-kit]

# Dependency graph
requires:
  - "01-01: price_cents column on assets table"
provides:
  - "extractPricesFromCrawl function for JSON-LD + AI price extraction"
  - "matchPricesToAssets function for multi-signal price-to-asset matching"
  - "Automatic price scraping during Brand Kit import flow"
affects: [02-intake-rewrite, 03-creative-pipeline]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Three-layer price extraction: JSON-LD structured data, AI markdown parsing, silent fallback"
    - "Multi-signal asset matching: image URL, URL slug, name-description overlap"

key-files:
  created:
    - "src/services/scraping/priceScraper.js"
  modified:
    - "src/app/api/brand-kit/import/route.js"
    - "src/services/scraping/firecrawl.js"
    - "src/services/scraping/smartCrawl.js"

key-decisions:
  - "Skipped Firecrawl JSON extraction layer (would cost 4 extra credits/page, two-layer approach covers most cases)"
  - "Passed HTML through from Firecrawl scrapeWithScreenshot to enable JSON-LD parsing"

patterns-established:
  - "Silent-fail pattern: price scraping wraps all operations in try/catch returning empty results on error"
  - "JSON-LD product extraction: regex-based script tag parsing with @graph array handling"

requirements-completed: [BRND-02]

# Metrics
duration: 3min
completed: 2026-03-04
---

# Phase 1 Plan 03: Price Scraping Summary

**Product price scraper with JSON-LD structured data extraction, AI markdown fallback, and multi-signal asset matching integrated into Brand Kit import pipeline**

## Performance

- **Duration:** 3 min
- **Started:** 2026-03-04T06:46:46Z
- **Completed:** 2026-03-04T06:49:34Z
- **Tasks:** 2
- **Files modified:** 4

## Accomplishments
- Price scraper service extracts product prices from crawled website data via JSON-LD structured data (covers Shopify, WooCommerce, Squarespace) with AI markdown parsing fallback
- Multi-signal matching algorithm links scraped prices to existing product assets by image URL, URL slug, and name-description word overlap
- Brand Kit import route calls price scraping after image classification, writing matched prices to assets.price_cents column
- All failures handled silently -- no user-facing errors for price scraping issues

## Task Commits

Each task was committed atomically:

1. **Task 1: Price scraper service** - `e3cdcb0` (feat)
2. **Task 2: Wire price scraping into Brand Kit import route** - `9cbb0d4` (feat)

## Files Created/Modified
- `src/services/scraping/priceScraper.js` - Price extraction (JSON-LD + AI) and multi-signal asset matching
- `src/app/api/brand-kit/import/route.js` - Added price scraping step after image classification
- `src/services/scraping/firecrawl.js` - Pass HTML through from scrapeWithScreenshot return
- `src/services/scraping/smartCrawl.js` - Include HTML in homepage crawl result object

## Decisions Made
- Skipped third extraction layer (Firecrawl JSON extraction) to save 4 credits per page -- JSON-LD + AI covers most ecommerce sites
- Added HTML passthrough from Firecrawl to smartCrawl to enable JSON-LD script tag parsing (plan required HTML access)

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Added HTML passthrough in firecrawl.js and smartCrawl.js**
- **Found during:** Task 1 (Price scraper service)
- **Issue:** scrapeWithScreenshot requested HTML format from Firecrawl but did not include it in return value; smartCrawl did not pass HTML to homepage object
- **Fix:** Added `html: result.html || null` to scrapeWithScreenshot return and `html: homepageResult.html || null` to smartCrawl homepage object
- **Files modified:** src/services/scraping/firecrawl.js, src/services/scraping/smartCrawl.js
- **Verification:** Build passes, HTML available in crawl result for JSON-LD parsing
- **Committed in:** e3cdcb0 (Task 1 commit)

---

**Total deviations:** 1 auto-fixed (1 blocking)
**Impact on plan:** HTML passthrough was necessary for JSON-LD extraction to work. No scope creep.

## Issues Encountered
None

## User Setup Required
None - no external service configuration required. Uses existing Firecrawl and AI infrastructure.

## Next Phase Readiness
- Price scraping integrated into Brand Kit import -- runs on both initial import and refresh
- assets.price_cents populated automatically for matching products
- All Phase 1 Foundation plans complete -- ready for Phase 2 (Intake Rewrite)

## Self-Check: PASSED

All 4 files verified present. All 2 task commits verified (e3cdcb0, 9cbb0d4).

---
*Phase: 01-foundation*
*Completed: 2026-03-04*
