# Retire the two-step creative flow

**Goal:** the one-shot (`build_campaign`) is the only creative flow. Angles are agreed in the planning chat, one "yes" builds the brief + every creative. No "Build the ads" button, no separate creative-phase conversation. Plan-only ("just the plan") is KEPT but its build action routes to the one-shot, never the old convo.

## Status
- **DONE — Step 1:** `UNIFIED_CREATIVE_BUILD_ENABLED` flipped to **default-on** kill-switch (`!== "false"`) in `creativePhase/flag.js`. One-shot is live for everyone; two-step only runs if forced off. Build green.
- **PENDING:** delete the two-step-only code + rewire plan-only build.

## Verified classification (from dependency audit — SHARED = one-shot depends on it, do NOT delete)

**SHARED (keep — one-shot reuses):** all of `creativePhase/generation/*` (generateOneCreative, buildCohortCreatives, seedCohort, generateSingleAd, generateVisualConcept, buildAdPrompt, buildVisualConceptPrompt, frameworks, fewShotExamples, metaLimits, sanitizeCopy, regenerateAd/Fields, …), `creativePhase/buildCreativePhaseContext.js`, `phaseState.js`, `budgetMath.js`, `curation/*`, `tools/sharedHelpers.js`, `tools/proposeCreativePlan.js` (schemas), the field-revision/asset-upload/regenerate tools.

**CLEAN DELETE (two-step-only — verify no other importer immediately before rm):**
1. `simple/buildSimpleCreativePrompt.js` (creative-phase chat persona)
2. `simple/buildSimpleCreativeTools.js` (creative-phase tool set)
3. `creativePhase/tools/generateCreative.js` (one-at-a-time tool)
4. `syntheticTriggers/creativePhaseStart.js`
5. `app/api/blot/creative-phase/start/route.js`
6. `contextBlocks/creativePhase.js` (ANGLE_NARRATION_FORMAT, renderAnchorBlock) — grep planning code first
7. `contextBlocks/loadCreativePhase.js` (loadCreativePhaseContext)
8. `simple/__tests__/lockCreativeAngles.test.js`

**LAND MINES (surgical edits, NOT deletion — mixed exports):**
- `simple/generateCreativeSet.js` — KEEP `seedCreativesFromAngles` + `distributeAdsAcrossAngles` (imported by `buildCampaign.js`). DELETE `createLockCreativeAnglesTool(Raw)` (two-step only).
- `creativePhase/tools/generateRemainingCreatives.js` — KEEP the unified branch (calls `buildCohortCreatives`). DELETE the legacy sequential loop. Confirm its only registration is `buildSimpleCreativeTools` (being deleted) → if so the whole file may be orphaned; verify before deciding delete-vs-trim.

**Routing to remove:**
- `runBlot.js` — the `simpleCreative = !!creativePhase` branch (buildSimpleCreativePrompt / buildSimpleCreativeTools).
- `app/api/chat/stream/route.js` — the `loadCreativePhaseContext` call + the `metadata.campaign_id` creative-phase pin.

**UI:**
- `WizardFooter.jsx` — remove the "Build the ads" step; footer becomes Plan → Review → Launch.
- `CampaignDetailContent.jsx` — remove `handleStartCreatives` (the `/api/blot/creative-phase/start` POST + chat directive).

## Plan-only rewire (user chose: keep plan-only, wire to one-shot)
A plan-only brief (from `propose_plan_document`) has no agreed angles, so "build it" must route through the PLANNING persona (which has `build_campaign`), NOT a creative-phase convo. Simplest: the plan-only build affordance dispatches a planning-chat directive ("build the ads for this plan") → Blot works out angles in the planning chat → `build_campaign` one-shots. No creative-phase persona. Needs the directive to carry plan context + the planning prompt to handle "build from this existing plan."

## Safe order
1. ✅ Flip flag default-on.
2. Remove routing (runBlot simpleCreative branch + route.js loadCreativePhaseContext/pin) so the creative-phase convo can't spin up. Build.
3. Delete the 8 clean-delete files. Build + tests.
4. Surgical edits to the 2 land mines. Build + tests.
5. UI: remove button/handler; rewire plan-only build to a planning-chat directive. Build + manual check.
6. Delete this doc + the creative-phase diet becomes moot (buildSimpleCreativePrompt deleted).
