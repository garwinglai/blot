# BLOT-VIDEO-CAROUSEL-PLAN

Living SoT for extending Blot's creative pipeline beyond static images to
**carousels** and **video** (user-provided + AI product-motion), with
AI avatar/true-UGC deliberately last.

Status legend: ⬜ not started · 🔨 in progress · ✅ shipped

---

## Why

Today the pipeline is static-image-only end to end. Generation can already
make reels, but video is gated out of cohort → plan → Meta push, and carousel
doesn't exist anywhere. Users can now drag/`#`-tag videos into chat, so the
input side is ready; the output side (plan → Meta) is the gap.

**Format verdict (2026 state of the art):**
- Carousel — fully solved (just N static images we already make). Smallest lift.
- AI product-motion video — good enough (Kling 3 / Veo 3.1 on Fal, ~$0.30–0.70/clip).
  Ship as "living product photo," not as narrative UGC.
- User-provided video → plan — no generation risk, highest ROI.
- AI avatar / true-UGC — weakest (hands + product consistency, lip-sync).
  Testing-grade only, behind a flag, LAST.

## Decisions locked

1. **One typed-media creative.** Each creative row gains `media_type`
   (`image` | `video` | `carousel`) + a media payload. Extends
   `cohortDraftShape.js`; promotes the existing `media_type` metadata
   breadcrumb in `bridgeToExperiments.js` to a real column. One push
   dispatcher branches on `media_type`. No parallel per-format tables.
2. **Deterministic composite overlay for in-video hook text.** The video
   model generates clean motion; a deterministic compositor burns in hook
   text (crisp, editable, A/B-able). Never let the model render text.

## Current-state map (verified)

- Generation: `src/services/fal/models.js` — `IMAGE_GEN_MODELS` (image) +
  `REEL_MODELS` (Seedance/Kling3/Veo3, image→video, forced 9:16, ALREADY EXISTS).
- Creative shape (SoT): `src/lib/ads/cohortDraft/cohortDraftShape.js` — row has
  `asset_id`, `asset_variants` (1:1/4:5/9:16 crops of ONE image), `provided_image`,
  `placements`. No video/carousel field.
- Bridge: `src/lib/ads/cohortDraft/bridgeToExperiments.js` — stamps
  `media_type: video|image` into `generated_ads.metadata` (breadcrumb only, ~:240).
- Push: `src/services/meta/campaigns/push.js` — `pushFixedCreatives` /
  `pushDcoCreatives`, both image-only. Choke point: `src/services/meta/ads/write.js`
  (`buildLinkAdSpec`, `createCreative`, `addCreativeToAdSet`, `uploadAdImage`).
  `buildAssetFeedSpec.js` = DCO images[] only. `placementCustomization.js` =
  crops of one image.
- Video gating: `creativePhase/generation/seedCohort.js` `applyAssetMapping`
  rejects video asset ids; `build_campaign` reports via `assetNote`
  ("video ads not supported yet").
- Video vision: only `simple/critiqueCreative.js` → `analyzeVideoCreative.js`
  (Gemini, ~1fps + audio, TEXT summary, ~18MB inline cap). Main creative vision
  pass `creativePhase/vision/describeProvidedImages.js` SKIPS video.
- Product image: `src/lib/ai/shared/productImages.js` `fetchProductGrounding` —
  product image = locked seed for generation.
- Analysis add-creative: `analyst/tools/proposeCreative.js` → `addCreativeToAdSet`
  (single image only).

## Meta API notes (for push builders)

- **Carousel** = `object_story_spec.link_data.child_attachments[]`, each
  `{ link, image_hash, name, description, call_to_action }`; `link_data` keeps a
  top-level `link` + `message`. Optional `multi_share_end_card`,
  `multi_share_optimized`. 2–10 cards.
- **Video** = `object_story_spec.video_data { video_id, image_hash (thumbnail,
  REQUIRED), message, title, link_description, call_to_action }`. Video must be
  uploaded to `/{account}/advideos` first (ASYNC — poll `processing_status`
  until `ready` before creating the creative). Thumbnail from a frame or Meta's
  generated thumbnails.

---

## Slices

### Slice 1 — Carousel (own spine) ✅ COMPLETE (2026-07-20)
- ✅ `cohortDraftShape.js`: `media_type` (default `image`) + `cards[]`
  (`{ asset_id, headline, description, cta, landing_url }`, 2–10). Carousel-aware
  `isRowFilled` (asset = ≥2 image cards; copy = shared primary only). +8 tests.
- ✅ Meta: `buildCarouselAdSpec` + `addCarouselToAdSet` in `write.js`
  (`child_attachments`, per-card link/CTA, drops image-less cards). +5 tests.
- ✅ Push dispatcher: `push.js` branches on `media_type` BEFORE any single-image
  spec; uploads each card to a durable hash, per-card UTMs, refuses <2-card carousel.
- ✅ Bridge: `bridgeToExperiments.js` resolves each card's asset_id → signed URL,
  sets primary image_url to card[0] (passes readyAds filter). +2 tests.
