# BLOT-PROMPT-DIET

**Status:** Phases 1-3 complete + gated (LEAN_PROMPT_ENABLED), dogfood-validated ("works beautifully"). Phase 5 (caching) shipped + gated (PROMPT_CACHE_ENABLED, default on). Phase 4 **closed as not-needed** (tool descriptions already carry the contracts; caching removed the savings case — see §4). Phase 6 dogfood next.
**Started:** 2026-07-02
**Branch:** `gar/adaptive-strategist`
**Goal:** Cut the campaign-generation system prompt from ~17.4k tokens → ~10k tokens (~42%) without losing the strategist's judgment, so Blot feels like a sharp human operator (like claude.ai) instead of a mechanical rule-follower.

---

## 0. Why

The planning path runs on **Sonnet 4.6** with a **~17k-token, mostly-imperative system prompt** (voice.js + buildSimplePrompt.js, ~13.4k words). Anthropic's current agent-design guidance is explicit for these models: over-prescriptive prompting *reduces* output quality and causes rigid, mechanical behavior; put "when to call a tool" in the tool's description; enforce hard rules in code, not prose; use one silence-default to control narration. The current prompt is the opposite — a decision tree encoded as prose. That's the mechanical feel, the choppiness, and the self-contradiction when rules collide.

The architecture is sound. This is a **prompt + tool-description + caching** effort, not a pipeline rewrite.

## 1. Principles (from Anthropic agent-design guidance)

1. **Trust the model.** Less prescriptive prompting. Delete decision-tree prose; keep judgment.
2. **"When to call X" lives in tool `description`s**, not the system prompt (measurable lift on Sonnet 4.6 / Opus 4.8).
3. **Hard rules are code gates**, then the prose is deleted. Prose rules get violated; code gates don't.
4. **One silence-default + tools-first** replaces the scattered narration rules (fixes the choppiness).
5. **Genuine strategic judgment stays** in a lean prompt — that's what the LLM is for.

## 2. What MUST survive (load-bearing judgment — do not cut)

1. STATE THE CALL even against user intent — math wins, not agreeableness.
2. Budget verdict + delivery-outcome gates (adequate / borderline / inadequate; healthy / learning-limited).
3. Three-layer funnel diagnosis (ad → landing page → structure/math).
4. Ground every number with tools; never quote training data.
5. Budget handshake — never silently infer a budget (also enforced in code via `budget_origin`).
6. Find where the money leaks before prescribing (no wrong-layer fixes).
7. Explain like a business owner — every metric = WHAT KIND + UNIT, dollar context.
8. Silent tools, one natural reply — no process narration, no tool names exposed.
9. Never reveal the mechanism — first-person strategist, not a tool conductor.
10. Human-in-the-loop — every mutation is an approval card.
11. Conversion-event reasoning is the LLM's (pick_optimization_event returns facts).
12. Listen to the user's real numbers over benchmarks.

## 3. What gets cut (from the audit)

- **DELETE-DEAD:** the `IDENTITY` capability-tour template (~220w), the `PLAN INTENT` / `propose_campaign_start` "Plan a campaign" button rule (~150w, already overridden), and other references to the dead button/intake machinery.
- **MOVE-TO-TOOL:** "CALL FIRST, NARRATE SECOND", per-mention orchestration, the `@`/`#` picker UX, and the field-gate mechanics → into the relevant tool `description`s (or a deterministic helper for the `@` hint).
- **TRIM (biggest wins):** collapse the GEO choreography (~350w), the case-by-case BUDGET DISCIPLINE prose (~300w), and the ❌/✅ example parades in TRANSLATE MATH / FORBIDDEN / first-person (~680w) down to one example each. Compress the after-plan-card and analyst-consent choreography.

Target per block (words): voice.js 6,324 → ~4,200; buildSimplePrompt.js 7,043 → ~3,600.

## 4. Build plan (phased, gated)

Ship behind **`LEAN_PROMPT_ENABLED`** (default off) so the current ~17k-token prompt stays the live fallback and we A/B by flag — same pattern as `ADAPTIVE_STRATEGIST_ENABLED`.

