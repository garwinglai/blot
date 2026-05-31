# Blot Image Studio — Build Doc

**Date:** 2026-05-30
**Status:** Eng-reviewed (`/plan-eng-review`, 2026-05-30), ready to build.
**Pairs with:** [docs/IMAGE_GENERATION_UNWIRED.md](docs/IMAGE_GENERATION_UNWIRED.md) (the Feb-2025 teardown this rebuilds).

**Scope (eng review):** image-conditioned only. Both actions start from a dropped image — no
pure text-to-image (`generateImage.js`/Flux) in the MVP; neither stated flow needs it.

---

## 1. What we're building

One capability, two actions, exposed in chat:

- **Edit** — user drops an image + a prompt → Blot returns the edited image.
  *e.g. "remove the price tag", "make the wall blue", "remove the background", "upscale this".*
- **Generate** — user drops a product image + a prompt → Blot returns an ad image with the
  product placed in a generated scene, optionally with short in-image text.
  *e.g. "a Christmas ad for this pet bed", "...and put '50% OFF' on it".*

**Shape:** image(s) in + prompt → **one image out** → rendered as a chat card the user can Save.
Edit and Generate share the same shape; the only difference is the instruction we build.

### Locked decisions

| Decision | Choice | Why |
|---|---|---|
| Results per request | **1** (count param, defaults to 1) | Chat *is* the exploration loop — "warmer, by a fireplace" beats a blind grid of 3, and respects pay-per-use. Multi-result later = a config flip, not a rewrite. |
| Product consistency | **Image-to-image, product locked as reference** | Pass the real product pixels, instruct identity preservation. The model relights/integrates. No compositing layers. |
| In-image text | **AI bakes it** (short promo text only) | Model composes the image *around* its own text, so text never lands on the product. Reliable for "50% OFF"-class strings. |
| Text we do NOT bake | Long exact copy, exact brand font | AI text garbles past short strings and can't hit a specific typeface. Out of scope — not the use case. |
| Surface | **Chat only** | "Chat is the primary surface." No canvas panel. |
| Heavy lifting | **AI, not deterministic layers** | Modern editing models do scene + product integration + short text in one call. No layer-on-layer bandages. |

---

## 2. The core principle (what kept the legacy versions inconsistent)

Two legacy attempts both failed the same way — they tried to make one mechanism do *both*
creative judgment and guaranteed output, then shipped whatever came back:

- **Puppeteer template pipeline** ([src/services/creative/](src/services/creative/)) — pasted the
  user's flat product photos into rigid React templates and screenshotted them. Never invented a
  scene; output was only ever as good as template-fit. This is the "generation that wasn't good."
- **V3 `smart_image_gen` pipeline** (deleted; see UNWIRED doc) — an intent-classifier +
  step-executor + prompt-approval chain. Over-complex, unreliable.

The fix is a clean split of responsibility:

> **The LLM owns intent → a faithful instruction. The image model owns the pixels
> (scene, product integration, short text) in a single call. Deterministic code owns
> only the plumbing (upload, persist, render the card) and one optional text-accuracy gate.**

Consistency comes from **conditioning on the real product image**, not from describing it in words.
Words drift; pixels don't.

---

## 3. The faithful-instruction discipline (highest-leverage rule)

When Blot turns a user prompt into a model instruction, it **adds only what's needed to make a
real image, and never inflates the concept.**

- ✅ "place THIS product, unchanged, in a cozy Christmas living room, warm light"
- ❌ "a golden retriever in a Santa hat leaping through snow past a decorated mansion"

The moment the LLM embellishes, the image becomes something the user didn't picture. Rules:

1. **Minimal translation.** Carry the user's nouns/mood; do not add subjects, props, or story.
2. **Quote in-image text verbatim.** `add the text "50% OFF"` — quoted text renders far more
   accurately than paraphrased.
3. **Always assert product identity** for Generate: "same shape, color, label, proportions."
4. **Under-specify rather than over-specify.** Detail arrives through follow-ups (the 1-at-a-time loop).

This instruction-building is a small, well-tested prompt — not a multi-stage planner. Keep it simple.

---

## 4. Models (deterministic — named in one config file)

