# BLOT-ADAPTIVE-CAMPAIGN-BUILD

**Status:** In progress (Phase 1 building)
**Started:** 2026-07-01
**Branch:** `gar/adaptive-strategist`
**Owner:** Blot eng

---

## 0. Goal

Collapse the two-chunk campaign flow ("gather → brief → *stop* → gather again → creative") into
one continuous motion: **Blot gathers everything it needs, works with the user on angles and
existing assets, confirms the plan once, then builds the whole thing — brief + every creative —
in one go, streaming each ad in as it lands.**

The user asks Blot to plan a campaign. Blot converses freely, curated to the user's business,
product, budget, and profile. There is **no hard order of operations** — Blot decides what it
needs next (the one genuine dependency: budget must be known before ad count, because ad count
is a function of budget). When Blot has enough, it shows the user the plan it's about to build
and waits for an explicit "yes." On yes: the plan brief renders, then the creative tab fills in
one ad at a time until done.

---

## 1. The LLM-owned vs deterministic boundary (READ FIRST)

This is the non-negotiable framing. "Deterministic" here means **plumbing, never strategy.**
Nothing in this plan templates the plan or the creatives. Curation stays fully with the LLM,
grounded in the user's real facts.

| Concern | Owner | Curated per user? |
|---|---|---|
| Budget recommendation | **LLM** (on top of break-even math) | Yes — reads product, economics, past performance |
| Objective / structure | **LLM** | Yes |
| Angle set + framing | **LLM** | Yes — grounded in reviews, brand voice, product |
| Audience / targeting | **LLM** | Yes |
| Each ad's concept, copy, image direction | **LLM** (`generateOneCreative`) | Yes — per angle, per product image, per brand |
| Whether the user's own asset is used as-is vs generated from | **LLM** (reads the vision catalog) | Yes |
| Break-even math, ad-count capacity | Deterministic arithmetic | N/A (math, not a template) |
| Compliance / budget floors | Deterministic guardrails | N/A (safety rails) |
| Fanning out N generations, binding assets, writing rows, retrying a failed ad, streaming progress | Deterministic orchestrator | N/A (no judgment in a for-loop) |

**The orchestrator is a courier, not an author.** It executes the creative briefs the LLM already
wrote. This matches the project's established layered pattern (deterministic facts/plumbing
bracket an LLM synthesis core, HITL at the gate) and the `adaptive strategist` default, which
stays the plan author with the deterministic engine only as a decline-fallback.

---

## 2. Current state (verified live, 2026-07-01)

- **Gather (chunk 1) is already free-form.** The old phase machine + `intake_state` are dead in the
  live `runBlot` path. One prompt (`buildSimplePrompt`), all tools available every turn, LLM drives.
  `propose_plan_document` emits the plan brief deterministically from the LLM's articulated plan
  (`articulateProposedPlan` → adaptive strategist by default).
- **The seam** is one line: `runBlot.js` flips `buildSimplePrompt` → `buildSimpleCreativePrompt`
  when the route assembles a `creativePhase` object, which only happens after a plan is approved
  and the user clicks **"Build the ads."**
- **Creative flow:** `lock_creative_angles` (seeds one empty cohort box per ad, distributes ad
  count across angles, no generation) → `generate_creative` (curate gear: builds ONE ad, user
  clicks "Use this creative" to bind) → `generate_remaining_creatives` (generate-all gear).
- **`generate_remaining_creatives` is already a background, per-box, resumable orchestrator:** it
  loops open boxes, generates image+copy via `generateOneCreative`, saves the asset, `applyBind`s
  each box as it lands, patches `generation_progress`, flips `generating → ready_for_edit`, and
  drops a completion chat message. The CreativesTab fills in live via poll.
- **Ad count is deterministic** (`computeCreativeCapacity`); **angle count is LLM-decided**, clamped
  ≤ ad count (`getAdAndAngleCounts`).
- **Cohort table** (`creative_cohort_drafts`) is the per-row source of truth: `creatives[]` with
  per-box `status`, `provided_image { asset_id, ad_ready }` for user assets, `applyBind` for atomic
  commits. `phase_state` lives on `locked_state`.
