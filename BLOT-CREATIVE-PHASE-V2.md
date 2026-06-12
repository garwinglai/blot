# BLOT-CREATIVE-PHASE-V2

Status: **Design locked, pre-build** · Date: 2026-06-11 · Branch target: TBD

The redesign of the chat flow that runs after a user clicks **Build Ads** on the
plan brief — from "verify counts → pick angles → silent copy batch → back-fill
images" to an **image-first, LLM-driven, fill-the-tab-live** flow.

---

## 1. Why this exists

Today's creative phase is **copy-first, image-last** and **scripted turn-by-turn**.
[creativePhase.js](src/lib/ai/agents/blot/contextBlocks/creativePhase.js) is ~400
lines of `TURN A → TURN B → TURN C → TURN D` choreography with exact sentence
templates and forced tool-chaining. Generation
([runBatch](src/lib/ai/agents/blot/creativePhase/generation/runBatch.js)) produces
**copy only** — the prompt literally says *"copy fills, image slots stay empty for
later."* Images get back-filled at the very end through a picker, right before push.

Two problems:

1. **Wrong order.** An advertiser thinks in visuals. Blot should see what it's
   working with — a product photo or a reference ad the user likes — *before*
   proposing angles, because the image is the seed for everything downstream.
2. **No LLM.** The conversation is a machine pretending to talk. Rigid scripts kill
   the natural, dynamic feel the product needs.

This doc replaces that flow. It **removes two phases** rather than adding any.

---

## 2. The principles that drive every decision

- **Image-first.** Blot sees the material before angles. The visual is the seed.
- **LLM runs the conversation; deterministic runs the actions.** Sequence, phrasing,
  pacing, what to ask — all LLM judgment. Saving, binding, math, push — all
  deterministic. (This is the CLAUDE.md rule applied to this phase.)
- **Fill = commit, and commit follows conversation.** A box in the creative tab only
  fills *after* Blot has talked through angle + image + copy for that ad. The
  fill is the output of a conversation, never a guess.
- **The user's click is the yes.** Blot generates; the **"Use this creative"** button
  is what lands an ad in the tab. Nothing auto-lands without approval (except the
  explicit "generate all" bulk-yes — see §6).
- **Keep the guardrails, delete the choreography.** Anti-fabrication, no internal
  framework names, anchor-grounded angles all survive. The turn-by-turn scripts and
  sentence templates die.

---

## 3. The flow

```
Build Ads clicked
   │
   ▼
BEAT 1 — Material + counts (one conversation, not two)
   "Plan tests 6 ads / 3 angles. I've got your product photos.
    Any specific images, an ad you like, or copy to use — or run with these?"
   · reads any provided image with vision
   · counts flex here naturally — no separate gate
   · three branches: has images · has copy/angles · has nothing (Blot uses library)
   │
   ▼
BEAT 2 — Angles (buffet → user picks N)        [mostly exists today]
   grounded in brand anchors + what the seed image shows
   angles-locked is the ONLY hard gate in the whole flow
   │
   ▼
BEAT 3 — Build, filling boxes live (two gears)
   CURATE gear (default, early):
     talk through ad 1 → Blot generates image + copy in chat
     → card: [ Use this ]  [ Try another ]
     → user clicks Use this → BOX 1 FILLS LIVE in the creative tab
     → move to ad 2, box 1 now visible as reference
   GENERATE-ALL gear (once the vibe is set):
     "these are right — do the rest"
     → remaining boxes fill, seeded by the approved boxes
   │
   ▼
Creative tab already full → staged editor = pure refinement → push
```

### Beat 1 branches

| User has… | Blot does |
|---|---|
| Specific images / a reference ad | reads them with vision, anchors angles in what it sees |
| Copy or angles in mind | captures + uses them, then offers "want a couple more directions to test against?" |
| Nothing | pulls the product image from the library as the seed, proceeds — never blocks asking for an upload it can fetch itself |

Counts live inside this conversation. "I've only got 2 good photos, can we still do 6?"
is a normal thing to say, and Blot handles it here instead of in a separate yes/no turn.