- **Phase 1 — Lean voice module** (`voiceLean.js`): ✅ DONE. BLOT_VOICE/TOOL_POLICY/BEHAVIOR/FORMAT dieted (6,324 → ~3,040 w), load-bearing rules preserved, ONE "HOW YOU WORK — gather silently, answer once" silence-default (the choppiness fix) replacing the scattered narration rules. CANONICAL_OUTPUTS exported from voice.js + imported (one source of truth).
- **Phase 2 — Lean planning blocks** (`planningLean.js`): ✅ DONE. PLANNING/UNIFIED_BUILD/MANAGING/ANALYST dieted (~4,800 → ~3,941 w), every grounding invariant kept.
- **Phase 3 — Wire** (`buildSimplePrompt.js` + `leanPromptFlag.js`): ✅ DONE. Flag selects lean vs full set. Tests + build green. (`@`-hint kept as a lean one-liner for now; the deterministic-helper move rides with Phase 4.)
- **Phase 4 — Tool-description pass:** ✅ CLOSED, NO CODE CHANGE. Audited the target tools — the "when to call X" triggers AND the input contracts already live in the tool `description`s, param `.describe()`s, and even the error messages (`consult_budget_assessment`: "pass... BOTH price_cents AND aov_cents"; `compute_break_even`/`compute_target_cpa`: "pass aov_cents + margin_pct explicitly... or set them on the product first"; `recommend_test_size`: "Grounded facts for deciding HOW MANY ADS and ANGLES"). There is nothing left to move — the destination already has the content. And **Phase 5 removed the savings rationale**: tools + system now share one cached prefix, so deleting the prompt's redundant reminders saves ~nothing (cached at 0.1x) while risking a dogfood-validated prompt. The prose reminders are belt-and-suspenders that plausibly help the model comply. Per "remove before adding / don't overcode," we leave the working prompt alone.
- **Phase 5 — Caching:** ✅ DONE + gated (`PROMPT_CACHE_ENABLED`, default on, kill-switch). The system prompt now rides as a leading system **message** with `providerOptions.anthropic.cacheControl = { type: "ephemeral" }` (chatStreamUnified.js). Anthropic caches tools → system → messages, so one breakpoint on the system message caches the (large) tool schemas AND the ~6.7k-token system prompt. Within a turn the 12-step tool loop re-sends that prefix every step; steps 2-12 (and repeat turns inside the 5-min window) now read it from cache at 0.1x instead of full price. Behavior-neutral (identical model input); non-Anthropic fallbacks ignore the `anthropic` namespace. Covers ALL live chat paths (planning, analyst, converse) since they all funnel through chatStreamUnified. Verify in prod via `usage.cachedInputTokens` / provider metadata `cache_read_input_tokens`.
- **Phase 6 — Dogfood + measure** feel; flip the lean flag default-on when green.

## 6. Product-wide diet (round 2) — other chat paths

Audited all 27 live LLM system prompts (4 parallel explorers, traced from routes). Key correction: `reason.js` (the analyzer) is NOT dead — it's reached by 3 routes (report route, in-chat runCampaignReport tool, continuous monitoring). Verified directly.

**Insight:** the diet fixes *conversational* mechanical feel. It transfers to chat-voice prompts; it does NOT transfer to structured extraction/classifier/analysis prompts (no user reads them, their examples are load-bearing for accuracy, and caching already blunted the token cost). So "diet the whole product" = diet the conversational surfaces, not a blanket rewrite.

Shipped (all gated behind `LEAN_PROMPT_ENABLED`, full versions kept as fallback):
- **Creative-phase chat** (`buildSimpleCreativePrompt.js`) — was still on FULL voice.js even with lean on; now selects voiceLean + a dieted `CREATIVE_STRATEGY_LEAN` (all 14 load-bearing behaviors kept: image-first, angle ceilings, diversity, consent-lock, one-at-a-time build + review pause, fill-the-rest). Test added.
- **funnelEstimator** (`funnelEstimator.js`) — `SYSTEM_PROMPT_LEAN`, 46% cut, grounding rigor intact (spread guardrail, 2025/2024 sourcing, unknown≠absent, no-fabricate).
- **buildVisualConcept** — collapsed the 3× anti-beauty-shot restatement; kept all 4 techniques + product-locked/no-text rules.
- **buildAdPrompt** — only the 9-line `DEFAULT_TONE` → 3-line `DEFAULT_TONE_LEAN`. Honest finding: the "HEAVY / contamination bug" verdict was WRONG — the few-shot contamination is already defended in code (`pickContrastingExample` guarantees cross-category examples + explicit don't-copy guards ×3); the rest is load-bearing generation machinery (slots, citations, ANTI_FABRICATION_RULE, few-shot that measurably helps). Not churned.

Deliberately NOT dieted (high-stakes / not a chat-feel problem): the **analyzer** (`reason.js`, Opus 4.8, drives money moves — field-reading guidance prevents partial-day misreads), `classifyMode` (per-turn router, examples load-bearing for routing), brand/image **classifiers** (already near-lean, correct constraint-spec design).

**Pending:** dogfood the creative-phase + funnel + visual diets. Then the big cleanup — flip `LEAN_PROMPT_ENABLED` default-on and DELETE the full voice.js/planning fallback (nothing live uses it once creative is on lean).

## 5. Out of scope (for now)

- No pipeline changes (build_campaign, orchestrator, cohort table stay).
- No schema changes.
- State consolidation (working_draft / phase_state / conversation.metadata) is a separate, later effort.
