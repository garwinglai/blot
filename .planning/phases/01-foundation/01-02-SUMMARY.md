---
phase: 01-foundation
plan: 02
subsystem: api, ui, strategy
tags: [meta-pixel, oauth, strategy-engine, integration-ui]

# Dependency graph
requires:
  - phase: 01-foundation
    provides: "Meta OAuth callback and select-account routes, IntegrationCard component, BusinessProfile, strategyEngine"
provides:
  - "detectPixelStatus() service classifying pixels as active/cold_start/stale/missing"
  - "PixelStatusBadge component with colored dot, label, and hover tooltip"
  - "Real pixel_status stored in user_integrations.metadata during OAuth flow"
  - "BusinessProfile.pixelStatus, hasPixel, and isColdStart derived from actual pixel data"
affects: [campaign-creation, strategy-engine, integration-settings]

# Tech tracking
tech-stack:
  added: []
  patterns: ["Meta Graph API pixel detection via adspixels endpoint", "Fail-safe pixel classification defaulting to 'missing'"]

key-files:
  created:
    - src/services/meta/pixel.js
    - src/components/features/settings/IntegrationsSection/PixelStatusBadge.jsx
  modified:
    - src/app/api/integrations/meta/callback/route.js
    - src/app/api/integrations/meta/select-account/route.js
    - src/components/features/settings/IntegrationsSection/IntegrationCard.jsx
    - src/components/features/settings/IntegrationsSection/index.js
    - src/lib/ads/business/BusinessProfile.js
    - src/lib/ads/strategy/strategyEngine.js

key-decisions:
  - "Pixel detection fails safe to 'missing' status on API errors -- most conservative optimization path"
  - "Cold start, stale, and missing statuses all force traffic optimization (isColdStart=true)"
  - "Active threshold: 48 hours; stale threshold: 7 days -- aligns with Meta's event freshness model"

patterns-established:
  - "Pixel status as stored metadata: detect once at OAuth time, read from DB for strategy decisions"
  - "Integration badge pattern: conditional rendering on IntegrationCard based on platform + metadata"

requirements-completed: [BRND-03, BRND-04]

# Metrics
duration: 4min
completed: 2026-03-04
---

# Phase 1 Plan 2: Meta Pixel Detection Summary

**Meta Pixel status detection during OAuth with PixelStatusBadge UI and strategy engine wiring for accurate conversion optimization decisions**

## Performance

- **Duration:** 4 min
- **Started:** 2026-03-04T06:36:46Z
- **Completed:** 2026-03-04T06:41:00Z
- **Tasks:** 2
- **Files modified:** 8

## Accomplishments
- Pixel detection service that classifies Meta Pixels as active/cold_start/stale/missing using the Graph API adspixels endpoint
- Pixel status stored in user_integrations.metadata during both single-account and multi-account OAuth flows
- PixelStatusBadge with colored dot, label, hover tooltip, and "Set up Pixel" link for missing status
- BusinessProfile and strategy engine now use real pixel data instead of inferring from connection state

## Task Commits

Each task was committed atomically:

1. **Task 1: Pixel detection service + OAuth flow integration** - `a25718d` (feat)
2. **Task 2: Pixel status badge UI + strategy engine wiring** - `86c2412` (feat)

## Files Created/Modified
- `src/services/meta/pixel.js` - detectPixelStatus() service using Meta Graph API adspixels endpoint
- `src/components/features/settings/IntegrationsSection/PixelStatusBadge.jsx` - Colored badge with tooltip for 4 pixel statuses
- `src/app/api/integrations/meta/callback/route.js` - Added pixel detection for single-account OAuth flow
- `src/app/api/integrations/meta/select-account/route.js` - Added pixel detection for multi-account selection
- `src/components/features/settings/IntegrationsSection/IntegrationCard.jsx` - Renders PixelStatusBadge for connected Meta integrations
- `src/components/features/settings/IntegrationsSection/index.js` - Added PixelStatusBadge to barrel exports
- `src/lib/ads/business/BusinessProfile.js` - Reads real pixel_status from metadata, adds pixelStatus to profile
- `src/lib/ads/strategy/strategyEngine.js` - Updated reasoning text to reference pixel status explicitly

## Decisions Made
- Pixel detection fails safe to "missing" on API errors -- ensures the most conservative optimization path (traffic instead of conversions)
- All non-active statuses (cold_start, stale, missing) treated as cold start for strategy -- avoids optimizing for conversions without sufficient pixel data
- Active threshold set at 48 hours, stale at 7 days -- matches Meta's own event freshness windows
- Used integration.id (not integration.platform) for Meta check in IntegrationCard, matching the data shape from groupIntegrations()

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
- Pre-existing build error (pages-manifest.json ENOENT) on the branch affects `npm run build` during "Collecting page data" phase. Compilation succeeds and lint passes cleanly. This is not introduced by plan 01-02 changes.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Pixel status infrastructure is complete and ready for campaign creation flows to consume
- Strategy engine accurately reflects pixel health for optimization decisions
- IntegrationCard visually communicates pixel status to users

## Self-Check: PASSED

- FOUND: src/services/meta/pixel.js
- FOUND: src/components/features/settings/IntegrationsSection/PixelStatusBadge.jsx
- FOUND: a25718d (Task 1 commit)
- FOUND: 86c2412 (Task 2 commit)
- FOUND: 01-02-SUMMARY.md

---
*Phase: 01-foundation*
*Completed: 2026-03-04*