---

## 4. The box contract (the bind data model)

The creative tab is a row of boxes — one per ad the plan wants. Each box is one entry
in `creative_cohort_drafts.creatives[]`. **"Use this creative" commits a full box at
once** (Option A): the card shows image *and* copy together, one click fills all five
fields, the box goes straight to `complete`.

| Field | Box meaning | Source at click time |
|---|---|---|
| `asset_id` | the image | the approved generated creative (saved to assets first) |
| `angle` | the idea being tested | the angle Blot was working under (tagged on the card) |
| `copy.headlines[0]` | the headline | copy generated alongside the image |
| `copy.primary_texts[0]` | the body | same |
| `cta` | the button | same |
| `status` | `complete` | set by the bind |

This is the existing shape from
[cohortDraftShape.js](src/lib/ads/cohortDraft/cohortDraftShape.js) — no schema change.
`descriptions` and `landing_url` stay optional (plan URL is the fallback).

**Why one click can fill all five without it being a black box:** by the time the
button is clickable, the conversation already established the angle, the image
decision (user's vs. generated), and the copy direction. The click commits what was
already agreed.

### The "Use this creative" action (deterministic)

Extends the existing
[GeneratedImageCard](src/components/features/chat/GeneratedImageCard/GeneratedImageCard.jsx)
button (today: *"Save to library"* → `/api/assets/save-generated`). In creative-phase
context the button becomes **"Use this creative"** and does three things in one click:

1. **Save to assets** — `/api/assets/save-generated` (exists).
2. **Surface in ChatImageRow** — the saved asset becomes `#mention`-referenceable
   ([ChatImageRow](src/components/features/chat/ChatImageRow/ChatImageRow.jsx)) — needs
   a refresh nudge after save.
3. **Bind to the box** — write the five fields above into the next open ad slot for
   that angle. **New — the connective tissue.**

Blot's only job is to generate and **tag the card** with which angle/slot it serves.
The user's click commits. The bind is a button, not an LLM tool — human-in-the-loop,
deterministic over AI.

**Open contract detail to finalize in build:** the bind endpoint shape. Likely
`POST /api/cohort-drafts/{planId}/bind` with
`{ ad_index, angle, asset_id, copy, cta }`, or fold into the existing per-row PATCH
(`/api/cohort-drafts/{planId}/rows/{adIndex}`) with a new `bind` row_key.

---

## 5. The state machine (collapsed)

Today: two hard gates (`counts_confirmed`, `angles_confirmed`) inside a `discussing`
status, plus rigid phase scripts. Replace with:

```
discussing → building → ready_for_edit → approved → push
```

- **discussing** — Beat 1 + Beat 2. Material conversation and angle selection.
- **building** — Beat 3. Boxes fill live (curate gear + generate-all gear). NEW status.
- **ready_for_edit** — all boxes full, staged editor refinement (exists).
- **approved** — locked for push (exists).

**Gates:** drop `counts_confirmed` entirely (counts are now conversational context,
not a gate). Keep **one** gate: angles must be locked before mass generation, because
"generate all" is the one expensive, hard-to-reverse action. Everything else is LLM
judgment.

Changes to [phaseState.js](src/lib/ai/agents/blot/creativePhase/phaseState.js):
add `building` to `PHASE_STATUSES`; remove `COUNTS_CONFIRMED` from the default hard
gaps; keep `ANGLES_CONFIRMED`.

---

## 6. Beat 3 in detail — two gears

### Curate gear (default)
One creative at a time. Blot generates image + copy for the ad under discussion,
renders the card with `[ Use this ]` / `[ Try another ]`. "Use this" fills the box
live (§4). "Try another" regenerates a variant (reuse `edit_image` / `generate_ad`).
This is where the user calibrates taste — the first box becomes the visible reference
for the next.

### Generate-all gear (the bulk yes)
Once the user is happy with the direction: *"these are the vibe — do the rest."*
Blot batch-fills the remaining boxes, **seeded by the approved boxes** (image-to-image
consistency + copy style carried from the kept cards). This is where the retired
`runBatch` comes back — but no longer blind, it's anchored on creatives the user
already approved.

The "generate all" click **is** the bulk approval, so the batch auto-fills (no N
clicks). Safety net: the staged editor + a "swap any you don't like" affordance.

**The first filled box does double duty:** it's the live reference the user looks at
*and* the seed the generate-all batch copies style from. Same artifact — no separate
"style reference" concept to build.

---

## 7. The prompt rewrite — guardrails kept vs. choreography deleted

[creativePhase.js](src/lib/ai/agents/blot/contextBlocks/creativePhase.js) shrinks from
a turn-by-turn script to a lean brief: **objective + live state + tools + surviving
hard rules.**

| KEEP (guardrails) | DELETE (choreography) |
|---|---|
| Never fabricate reviews / stats / quotes | `TURN A → B → C → D` scripts |
| Never show internal framework names (HPPA, awareness levels) | Exact sentence templates ("Format: '…'") |
| Ground every angle in a real anchor | Forced tool-chaining ("no text between calls") |
| Angle diversity (distinct buyer reason each) | Rigid narration format + anti-examples |
| Plain-language labels for the user | Per-turn "do this then that" instructions |

The new brief gives Blot: **what to accomplish** (fill the cohort to plan count with
image+copy creatives the user approves), **live state** (what material exists, what's
approved, slots remaining), the **tools**, and the surviving rules. Sequence, phrasing,
when to ask, when to offer "generate all" — LLM judgment. This is the "bring the LLM
back" philosophy from the Simple Chat spike, scoped to the creative phase.

---

## 8. Deterministic vs. LLM — the split

| Stays deterministic (don't touch) | Becomes LLM-driven (strip scaffolding) |
|---|---|
| "Use this creative" → box bind | When/whether to ask about material |
| Save-to-assets, ChatImageRow refresh | How counts get discussed |
| Image-gen pipeline (`generate_ad`, `edit_image`) | Angle phrasing, ordering, pacing |
| Count math / slot counter | When to offer "generate all" |
| Push bridge (cohort → experiments → Meta) | Every sentence Blot says |

---

## 9. Code map

| File | Change |
|---|---|
| [creativePhase.js](src/lib/ai/agents/blot/contextBlocks/creativePhase.js) | Rewrite: lean brief, image-first opening, merged counts, two-gear Beat 3. The bulk of the work. |
| [phaseState.js](src/lib/ai/agents/blot/creativePhase/phaseState.js) | Add `building` status; drop `counts_confirmed` gate; keep `angles_confirmed`. |
| [creativePhaseStart.js](src/lib/ai/agents/blot/syntheticTriggers/creativePhaseStart.js) | Opening directive surfaces available product/shared images so Beat 1 shows what it has. |
| [GeneratedImageCard.jsx](src/components/features/chat/GeneratedImageCard/GeneratedImageCard.jsx) | Creative-phase "Use this creative" button variant; calls bind endpoint. |
| New bind endpoint | `POST /api/cohort-drafts/{planId}/bind` (or extend per-row PATCH) — writes the five-field box. |
| [runBatch.js](src/lib/ai/agents/blot/creativePhase/generation/runBatch.js) | Repurpose as the generate-all gear, seeded by approved boxes (no longer the default path). |
| [ChatImageRow](src/components/features/chat/ChatImageRow/ChatImageRow.jsx) | Refresh nudge so a just-used creative surfaces immediately. |
| Creative-phase tools index | Image+copy generation available in-phase; retire the silent copy-only batch as the default. |
| Push bridge | **Unchanged** — receives boxes filled live instead of back-filled. |

---

## 10. Risks

1. **Per-creative pacing for 6+ ads.** One-at-a-time is great for the first few,
   tedious for the tail. The generate-all gear is **essential, not optional** — it's
   what makes the tail bearable.
2. **Copy quality at generation time.** Committing the card's copy on "Use this" means
   copy has to be good *when generated*, not polished later. The existing
   anchor-grounded generation is strong enough; keep the anti-fabrication + diversity
   guardrails intact.
3. **Stripping too much scaffolding.** Some of today's prompt exists to prevent slop
   and leaking internal labels. Keep those as brief principles (§7) — delete the
   choreography, not the guardrails.

---

## 11. Build status

### ✅ Slice 1 — The bind (deterministic spine) — DONE, tested
- `applyBind`, `resolveBindTarget`, `normalizeCopyInput` pure helpers in
  [cohortDraftShape.js](src/lib/ads/cohortDraft/cohortDraftShape.js). 16 unit tests
  in `__tests__/cohortDraftBind.test.js` (all green; full cohort suite 92/92).
- `POST /api/cohort-drafts/[planId]/bind` route — writes a whole box atomically,
  re-derives status, returns `{ draft, ad_index, status, counts }`. Target
  resolution: explicit ad_index → angle-matched open box → first open box.

### ✅ Slice 2 — "Use this creative" button — DONE (awaits producer)
- `creative_context` contract on the generated-images envelope
  ([generatedImagesEnvelope.js](src/lib/ai/shared/generatedImagesEnvelope.js)):
  `{ plan_id, ad_index?, angle, copy, cta }` + `getCreativeContext` /
  `isBindableEntry` predicates.
- [GeneratedImageCard.jsx](src/components/features/chat/GeneratedImageCard/GeneratedImageCard.jsx)
  renders **"Use this creative"** when `creative_context` is present: one click
  saves to assets → binds asset+copy into a box → fires `blot:chat-turn-complete`
  so the CreativesTab revalidates and the box fills live. Falls back to the legacy
  "Save to library" when there's no context.
- `bindCreativeFromEntry` client helper in
  [bindCreative.js](src/hooks/cohort/bindCreative.js); "Added to ads" indicator variant.
- **Not yet visible to users** — the button only appears once the generation slice
  attaches `creative_context` to envelope entries (Slice 3).

### ✅ Slice 3 — Generation fusion (the heart of Beat 3) — DONE, core tested
- New `generate_creative` tool
  ([generateCreative.js](src/lib/ai/agents/blot/creativePhase/tools/generateCreative.js)):
  builds ONE ad — image + copy together — for a single angle and emits it as a
  chat card tagged with `creative_context`. Fuses the two existing engines run in
  parallel: image (`buildAdInstruction` + Fal `editImage`, same path as
  `generate_ad`) and copy (`buildCreativePhaseContext` + `generateSingleAd`, same
  path as `runBatch`). Registered in the tool index (10 tools) + described in the
  prompt's tool list.
- `emitGeneratedImage` now threads `creativeContext` onto the envelope entry.
- Pure assembly core in
  [buildCreativeContext.js](src/lib/ai/agents/blot/creativePhase/generation/buildCreativeContext.js)
  (`slimAngle`, `copyFromGeneratedAd`, `buildCreativeContext`) — 11 unit tests.
  Full creativePhase suite 96/96, cohort 92/92, shared 168/168.
- **Curate-gear path now wired end-to-end:** generate_creative (tagged card) →
  "Use this creative" → save to assets → bind into box → CreativesTab fills live.
- **⚠️ One dependency before it works live:** the bind needs *seeded boxes* to land
  in. Today boxes are only seeded inside `runBatch` (the silent batch). The curate
  gear needs `confirm_creative_plan` to seed empty boxes (status `building`)
  *without* kicking the silent batch — that's Slice 4 (state machine). Until then
  bind returns "No open box to bind." Engine + button are correct; the flow that
  feeds them boxes is Slice 4.
- Note: `generate_creative` rebuilds `buildCreativePhaseContext` per call. Fine for
  one-at-a-time curation; cache on ctx if the generate-all gear hot-loops it.

### ✅ Slice 4 — Prompt rewrite + state machine + seeding + generate-all — DONE, ready to dogfood
- **State machine**: added `building` status. Counts gate handled by *pre-closing*
  `counts_confirmed` at phase entry with `confirmed_counts` seeded from the plan
  ([creativePhaseStart.js](src/lib/ai/agents/blot/syntheticTriggers/creativePhaseStart.js)) —
  same "merged counts" UX with minimal blast radius (kept `defaultHardGaps` intact, so
  all phaseState tests stay green). The one live gate is `angles_confirmed`.
- **Seeding**: `confirm_creative_plan` derives counts from the picked angles (no hard
  refuse), seeds the empty boxes via shared
  [seedCohort.js](src/lib/ai/agents/blot/creativePhase/generation/seedCohort.js)
  (refactored `runBatch.ensureSeed` onto it too — one source of truth), flips to
  `building`. **No longer kicks the silent copy-only batch.**
- **Generate-all gear**:
  [generateRemainingCreatives.js](src/lib/ai/agents/blot/creativePhase/tools/generateRemainingCreatives.js)
  fills every open box server-side (fused engine → save to assets → `applyBind`),
  background + resumable, flips to `ready_for_edit` with a completion message.
- **Fused core** extracted to
  [generateOneCreative.js](src/lib/ai/agents/blot/creativePhase/generation/generateOneCreative.js)
  (shared by curate + generate-all). `generate_creative` **auto-resolves the plan's
  product images** when none are passed (image-first: Blot already has them).
- **Prompt rewrite** ([creativePhase.js](src/lib/ai/agents/blot/contextBlocks/creativePhase.js)):
  deleted the `TURN A→B→C→D` counts choreography; rewrote to a lean image-first
  DISCUSSING brief + a BUILDING (curate gear) brief. **Preserved every guardrail** —
  STEP 0 buyer-reason map, diversity rules, anchor citation, anti-fabrication, angle
  narration, compliance. Phase logic is now `inDiscussing` / `inBuilding`.
- Tests: full creativePhase + cohort + envelope suites green (189). Pre-existing v5
  plan-math + Meta-check failures are unrelated (verified by stashing).

---

## Dogfood walkthrough (the happy path)

1. **Build Ads** → opens DISCUSSING. Blot opens image-first ("I've got your product
   photos — any specific images/ad/copy to use, or run with these?"); counts pre-set.
2. User shares material or says go → Blot proposes an angle buffet → user picks →
   `confirm_creative_plan` seeds the boxes, moves to **building**.
3. Blot builds the first ad: `generate_creative(angle)` → a chat card with image + copy
   and a **"Use this creative"** button.
4. User clicks **Use this creative** → image saves to assets + the box fills **live** in
   the creative tab. Repeat for the next box.
5. Once happy: "do the rest" → `generate_remaining_creatives` fills the remaining boxes
   in the background; the editor fills in live.
6. Refine in the staged editor → approve → push (bridge unchanged).

## Dogfood watch-items (most likely to need a fix)

1. **`creative_context` round-trip** — the "Use this creative" button only appears if
   `entry.creative_context` survives the stream → `chat_messages.metadata` → re-render.
   The one link not unit-testable. **Watch first.** If the button doesn't show, the
   envelope field is being stripped in chatStreamUnified/persistence.
2. **Angle-matched binding** — bind with `ad_index: null` picks the first open box
   matching the angle label, else the first open box. If Blot's label drifts from the
   seeded one it still fills *a* box. Fine for dogfood; tighten later if order matters.
3. **Generate-all on serverless** — fire-and-forget; partial boxes persist and a re-call
   resumes. Watch it finishes for 4-6 ads inside the request window.
4. **Per-call context cost** — `generate_creative` rebuilds brand/anchor context each
   call. Fine one-at-a-time; revisit if slow.

---

## 12. Open items to finalize in build

- Exact bind endpoint shape (new route vs. extend per-row PATCH).
- ChatImageRow refresh mechanism after "Use this."
- Whether generate-all fills `complete` directly or `in_progress` for a final review pass.
- Beat 1's exact opening line is **LLM-authored** — give it the objective + state, not a script.