- ✅ Editor UI: `MediaTypeField` (format toggle, seeds card 1 from current image),
  `CarouselCardsField` (add/remove/reorder, per-card image+headline+description),
  `CarouselAdPreview` (swipeable track). Wired into CreativeEditableFields +
  CreativePreviewArea. PATCH route already accepted media_type/cards via
  WRITABLE_ROW_KEYS; useFieldSaver bypasses the hook's ROW_KEYS guard.
- ✅ Analysis: `proposeCreative` optional `cards` (2–10) → media_type=carousel
  payload; `executeAddCreative` branches to `addCarouselToAdSet`;
  `CampaignActionApprovalCard` renders a card-thumbnail strip.
- ✅ Preview polish (dogfood feedback): FB/IG feed tabs (`CAROUSEL_TABS`, per-card
  CTA cards vs single CTA bar + caption); left/right swipe arrows on both feeds
  (`CarouselTrack`); skeleton loading on thumbnails (`ThumbImage`) + a
  field-area skeleton + optimistic pill highlight while the format PATCH is in
  flight (the real lag = server round-trip, 2 PATCHes when seeding a carousel).
- ✅ DOGFOOD-VERIFIED in-app 2026-07-20 (authoring + Meta push confirmed).
- No AI risk — reuses existing image generation for each card.
- Follow-up (not blocking): per-card CTA in the editor UI (data model + push
  already support it; editor exposes shared CTA only); carousel A/B against
  single-image in the analyzer.

### Slice 2 — Video spine plumbing (shared foundation) ✅ CORE DONE (2026-07-26)
- ✅ NO migration — video rides `generated_ads.metadata` (`media_type:'video'` +
  `video_url`), same pattern as carousel. Deploy gate avoided.
- ✅ Meta: `buildVideoAdSpec` (`video_data`: video_id + REQUIRED thumbnail;
  title=headline, link_description=desc), `uploadAdVideo` (`/advideos` via
  `file_url`, polls `status.video_status` to `ready`, bounded timeout),
  `fetchVideoThumbnail` (Meta auto-thumbnail), `addVideoToAdSet` (analysis path).
  +4 tests on the pure spec.
- ✅ Push dispatcher: `isVideo` branch (upload+poll → thumbnail → video_data),
  BEFORE the image path so a clip never hits /adimages.
- ✅ Bridge: `metadata.video_url` for video assets (image_url also carries it so
  readyAds passes).
- ✅ Un-gate `applyAssetMapping`: videos bind as drop-in (use forced to drop_in);
  rejectedVideos always []. Tests rewritten. Prompt (`buildSimplePrompt`) now
  tells Blot to bind video as drop_in; `buildCampaign` "not supported" note removed.