All via the existing Fal client. Confirm exact slug/params against Fal at build; candidates:

| Operation | Fal model | Notes |
|---|---|---|
| **Edit & Generate (workhorse)** | `fal-ai/nano-banana-pro/edit` (quality) or `fal-ai/nano-banana-2/edit` (fast) | Image-to-image: takes input image(s) + prompt, preserves subject identity, renders short text. Does edit, product-in-scene, AND in-image text in one call. |
| **Background removal** | `fal-ai/birefnet` *(already wired)* | Deterministic, cheap. Explicit "remove background" + optional subject-isolation prep for Generate. |
| **Upscale** | `fal-ai/clarity-upscaler` | Final polish. |

**One workhorse model** (nano-banana) covers edit + generate + text. We do **not** pre-build routing
across specialist models (Ideogram/Recraft). If text quality proves insufficient in testing, adding a
text specialist is a one-line registry change. Model choice stays deterministic; the LLM never picks.

Start nano-banana on the **Pro** tier for quality; expose tier in `models.js` so we can drop to `2`
for speed/cost after testing.

---

## 5. Architecture

```
src/services/fal/
  client.js            KEEP   (singleton, FAL_KEY)
  models.js            NEW    op → { slug, defaultParams } registry (single source of slugs)
  run.js               NEW    one fal.subscribe wrapper: timeout, retry on 5xx/429,
                              error normalization, queue/webhook-ready for future video
  removeBackground.js  KEEP   refactor onto run.js
  editImage.js         NEW    nano-banana /edit — input image(s) + instruction → image
  upscaleImage.js      NEW    clarity-upscaler
  index.js             KEEP

  run.js NORMALIZES errors to { error, suggestion } — tools NEVER return silent null on
    failure (the current removeBackground returns null; that contract changes — see Tests).

src/lib/ads/creative/
  buildEditInstruction.js   NEW   faithful instruction for Edit (pure fn)
  buildAdInstruction.js     NEW   faithful instruction for Generate (pure fn). Grounds on the
    REAL product (title + description from products table). ZERO few-shot examples — nothing
    for the model to copy verbatim (guards the creative_few_shot_category_contamination pitfall).
  verifyImageText.js        NEW   OPTIONAL OCR/vision gate — only when instruction has text

PERSISTENCE (eng-review decision):
  Generated results are written to Supabase storage IMMEDIATELY by the tool (durable signed
  URL in the envelope — not the ephemeral Fal CDN URL). Stored under a conversation-scoped
  prefix so they're cleaned up with the conversation. Save promotes to the permanent library
  (independent assets row), so a saved image survives conversation deletion.

  conversationDeleteCleanup  NEW  on conversation delete, remove chat-scoped generated storage
    objects; MUST NOT touch saved library assets. (Today, deleting a conversation only cascades
    chat_messages rows — storage is not cleaned. This hook is new and required.)

PERF: generateAd reuses the existing bg-removal cache (assets.background_removed /
  transparent_url) for the product cutout reference — don't re-run birefnet per generation.

buildBlotTools (chat):
  editImage         tool   single-image instruction edit  → derivation_type "edited"
  removeBackground  tool   explicit cutout                → "bg_removed"
  upscaleImage      tool   polish                         → "upscaled"
  generateAd        tool   product + prompt → ad image    → "generated"
  (LLM routes by intent; gate this tool group on images-attached OR creative intent —
   same context-gating pattern buildBlotTools already uses.)

REUSE UNCHANGED:
  generatedImagesEnvelope.js   emit results into chat_messages.metadata.generated_images
  /api/assets/save-generated   fetch → storage → asset row → mark saved (idempotent)
  /api/assets/upload + draftImages + ChatImageRow   the existing drop→message path
  GeneratedImageCard / GeneratedImageList           render + Save

DELETE (chat-only, dead refs):
  AIEditPanel + phantom /api/ads/{inpaint,edit-layer}
  IMAGE_APPROVAL_URL in src/hooks/actions/useExecuteBlotAction.js (dead)
  stale smart_image_gen comment in src/lib/brand/buildBrandKit.js

SUPERSEDE LATER (do not touch now — still feeds live Meta push via generated_ads):
  src/services/creative/ Puppeteer template pipeline
```

