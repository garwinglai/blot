# Blot creative rebuild — one source of truth, genuine exploration, user-only images

**Diagnosis (2026-07-03, dogfood + 3 code traces).** Angles, copy, and images are ONE bug wearing three hats: the system **converges to a default instead of genuinely exploring the brand, and doesn't carry its chat decisions forward.**

| | Converges because | Carried forward? |
|---|---|---|
| Angles | copies pee-pad schema examples (proposeCreativePlan.js:28,63); no breadth mandate | authored, but abstractly |
| Copy | regenerates the hook from abstract inputs; the approved hook is DISCARDED (never on the box) | ❌ |
| Images | self-references Blot's OWN generated ads via pickStyleReference (proven: 16 most-recent assets all `creative-*.png`, category "lifestyle") | ❌ scene re-derived + polluted anchor |

## North star (user-confirmed)
- **One Creative Brief per ad = the single source of truth.** Authored once (LLM + user in chat, diverse by design), persisted, faithfully executed. Copy + image READ it; neither re-derives strategy. Brief = angle + the actual HOOK line + copy_brief + visual_brief + image_source.
- **Multiple DISTINCT hooks per angle** (one per ad) — user confirmed.
- **Images: user-provided ONLY.** Three explicit sources, never scavenge/self-reference:
  1. generate-from-product (default): the user's product image is the base; render a new scene around it, product locked.
  2. use-provided-as-is: user hands a finished image → it IS the ad.
  3. style-from-reference: ONLY when the user shares an image and says "like this."
  `pickStyleReference` (auto-anchor) is DELETED — it's the convergence bug AND violates provenance.
- **Judge gate** — copy + image quality check → 1 corrective retry → else honest open box (no slop). Keeps the existing no-slop contract.
- Anti-slop moves from "feed a style image" (caused convergence) to "rich, specific brief + product lock + judge."

## Keep (already good — do NOT rebuild)
product-locked image-to-image, background cutout, cohort VISUAL diversity pass (slice 4.1), multi-ratio + placement + PBIA push, anti-slop copy rules, real-voice grounding (reviews/brand_voice).

## Build sequence (each ships green + dogfoodable; lean, no bloat)
1. **Kill the self-reference style anchor.** Remove auto `pickStyleReference` from the generate path (a deletion). Product + brief drive the look; explicit user reference untouched. Proven + blocking 4.1 from showing. [SMALLEST, FIRST]
2. **Carry the approved hook → copy executes it.** Add the real `hook` line to the angle (captured in chat, persisted on the box); buildAdPrompt ANCHORS the HOOK slot on it (ad 1 = approved hook, ads 2+ = distinct variations of the same angle). Fixes mechanical/repeat copy + gives multiple distinct hooks.
3. **Angle diversity + de-template.** Product-agnostic schema examples (illustrate the PRINCIPLE across varied products) + an explicit breadth mandate (spread across the 12 ANGLE_STRATEGIES, reach for the non-obvious bet). Fixes same-angles-every-run.
4. **Provided-image sources first-class.** Wire drop-in (use-as-is) + reference (like-this) as first-class image_source on the brief (folds in the deferred Slice-5 asset_mapping work). All three sources user-provided.
5. **Judge gate.** Vision/text check (product faithful? executes the brief? on-voice, no slop?) → retry → honest open box.

## Status
- Slice 1 (kill self-reference style anchor): SHIPPED. Removed auto `pickStyleReference` from generateOneCreative (deleted the module + test + the dead styleReference branch in buildAdInstruction). Generate path now uses ONLY the product seed(s); the look comes from the product + art-directed brief. Explicit user-reference path (referenceAdUrls → buildReplicationInstruction) untouched. This ends the convergence loop (proven: assets were self-referencing Blot's own `creative-*.png`) and unblocks 4.1's diversity from showing. Tests green (201).
- Slice 2 (carry the approved hook → copy executes it): SHIPPED. The hook the user approves in chat was discarded; copy re-invented one from a generic 5-move menu at temp 0.7 → same bland lines every run. Now: `hook` field added to angleProposalSchema (captured in chat, prompts instruct Blot to propose + pass it); seedCohort carries it onto the box; the cohort brief pass (planCohortVisualDirections, now scene+hook) authors a DISTINCT hook per ad — anchored on the approved hook, coordinated so an angle's ads don't repeat, and the scene argues the hook; generateOneCreative forwards `directedHook` → generateSingleAd → buildAdPrompt EXECUTES it (leads with the exact line, skips the generic menu) instead of regenerating. Falls back to angle.hook then the menu when absent (no regression). Also fixed the stale style-anchor reference in the cohort prompt (from slice 1). Tests added; 957 green.
- Slices 3-5: pending.