- ⏳ DEFERRED to Slice 3: generalize `describeProvidedImages` video vision (so
  Blot writes copy/angles from the clip's content) + an explicit "Video" format
  in the editor. Not needed for drop-in push, which works via the chat path today.
- ✅ LIVE-VERIFIED (2026-07-31): real video pushed to Meta successfully via the
  `/advideos` upload+poll path. Video ad landed as a video. Watch the 5-min
  Vercel ceiling if a single push ever carries multiple videos (each polls to
  ready sequentially).

### Slice 3 — User-provided video → plan ✅ DONE (2026-07-31)
- ✅ Video content read: `describeProvidedVideo.js` (NEW) watches the clip on the
  router's `video` chain (Gemini, same as analyzeVideoCreative), parses a compact
  DEPICTS / LEADS_WITH / TEXT_OVERLAY read. Inline-only (~18MB cap); any
  failure/oversize degrades to null content (Blot still binds drop_in, writes copy
  blind). Wired into `describeProvidedImages` video branch (was a null synthetic
  row) — cached once per video per conversation like the image read. ad_ready
  STAYS false so no image path can bind a video as a still.
- ✅ Prompts now use the read: `buildSimplePrompt` (live one-shot) video branch
  went from "you can't view its contents, don't describe what's inside" →
  "write the ad's copy to match what's in the clip" (with leads_with angle),
  falling back to binding-only when the read came up empty. `buildSimpleCreativePrompt`
  `renderSharedImages` got a video branch (was mislabeling video as "raw seed →
  build an ad around" and sending it to the image generator).
- ✅ Editor "Video" label: `MediaTypeField` derives video from the BOUND ASSET's
  mime (the media_type column stays "image" on a drop-in; push keys off asset mime
  via the bridge). Shows a locked "Video — set by the asset" state; image/carousel
  toggle unchanged. Format is asset-determined, not user-chosen.
- ✅ Tests: describeProvidedVideo (7) + describeProvidedImages video routing (7
  rewritten). Full suite 3167 green.
- Drop-in push already worked (Slice 2) — this makes the COPY match the clip and
  the editor honest. Zero generation risk.
- NOT live-verified in-app yet (copy quality is subjective; verify on next real
  video build that Blot references the clip's content in the headline/body).

### Slice 4 — AI product-motion video ⬜ (rides Slice 2)
- Route existing `generateReel` output into the cohort/plan as `media_type=video`.
- Deterministic hook-text compositor step (overlay on the clean clip).
- Ship as first-class format for 9:16 Reels/Stories placements.

### Slice 4.5 — Format-selection intelligence ✅ DECIDER SHIPPED (2026-07-31)
- **v1 shipped (the honest decider — grounded recommendation, no dishonest auto-builds):**
  - `playbooks/formatSelectionPlaybook.js` (NEW, cited): `FORMAT_RULES` (image/video/
    carousel: winsWhen/avoidWhen/requires), `STRATEGY_FORMAT_LEAN`, and the honesty
    gate `formatEligibility({surface, hasMotionSource, assetCount, aiMotionEnabled,
    carouselGenEnabled})` + `clampFormatToEligible` guardrail + `renderFormatPlaybook`
    / `compactFormatGuidance` renderers. 13 tests.
  - **KEY GATE:** at `surface:"build"` the cohort generator makes SINGLE IMAGES, so
    carousel is NOT auto-buildable (carouselGenEnabled=false) and video is buildable
    ONLY from a user drop-in clip (aiMotionEnabled=false). image always. On
    `surface:"analysis"/"editor"` carousel needs ≥2 assets. The decider recommends the
    best fit but only auto-builds what's eligible; a non-buildable best-fit is SURFACED
    (share a clip / build in editor), never silently downgraded-and-hidden.
  - Plan/build: `recommended_format` added to `angleProposalSchema` (covers one-shot
    build_campaign + two-step); `seedCreativesFromAngles` carries it onto the box's
    angle (media_type unchanged — honest); `renderFormatPlaybook(buildEligibility)`
    injected into BOTH build prompts (buildSimplePrompt one-shot + buildSimpleCreativePrompt).
  - Analysis: `proposeCreative` description now carries grounded image-vs-carousel
    guidance (compactFormatGuidance); video-at-analysis flagged as editor-only (execute
    route ships image+carousel only — addVideoToAdSet NOT wired there = backfill).
  - Full suite 3180 green. NOT yet live-verified in-app.
- **Menu scope (user-picked, 2026-07-31): the PRACTICAL menu** — single image,
- The strategic judgment that CHOOSES the creative format — currently MISSING.
  Today: creation defaults to image + user toggles; analysis lets the raw LLM
  grab carousel ad hoc (no grounded playbook).
- **Menu scope (user-picked, 2026-07-31): the PRACTICAL menu** — single image,
  single video, carousel (incl. video cards), and Flexible/Dynamic creative.
  Every option is buildable from a product image + user assets (NO catalog).
  Collection + DPA/Advantage+ Catalog are DEFERRED (catalog-gated, own tracks);
  Slideshow + Instant Experience dropped (low ROI for DTC).
- **The invariant:** the decider may ONLY recommend a format that is genuinely
  buildable given the assets on hand — never recommend video with no clip/motion
  source, never carousel with <2 assets. A `buildable` gate backs every option.
- **Three parts (each shippable):**
  - **4.5a — Mixed-media carousel** (video cards): extend the card model +
    buildCarouselAdSpec + push so a carousel card can be a video. Small lift on
    the existing carousel.
  - **4.5b — Flexible/Dynamic creative** (asset_feed_spec): wire the half-built
    `buildAssetFeedSpec.js` DCO path as a chooseable format. NOTE: this overlaps
    campaign STRUCTURE (consolidate vs isolate — see [[project_meta_2026_structure]]);
    reconcile so the decider isn't fighting the ad-set-count logic. Sequence LAST
    of the three; may split back out if the structural overlap is deep.
  - **4.5c — The decider**: RESEARCHED, CITED format playbook (when each format
    wins/loses, keyed to objective + product type + asset availability + angle +
    placement) + LLM picks per angle with rationale → `buildable` guardrail →
    HITL surfaced on the plan. Matches [[project_llm_decides_sweep]] (facts →
    LLM → guardrail → HITL) and [[feedback_research_quality]] (cited rules).
- Design (matches [[project_llm_decides_sweep]]): facts (product shape,
  objective, asset count, angle) + a RESEARCHED format playbook → LLM decides
  format per angle with rationale → guardrail → HITL surfaced on the plan.
- This is the piece that turns "Blot CAN make carousels" into "Blot KNOWS WHEN to."

### Slice 5 — AI avatar / true-UGC ⬜ (LAST, flagged)
- New avatar/lip-sync models. Behind a flag, testing-grade, expectations set.
- Do NOT default to it; real UGC (Slice 3) beats it on performance.

## Shared risks / failure modes

- **Async video upload** — `/advvideos` processing is not instant; the push must
  poll to `ready` or Meta rejects the creative. Handle within the 5-min Vercel
  duration; consider a status check + resume if a clip is slow.
- **Thumbnail required** — a video creative with no `image_hash` thumbnail fails.
  Always extract/attach one.
- **Silent-drop regression** — the current code warns a video would "POST bogus
  image bytes to /adimages." The dispatcher must branch BEFORE any `/adimages`
  call, never fall through.
- **Credits** — video gen spends more than image; surface cost on the Apply/
  approval card (consistent with existing image-credit spend on Apply).
- **Learning reset** — adding a creative to a live ad set restarts the learning
  phase; keep that warning for video/carousel too.