### Data flow (both actions, identical spine)

```
drop image → /api/assets/upload → Supabase assets bucket → draftImages → submit
  → /api/chat/stream  (message carries image_urls)
  → runBlot picks tool: editImage | removeBackground | upscaleImage | generateAd
  → buildEdit/AdInstruction (faithful, quotes text)
  → fal service (run.js → nano-banana/birefnet/clarity)  [ONE model call]
  → [if instruction has text] verifyImageText → regenerate once on garble
  → PERSIST result to Supabase storage (conversation-scoped prefix) → durable signed URL
  → makeGeneratedImage() envelope entry (durable URL) returned from the tool
  → GeneratedImageCard in chat → Save → /api/assets/save-generated (promotes to library)
```

**Metadata seam — RESOLVED (verified in code).** Follows the existing "lift tool payload →
synthetic chunk → stamp on messageMetadata" pattern:
- [chatStreamUnified.js](src/lib/ai/shared/chatRuntime/chatStreamUnified.js): add a branch in the
  tool-result handler — `else if (parsed.generated_images) yield { generatedImages: parsed.generated_images }`.
- [streamHandler.js](src/app/api/chat/stream/streamHandler.js) `messageMetadata`: add
  `...(generatedImages && { generated_images: generatedImages })`.
- [ChatMessage.jsx](src/components/features/chat/ChatMessage/ChatMessage.jsx) already renders
  `metadata.generated_images` via GeneratedImageList. No new mechanism.