- **`generateOneCreative`** already runs image ∥ copy in parallel; handles three modes:
  generate-fresh, `use_image_as_is` (user's ad-ready image, skip Fal), and `copy_reference_ad`
  (recreate a reference ad's look on the user's product). Image gen runs 60-120s (Vercel 300s cap).

### What's missing for the target flow

1. **Single confirm → build everything.** Today the user must click "Build the ads," then Blot
   curates the first ad, the user approves it, *then* "generate the rest." The user wants one "yes"
   after the angle/asset conversation that builds all of them.
2. **No pre-approved style seed required.** `generate_remaining_creatives` refuses (`no_approved_seed`)
   until one creative is hand-approved. The new orchestrator must build the *first* ones too (from
   the product image, which `generateOneCreative` already falls back to), then optionally carry
   style forward.
3. **Parallel fan-out.** The batch loop is sequential (`for (const box of openBoxes)`), so N ads =
   N × 60-120s. A background promise on Vercel is not guaranteed to survive past the response. Fan
   out with **bounded concurrency** so wall-clock ≈ slowest ad, and make it re-triggerable/resumable
   so a frozen background invocation is recoverable.
4. **Creative-readiness intake in gather.** Capture per-product: user has finished ads / product
   images needing generation / ads missing copy / needs Blot fully. Feeds `provided_image` +
   `use_image_as_is`.
5. **Angles discussed in gather, locked at build** (user decision, 2026-07-01).
6. **Panel-level checklist UX:** on yes, open plan panel → animate brief checklist → auto-advance to
   creative tab → ads pop in one at a time as rows complete.

---

## 3. Target architecture

### 3.1 The campaign spec (the contract)

The gather conversation's job is to complete a structured intent that the build consumes. This
already exists implicitly as `working_draft.user_inputs` + the locked angle set; we formalize the
pre-build summary the user confirms as a **rendered spec** whose contents ARE the build input:

- objective, product, budget (+ origin), audience
- ad count (from capacity math), angle set (LLM), per-angle ad split
- per-ad creative readiness: `generate` | `use_provided_as_is` | `copy_reference` | `copy_only`

No new table — this is `working_draft` + `phase_state.proposed_plan` + the seeded cohort. The spec
card is a projection of that state.

### 3.2 The confirmation gate

One explicit "yes, build it." Nothing generates before it (HITL). The gate is a property of the
spec being complete + confirmed, surfaced as a confirm card (deterministic two-button, reuse the
`classifyMode`/Choices pattern), not a prose "sounds good?".

### 3.3 The build orchestrator (Phase 1 — the heart)

New module `buildCohortCreatives` generalizing the `generate_remaining_creatives` background loop:

- **Input:** planId, userId, supabase, optional styleNote.
- Loads the cohort, finds all non-complete boxes.
- For each box, resolves its mode from `provided_image` + the vision catalog:
  - `use_image_as_is` → bind the user's image + generate copy only (no Fal).
  - otherwise → `generateOneCreative` (fresh, from product image / shared seeds).
- **Bounded-concurrency fan-out** (pool size ~3, tunable) instead of a sequential loop — respects
  Fal rate limits + memory while collapsing wall-clock.
- Writes each box via `applyBind` **as it lands** (re-load + bind by `ad_index` so concurrent
  writes don't clobber). Patches `generation_progress` after each.
- **Resumable + re-triggerable:** re-calling fills whatever is still open. A box that fails stays
  open; its row is untouched.
- Flips `generating → ready_for_edit`, drops the completion message.
- **No `no_approved_seed` gate** — style-seeds from approved boxes when present, else product image.

`generate_remaining_creatives` becomes a thin wrapper over this (delegates behind a flag, keeps the
sequential path as fallback). The single-creative curate gear (`generate_creative`) stays for
post-build edits/one-offs.

### 3.4 Trigger + progress

- The confirm "yes" (Phase 3) calls `lock_creative_angles` (if not already) then kicks the
  orchestrator. For MVP the trigger runs the fan-out inside the request and streams; the durable
  fallback is client-driven resume: on entering the creative tab, if `status=generating` with open
  boxes and no progress for ~90s, re-poke the build endpoint.
- Progress surfaces via the existing CreativesTab poll on cohort rows (already live). Realtime on
  `creative_cohort_drafts` is a follow-up optimization, not required for MVP.

### 3.5 Panel checklist UX (Phase 4)

On yes: `openPanel("plan")` → brief checklist (reuse `PipelineProgress`) → auto-advance to creative
tab → each completed cohort row animates in. The checklist is a projection of row + phase state.

---

## 4. Failure modes (design must handle)

1. **A single ad fails mid-fan-out** → its box stays open, orchestrator continues others, re-call
   resumes just that box. (Already the pattern in `generate_remaining`.)
2. **Background invocation frozen/killed on Vercel** → rows persisted so far survive; client-driven
   resume re-pokes. Never lose committed boxes.
3. **Timeout on a big cohort** → bounded concurrency keeps wall-clock ≈ slowest ad; if the whole set
   can't finish in one invocation, resumability covers the tail.
4. **User closes the tab mid-build** → build state is in the DB (`generation_progress` + rows), not
   the stream; reopening shows current state and resumes.
5. **Concurrent edits during build** → re-load + bind by `ad_index` before each write (already done).
6. **No product image + no shared image** → `generateOneCreative` returns `no_product_image`; that
   box stays open and Blot surfaces the ask (don't silently skip).
7. **Angles not locked** → orchestrator refuses (hard gate parity with `generate_creative`).

---

## 5. Build order (phased, each shippable + gated)

- **Phase 1 — Build orchestrator.** `buildCohortCreatives` (bounded-concurrency fan-out, no seed
  requirement, resumable). Unit-test the fan-out/mode-resolution pure parts. Wire
  `generate_remaining_creatives` to delegate behind `UNIFIED_CREATIVE_BUILD_ENABLED`. **← current**
- **Phase 2 — Creative-readiness intake** in the gather prompt + spec fields (`provided_image`
  wiring end-to-end).
- **Phase 3 — Single confirm gate.** Spec card + "yes" that locks angles and kicks the orchestrator
  in one motion.
- **Phase 4 — Panel checklist UX.** Brief → creative tab auto-advance, row-completion animation.
- **Phase 5 — Realtime** on cohort rows (replace/augment poll), completeness polish, tests.

Ship behind `UNIFIED_CREATIVE_BUILD_ENABLED` (kill switch to the current curate-first flow) until
end-to-end green, mirroring the `ADAPTIVE_STRATEGIST_ENABLED` pattern.

---

## 6. Out of scope / keep as-is

- No schema changes (cohort table + `phase_state` JSONB already carry everything).
- No new libraries (concurrency via a Promise pool).
- Keep the adaptive strategist as plan author + deterministic engine as fallback.
- Keep `generate_creative` (curate gear) for post-build edits/one-offs.
- Keep Meta push / bridge unchanged (consumes complete cohort boxes exactly as today).