**Optimistic-message race (watch at build):** the assistant message is sent optimistically with a
`temp-<uuid>` id and persisted in the background ([streamHandler.js:266-300](src/app/api/chat/stream/streamHandler.js#L266-L300)).
Save needs the REAL persisted `message_id` + the envelope on that row — guard the Save button until
the message reconciles to its real id (the existing refetch path), or Save 404s.

---

## 6. Failure modes & handling (no "ship it anyway")

| Failure | Handling |
|---|---|
| Fal call errors / times out | `run.js` retries on 5xx/429 (capped); on final failure the tool returns a clean "couldn't generate, try again" — no broken card. |
| In-image text garbled | Optional `verifyImageText` OCR gate; regenerate **once**; if still wrong, return the image and tell the user the text may be off so they can re-prompt. Never silently ship garbled text claiming success. |
| Product drifts from reality | Mitigated by passing real pixels + identity assertion. If testing shows real drift, add birefnet subject-isolation prep — **only then**, not pre-emptively. |
| Vague prompt | Faithful-instruction rule under-specifies rather than inventing; the 1-at-a-time loop lets the user add detail. Do not auto-embellish. |
| Long/exact text requested | Out of scope; Blot says it can add short text to the image but recommends long copy go in the ad's caption (Meta native fields). |
| Expired result URL on reload | Avoided by persist-immediately — envelope holds a durable Supabase URL, not a Fal CDN URL. |
| Conversation deleted | Cleanup hook removes chat-scoped generated storage objects; **saved library assets survive** (independent rows). **Critical test.** |
| removeBackground contract change breaks prepareImages | null→`{error}` is a regression risk for the existing caller. **Critical regression test** (or keep null for that caller, surface errors only in the new tool path). |

Per [senior-engineer mode](feedback_senior_engineer_mode): ship behind an env gate
(`IMAGE_STUDIO_ENABLED`) with a one-line revert. The OCR text gate is itself gated so we can A/B
whether it's worth the latency.

---

## 6b. Tests (required — `vitest`, `__tests__/`)

Full test plan: `~/.gstack/projects/garwinglai-blot/garwinglai-master-eng-review-test-plan-*.md`.

**Unit (write alongside the feature):**
- `run.js` — 4 branches: happy / 5xx-429-retry-then-success / retries-exhausted→`{error}` / timeout→`{error}`.
- `buildAdInstruction` — grounds on product title+description; asserts identity preservation;
  quotes in-image text verbatim; **contains NO hardcoded category example** (contamination guard).
- `buildEditInstruction` — faithful/minimal (no inflation); quotes text verbatim.
- `editImage` / `upscaleImage` — happy + fal-error propagation.
- `verifyImageText` — correct→pass, garbled→fail→regenerate-once.
- `chatStreamUnified` branch — `parsed.generated_images` → yielded chunk → `messageMetadata`.

**CRITICAL / regression (IRON RULE — non-negotiable):**
1. `removeBackground` contract change (null→`{error}`) regression against `prepareImages.js`.
2. conversation-delete cleanup — unsaved chat-scoped objects removed, **saved assets survive**.

**Quality (manual, MVP):** a ~5-case golden-prompt set (product + prompt). Eyeball outputs before
shipping `buildAdInstruction` changes. No automated eval harness for MVP — revisit if quality slips.

---

## 7. Phases

1. **Service layer + seam** — `models.js`, `run.js` (with error normalization), refactor
   `removeBackground`, add `editImage`. Persist-to-storage + the `chatStreamUnified`/`streamHandler`
   metadata branch. Wire `editImage` + `removeBackground` through chat. Unit tests for `run.js` +
   the removeBackground regression test. *(Edit works, durably.)*
2. **Generate** — `buildAdInstruction` (real product grounding, zero few-shot, identity locked) +
   `generateAd` tool reusing the cutout cache + in-image text via quoted strings. Unit tests for
   both instruction builders (incl. the contamination guard). *(Product → ad works.)*
3. **Lifecycle + polish** — conversation-delete cleanup hook (+ its critical test); `upscaleImage`;
   optional `verifyImageText` gate; faithful-instruction prompt tuning + golden-prompt set.
4. **Cleanup** — delete AIEditPanel + dead refs (`IMAGE_APPROVAL_URL`, smart_image_gen comment);
   update UNWIRED doc to "rebuilt".

Parallelization: mostly sequential (Phase 2 depends on Phase 1's `run.js`/seam). Lane split possible
within Phase 1 — `lib/ads/creative/` instruction builders (pure, no deps) can be built in parallel
with `services/fal/`. Phase 4 cleanup is independent and can run anytime.

### NOT in scope (deferred, with rationale)
- **Pure text-to-image** (`generateImage.js`/Flux) — neither flow is text-only; both start from an image.
- **Multi-result grids** (`count > 1`) — chat iteration is the MVP exploration loop; count param leaves the door open.
- **`generated_ads` campaign bridge** — separate surface; note the `experiment_id`-only link landmine (no `plan_id` column) when built.
- **Deterministic text-overlay** for exact long copy / brand fonts — only needed if a pixel-exact-copy feature appears.
- **Cost caps** — pay-per-use; the Save gate is the natural brake. Revisit on abuse.
- **Automated quality eval harness** — manual golden-prompt check for MVP.

### What already exists (reused, not rebuilt)
`generatedImagesEnvelope.js`, `/api/assets/save-generated`, `/api/assets/upload` + draftImages +
ChatImageRow, GeneratedImageCard/List, the Fal client, birefnet, and the bg-removal cache on `assets`.

---

## 8. Open at build time (small)

- Exact nano-banana slug/params + Pro-vs-2 default (decide after a quality spike).
- Whether birefnet subject-isolation prep helps Generate fidelity (test; add only if needed).
- Whether the OCR text gate earns its latency (A/B behind its flag).
- `removeBackground` regression resolution: change contract + fix `prepareImages`, OR keep null for
  that caller and surface errors only in the new tool path (decide when touching the file).

---

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|--------|---------|-----|------|--------|----------|
| CEO Review | `/plan-ceo-review` | Scope & strategy | 0 | — | — |
| Codex Review | `/codex review` | Independent 2nd opinion | 0 | — | — |
| Eng Review | `/plan-eng-review` | Architecture & tests (required) | 1 | CLEAR (PLAN) | 24 issues, 0 critical gaps |
| Design Review | `/plan-design-review` | UI/UX gaps | 0 | — | — |
| DX Review | `/plan-devex-review` | Developer experience gaps | 0 | — | — |

- **UNRESOLVED:** 0
- **VERDICT:** ENG CLEARED — ready to implement. (Design review optional; chat-only feature reuses existing card UI.)
