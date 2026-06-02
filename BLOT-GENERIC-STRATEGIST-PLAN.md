# Blot — Adaptive Strategist (Any Business, Conversational Plan)

**Status:** Design → eng review
**Branch:** `gar/image-studio` (current)
**Author:** Garwing + Claude
**Date:** 2026-06-02

> **On the word "generic."** The *architecture* is universal (handles any business model).
> The *output* must be the opposite of generic — curated and specific to this user, built
> from their scraped brand, products, and real numbers, with the intent to build, develop,
> and scale campaigns that actually find them success. Universal architecture, user-specific
> output. The whole design exists to funnel down to *this* user, not up to a bland average.
> See §3.5 (Specificity contract) — it's the make-or-break, not a nice-to-have.

---

## 0. Eng Review Decisions (2026-06-02, locked)

Scope posture: **full 6-phase scope, proceed as written** (no reduction).

| # | Decision | Choice |
|---|---|---|
| A1 | Rollout safety | **Flag-gate the invert + keep the deterministic engine as fallback** (revised from hard-cutover after cross-model challenge: `computeBudgetStrategy` has ~9 live import sites incl. a UI card, and the LLM-judge eval is too noisy to be the sole gate). Ship behind a feature/env flag; flip per-objective once the flag runs clean in production; delete the old engine LAST. One-line revert. The eval *informs when to flip*; the flag is the safety net. Also unblocks shipping non-SALES to a few real users (demand validation) without risking the working SALES path. |
| A2 | Living-plan model | **Materialize-then-live-edit.** Plan first persists when core economics+budget exist (reuse `articulateProposedPlan`/fused-emit); every later conversational change writes the relevant `plan_data` slice + panel revalidates. No invalid partial writes. |
| A3 | Grounding guard | **Enforce by construction.** Plan schema separates LLM-authored prose fields from tool-computed numeric fields; numeric fields are populated ONLY by orchestration from tool results — the LLM has no numeric slot. Light regex backstop on prose. No fragile post-hoc provenance parsing. |
| A4 | Context brief | **Shaped, capped brief + data-availability manifest.** Strategist reads a manifest of present/absent/stale per dimension so "I don't have your X, here's my default" is honest, not guessy. Refresh trigger on product/brand/economics change. |
| A5 | plan.status | **Clean collapse to `draft → creatives_ready → pushed` (3 states), done now** (MVP, no live data to migrate). Keep `creatives_ready` so the generate-images gate is representable. Authorized schema change. |
| A6 | Meta validity | **Extend the existing guardrails layer** (`supportedObjectives`, `budgetFeasibility`, …) as the single validity source the strategist's tools consult. No parallel table. |
| C1 | Math DRY | **Math tools = the one canonical implementation.** Thin wrappers over the pure functions; all callers route through them; delete the duplicate CPA/break-even/funnel/seasonality copies. |
| C2 | Budget strategy | **Delete-and-move.** Strip `computeBudgetStrategy` (537 lines) to the deterministic risk-math tool (kill/scale thresholds); move pacing + frontload + case selection into the grounded strategist. Don't polish code the thesis deletes. |
| T1 | Eval rigor | **Full eval harness gates the cutover.** Real scraped users across ≥4 business models; LLM-judge specificity rubric (pass threshold); automated numeric-provenance assertion; golden SALES regression. Runs on every prompt change. |
| P1 | Math invocation | **Split the math by dependency** (refined from "precompute everything" after cross-model challenge — precompute-all is circular with §3.1's LLM-picks-strategy thesis). Three steps, ONE model round-trip: (1) precompute strategy-INDEPENDENT numbers (break-even, target cost-per-result from economics) + hand the LLM the legal objective/event/structure options with implications; (2) LLM returns a structured strategy choice; (3) orchestration deterministically computes the choice-DEPENDENT numbers (learning floor for the chosen event, budget split for the chosen structure) in code and fills the numeric slots. Keep 1-2 live tools for interactive what-ifs only. |
| M1 | Monitoring guard | **(New, from cross-model challenge.)** Monitoring generalization stays out of scope (§8), BUT add a guard: for non-SALES/non-ecom, the ecom analyzer (funnel taxonomy, 50-purchases, diagnostic branches) does NOT fire. Show objective-agnostic Meta-native metrics (spend, cost-per-result vs target, delivery/frequency) + label deep diagnostics "coming for your business type." Prevents a nonsensical ecom dashboard for the exact users this effort targets. |

**Refinements folded in from the outside-voice review:**
- **A3 is necessary but not sufficient.** By-construction provenance only guarantees "no freehand digits"; it does NOT guarantee the *premise* is right (the LLM still chooses `value_per_conversion`, which event, which inputs — a wrong premise yields a "grounded" wrong number). So the T1 eval AND the conversation must validate premises (especially confirming `value_per_conversion_cents` with the user), not just provenance. This is where specificity is actually won or lost.
- **A2 needs explicit write mechanics.** "Write the plan_data slice + revalidate" must specify debouncing + optimistic-vs-server reconciliation, because the live architecture deliberately keeps `useChat` local to avoid 30-60x/sec re-renders. Define: when a strategist turn writes plan_data, how the panel revalidates without thrashing, and what happens if a tool writes a number the user is editing.

These supersede any conflicting wording in the sections below (notably: §3.2 "tools the strategist calls" → split-math-by-dependency per P1; §3.3 → materialize-then-edit per A2; §6 → 3-state collapse now per A5; §8 → add the M1 non-SALES analyzer guard; §10 risk #2 → flag-gate + fallback per A1, eval informs the flip).

---

## 1. Goal

Today Blot can only plan **SALES + ecom_dtc** campaigns, and creation is a fixed
linear wizard (intake → plan → creatives → review). We want:

1. **Any business, any niche, any objective — with a plan curated to *this* user.** A user
   describes whatever they sell (ecom, lead-gen, SaaS, local service, app, info product) and
   Blot produces a strong campaign plan grounded in their own brand, products, and numbers —
   not a template that could've been written for anyone.
2. **Strong recommendations by default.** Most users don't know what to spend, how many
   angles to test, or how to structure a campaign. Blot recommends — it doesn't just
   collect answers.
3. **A flexible conversation, not a wizard.** The user can enter anywhere ("how many
   angles?", "what should I spend?", "run ads for these images"). Blot pulls the
   prerequisites it needs forward, answers, and updates a living plan.
4. **The plan reflects real Meta settings + creatives** the user can adjust.

**Design bar (non-negotiable from the user):** keep it simple. Remove layers, don't add
them. Build best-practice at the source. **Let AI do what it's best at** — strategy and
conversation — and keep deterministic only what must be exact (math, platform validity).

---

## 2. Why it's locked today (diagnosis)

The current engine is the *opposite* of "let AI do what it's best at." ~75% of a plan is
computed by deterministic builders; the LLM's entire contribution to a v5 plan is two
cosmetic strings (`restraint_reasons`), and a `NUMERIC_LEAK` regex hard-fails it if it
mentions a number. ([proposePlanDocument.js:128-136](src/lib/ai/agents/strategist/proposePlanDocument.js#L128-L136))

That deterministic machinery is *why* it only does DTC. Every builder assumes the ecom
funnel: target CPA = `AOV × margin`, profitability = a single-product revenue equation,
the learning floor = Meta's 50-**purchases** rule, the structure builder hardcodes
ASC + prospecting/retention. To support another business model under this design you'd
**clone the whole machine per model** — the 40 playbooks become 200. That's the
complexity spiral we're rejecting.

**The lock is in three thin places, not the math:**

- **Gates:** `v5_path_only` reject ([proposePlanDocument.js:120](src/lib/ai/agents/strategist/proposePlanDocument.js#L120)), the intake `gapClassifier`, and the `OUTCOME_SALES` schema lock.
- **Schema enum / labels:** `aov_cents`, `margin_percent`, `purchase` baked into field names.
- **Deterministic orchestration:** `buildCampaignStructure`, the prefill builders, ~40 playbooks.

**Key finding — the math already generalizes.** `computeTargetCpa`, `calculateBreakEvenCPA`,
`calculateBreakEvenROAS`, `calculateMinBudgetForLearning`, `projectCpaFromFunnel` are pure
functions whose math is business-model-agnostic; they're only *named* for ecom. And
`objectiveMapping.js` already maps all five Meta objectives. So the invert is mostly
**deleting orchestration + removing gates + renaming the value concept** — not rewriting math.

---

## 3. Target architecture

### 3.1 The structure is a dependency graph, not a flow

There is a small graph of decisions, each with prerequisites. **The edges are the only
thing that must be deterministic; the order you walk them is free.**

```
product ──► economics ──► objective / conversion event ──► budget ──► structure
                │                                            │
                └──────────► audience ◄──────────────────────┘
                                  │                           │
                                  └──► angles ◄── (budget → how many)
                                         │
                                      creatives ──► launch
```

- **economics** = value-per-conversion + margin (ecom: AOV + margin; leads: value-per-lead;
  SaaS: LTV or first-payment + margin; service: value-per-booking). Generic concept,
  same math.
- **conversion event** = what the campaign optimizes for (Purchase, Lead, Complete
  Registration, Add-to-Cart, Content View, etc.) — the LLM picks it for the business;
  a deterministic table validates objective→event legality for Meta.

When the user enters at any node, Blot resolves the **unmet prerequisites upstream**
first ("before I size angles I need the product and rough budget — here's why"), then
answers and updates the plan.

### 3.2 The split: deterministic core vs AI core

**Deterministic core (small, universal — the only things that must be exact):**

1. **The dependency graph** — prerequisites per decision, and "what's required before
   launch" (economics + budget + assets + objective + conversion event).
2. **~5 math tools** the strategist calls (all parameterized on *value-per-conversion*
   and *conversion-event*, not AOV/purchase):
   - `break_even` (ROAS + max cost-per-result from value × margin)
   - `target_cost_per_result` (value × margin × buffer)
   - `learning_floor_budget` (target × 50 / 7, seasonality-aware)
   - `project_cost_per_result_from_funnel` (CPM/(CTR×CVR×1000))
   - `creative_capacity_from_budget`
3. **Meta API validity** — valid objective→optimization-event pairs, budget minimums,
   structure legality (ASC vs ABO vs CBO rules). A lookup table + validator, not strategy.
4. **Guardrails** (`config/blotGuardrails.js`) — prohibited niches, compliance, "never
   invent numbers."

**AI core (where the LLM is genuinely better than rules):**

- **Conversational navigation of the graph** — given any user question, know what's still
  unknown upstream, ask for it, explain why.
- **Strategy** — choose objective + conversion event for *this* business; design the
  campaign hierarchy; choose audience strategy; propose angles; write rationale.
- Guardrails on the LLM: **must** call the math tools for any number; **cannot** emit a
  number it didn't get from a tool; **must** cite the benchmark source/confidence
  (honors `feedback_no_invented_scores` + `feedback_research_quality`).

This is the inversion: the LLM is the strategist holding the math tools, instead of a
deterministic engine that boxes the LLM into cosmetic strings.

### 3.3 The plan is a living document

Stop emitting the plan as a one-shot event when the last hard gap closes. The plan is
**always just a render of `working_draft` (decided so far) + computed fields (from the
math tools).** Any topic the user resolves updates its slice. A creative section fills in
as angles are discussed, exactly like the budget section fills in when a number lands.

### 3.4 Approval gates collapse to the two real ones

The 3-step wizard (`Plan ✓ → Creatives → Review`) and the `plan.status` machine
(draft → approved → creatives_approved → pushed) exist to enforce a linear order that we
no longer want. They collapse to a **live plan panel** + only the gates that protect
money or are irreversible:

1. **Generate ad images** — a light, creative-scoped "want me to generate these?" confirm
   (Fal cost / time).
2. **Push to Meta** — the true human-in-the-loop gate (matches the non-negotiable).

Everything else (budget, structure, audience, angle direction) is conversation editing a
live plan. No status-gated steps in between.

### 3.5 Specificity contract (the make-or-break)

A universal architecture can still produce bland slop if the strategist is under-fed or
allowed to bluff. Specificity is a *designed output*, not a hope. Three first-class
requirements — each a named deliverable, not an afterthought:

1. **Context retrieval is a named deliverable, not "structured context."** The plan is only
   as good as what we funnel in. The strategist must receive a tight, high-signal brief of
   *this* user: brand voice + words-to-avoid, products + real economics, past campaign
   performance (what angles/audiences actually worked), pixel/account state, geo. This layer
   gets the same design care as the prompt. Today's `loadStrategistContext` is the seed —
   make it the deliberate, complete, well-shaped brief, not a grab-bag.
2. **Grounding-required guardrail.** Every strategic recommendation must trace to a specific
   signal: the user's own data (best), a **cited benchmark for their exact niche + objective**
   (good), or an explicit *"I don't have data on X — here's my default and why; correct me"*
   (honest). Ungrounded confident strategy claims are banned — the same spirit as the
   no-invented-numbers guard, extended from numbers to strategy. Can't ground it → lower the
   confidence or ask. (Honors `feedback_no_invented_scores` + `feedback_research_quality`.)
3. **Funnel general → specific.** The strategist uses breadth to pick *what kind* of campaign
   fits the business model (where the LLM beats rules), then grounds *every specific
   recommendation* in this user's data or cited benchmarks (where slop dies).

**The eval that matters most:** put a real scraped user through the flow and check whether the
plan is visibly about *them* — or could have been written for anyone. That's the bar this
whole effort has to clear. Elevated to a top risk (§10), co-equal with numeric discipline.

---

## 4. What changes, concretely

### 4.1 Remove the gates
- Delete the `v5_path_only` reject; plan generation runs for any objective/business.
- `gapClassifier` + `REQUIRED_FIELDS`: hard gaps stay **product + economics + budget +
  assets**, but become business-agnostic (economics = value-per-conversion + margin, not
  "AOV"). Objective + conversion event become **strategist-resolved**, not gated cards.
- Schema: replace the `OUTCOME_SALES` lock with the full objective enum (already exists in
  `objectiveMapping.js`).

### 4.2 Generalize the value concept (rename, don't rebuild)
- Introduce a neutral economics shape on `working_draft` / `plan_data`:
  `value_per_conversion_cents`, `margin_percent`, `conversion_event`, `objective`.
  Keep `aov_cents` as an alias view for ecom so existing reads/UI don't break.
- Math tools take `value_per_conversion_cents` instead of `aov_cents`. The functions are
  unchanged internally (verified pure + generic); only param names + call sites move.

### 4.3 Replace deterministic orchestration with the strategist
- The strategist LLM, given structured context (brand, products, budget, benchmarks) +
  the math tools + the validity table, produces: objective, conversion event, structure,
  audience, angle count + directions, and rationale. It **calls tools for every number.**
- `buildCampaignStructure` and most of the ~40 playbooks fold into **structured context**
  the strategist reads (e.g., "ASC is preferred when budget ≥ X" becomes a documented
  heuristic in context, not a hardcoded builder). Keep only the deterministic pieces that
  are *validity*, not *strategy*.
- `proposePlanDocument` shrinks to: validate the strategist's output (numbers came from
  tools, objective/event legal, guardrails pass) → persist living plan. Not a generator.

### 4.4 Make the conversation flexible (build on the recent restructure)
- The recent conversational-gather work (`runBlot` + `set_budget` + `articulateProposedPlan`)
  is the right foundation — extend it, don't replace it.
- The strategist prompt teaches the dependency graph: for any user topic, resolve unmet
  prerequisites first, recommend strongly, then update the plan.
- Entry points all land in the same `runBlot` conversational turn; no separate synthetic
  march.

### 4.5 Collapse the wizard UX
- `CampaignDetailContent` / `PlanBriefView` become a **live plan panel** that renders the
  current `plan_data` (including a creatives section), not a 3-step wizard.
- Delete `WizardFooter`'s step-gating; replace with the two confirm points
  (generate-creatives, push-to-Meta).
- Simplify `plan.status`: the draft→approved→creatives_approved ladder collapses. Proposed
  minimal states: `draft` (live, editable) → `pushed`. (Schema change — see §6, needs
  explicit approval.)

---

## 5. UX: the conversation model

- **Blot has an opinionated default path** (product → economics → objective → budget →
  structure → audience → angles → creatives → launch) it nudges toward when the user has
  no preference.
- **But it yields to the user's entry point** and pulls prerequisites forward:
  - "How many angles should I test?" → "Depends on budget and what you're selling. Which
    product, and roughly what can you spend? Then I'll size it so each angle gets enough
    spend to read."
  - "What should I spend?" → Blot always recommends (computes with cold/US defaults today;
    keep that), explains the learning-floor reasoning.
  - "Run ads for these images" → assets satisfied; Blot back-fills product/economics/budget.
- **The living plan panel updates in real time** as topics resolve, so the user always
  sees current state. No "emit" moment.

---

## 6. Data model

- `plan_data` gains a generic `economics` block (`value_per_conversion_cents`,
  `margin_percent`, `conversion_event`, `objective`) with `aov_cents` kept as an ecom
  alias for backward compat. **Additive — no destructive change.**
- **Schema changes requiring explicit approval (per CLAUDE.md "no schema changes"):**
  - `campaign_plans.status` CHECK constraint: collapse the 4-state ladder to `draft` /
    `pushed` (+ keep old values valid during transition).
  - No new tables proposed.
- The v5 top-level columns (`funnel_taxonomy_id`, `source_business_model`, etc.) stay;
  `source_business_model` now carries real values instead of always `ecom_dtc`.

---

## 7. Deterministic-layer audit (what we keep, fix, move, delete)

Audited the full deterministic surface (math/budget modules, ~40 playbooks, structure
builders, the 7-layer benchmark waterfall, gating, guardrails). The finding *confirms the
invert and simplifies it*: the genuinely valuable deterministic core is small; most of the
rest is dead, formulaic, or premature. Founder's framing, earned: **"the playbooks folder is
a first draft of the system prompts that never made it into system prompts."**

### KEEP-AS-IS — the real universal core (sound, research-backed, business-agnostic)
- **Math:** `computeTargetCpa`, `mathHelpers` (break-even ROAS/CPA, `projectCpaFromFunnel`),
  `profitabilityCheck`, `computeAdSetCount`. Math is correct and already model-agnostic.
- **Builders:** `buildGamePlan` (checkpoint scheduling), `buildDecisionWhys` (pure rationale).
- **Playbooks (the 4-5 that are genuine law):** `scalingDecisionPlaybook` (Cohen's power
  analysis, adaptive cooldown — best-documented file we have), `statisticalSignificancePlaybook`
  (chi-square), `compliancePolicy` (Meta policy SoT), `funnelBenchmarkPlaybook` (cited sources).
- **Guardrails engine:** the 2 hard blocks (unsupported objective, Meta budget minimum) are
  the right 2; the 3 soft advisories are correctly tiered.

### KEEP-BUT-GENERALIZE — sound, just ecom-labeled
- The math modules above: rename `aov`/`purchase` → `value_per_conversion`/`conversion_event`.
  Internals unchanged (verified pure).
- `buildLearningPhase`: the 50-events/7-day Meta rule is law; the event-cost multipliers
  (ATC = 0.25× CPA, click = 0.05×) are **unsourced guesses** — pull from benchmarks or mark
  honestly.

### MOVE-TO-LLM — strategy masquerading as deterministic rules
- `campaignStrategyPlaybooks` (arbitrary AOV thresholds, creative-mix counts),
  `budgetStrategyPlaybook` (allocation philosophy), `creativePlaybooks` (hook patterns,
  awareness levels). These are taste, not law → become grounded LLM context.
- The strategy half of `learningPhaseViability` (322 lines): it tangles learning math +
  **hardcoded business-model heuristics** ("products never get Traffic") + a CPA cascade.
  Split: keep the math, move the objective-recommendation judgment to the LLM.
- The business-decision warnings in `computeAttention` (profitability tradeoff, fallback-used)
  → let the LLM reason and articulate, not surface pre-computed flags.

### IMPROVE / FIX AT THE SOURCE (no bandages)
- `computeBudgetStrategy` (537 lines, 11-case nested if/else): overcomplicated. Simplify to a
  clear decision structure; extract frontload logic; source or move its magic numbers.
- **`overlayBench()` in `computeBudgetImpact` is an explicit "schema drift" band-aid** —
  fix the benchmark schema at the source, delete the shim. (Founder: no bandages.)
- **Magic-numbers-as-fact:** 25% repeat rate, 40% match rate, 2.5× min-spend, 70% floor ratio,
  2× frontload, CPM 1.4/0.7 fallbacks — all unsourced. Per `feedback_research_quality`: each
  must be cited, or moved to LLM judgment, or honestly labeled "empirically tuned." No
  number pretends to be law without a source.
- **Redundancy:** CPA computed in 3 places, break-even in 2, funnel projection in 2,
  seasonality applied inconsistently in 3. Consolidate to one source of truth each.

### DELETE — dead weight
- ~30+ playbooks with 0-1 imports (dead scaffolding): `funnelMessagingPlaybook`,
  `metaUpdatesPlaybook`, `educationPlaybook`, `creativeDirectionPlaybook`,
  `campaignLifecyclePlaybook`, etc. Confirm zero live imports, then remove.
- `buildCampaignStructure` (now just a legacy shape adapter) → strategist + validity table.
- `v5_path_only` gate; `OUTCOME_SALES` schema lock; `WizardFooter` step-gating; the
  `approved`/`creatives_approved` status rungs.
- `blotGuardrails` `MUST_NOT_DO` static list → move the rules into the system prompt (the
  list's only consumer is a prompt-injector anyway). Keep `SENSITIVE_NICHE_CATEGORIES` but
  actually *wire* it into gating (today it's defined, never used).

### The benchmark waterfall — collapse now, scale later
The 7-layer waterfall (L1 account → L2 brand → L3/L4 platform → L5/L6/L7 curated) is
**premature optimization for data that doesn't exist yet.** L1-L4 require account/brand/platform
campaign history that a young Blot mostly doesn't have, so the system lands on the L5-L7
curated tables ~95% of the time — after paying for 3 async queries + 400 LOC. **Key reframe:
the moat is the data, not the waterfall code.** Collapse to 2 live layers now (curated
industry×objective → cross-industry medians) and keep the L1-L4 logic dormant behind a
maturity/feature flag that flips on when real campaign volume exists. Don't build the
cathedral before the congregation arrives — but don't demolish the blueprint either.

---

## 8. Scope boundary — monitoring stays out (for now)

The recently-built v5 **monitoring/analyzer** engine (7-layer benchmark waterfall, 11
diagnostic branches, ecom funnel taxonomy in `BLOT-V5-ARCHITECTURE.md`) is *more* deeply
DTC-coupled than the create side. Generalizing creation will outrun it. **This plan scopes
to creation only.** Generalizing monitoring is a separate, later decision — flagged so we
don't silently ship a generic create path feeding an ecom-only analyzer.

---

## 9. Build phasing (small, reviewable commits)

- **Phase 0 — Cleanup the deterministic surface (low-risk, high-clarity, mostly no behavior
  change).** Delete the ~30 dead playbooks (confirm zero imports first); delete the
  `overlayBench` schema-drift shim by unifying the benchmark schema at the source;
  consolidate the duplicated CPA/break-even/funnel/seasonality logic to one source each;
  source-or-label the magic numbers. Collapse the benchmark waterfall to 2 live layers
  (L1-L4 dormant behind a maturity flag). Tests green throughout.
- **Phase 1 — Generalize the value concept (no behavior change).** Rename math params to
  `value_per_conversion`; add `economics` block with `aov_cents` alias; split
  `learningPhaseViability` (keep math, peel off the business-model heuristics); verify SALES
  path identical via golden snapshot.
- **Phase 2 — Remove the gates.** Drop `v5_path_only`; open the objective enum; make
  economics business-agnostic in `gapClassifier` + `REQUIRED_FIELDS`; wire
  `SENSITIVE_NICHE_CATEGORIES`. SALES still works; a non-SALES path reaches the strategist.
- **Phase 3 — Context-retrieval brief + math tools + strategist authority (the core).**
  Make `loadStrategistContext` the deliberate high-signal brief (§3.5). Expose the math
  functions + Meta validity table as tools. Rewrite the strategist to own objective/event/
  structure/audience/angles, call tools for every number, and obey the grounding guardrail.
  `proposePlanDocument` becomes validate+persist; `buildCampaignStructure` retires.
- **Phase 4 — Living plan + UX collapse.** Plan becomes a continuous render; collapse the
  wizard to live panel + the two confirm gates; simplify `plan.status` (after schema approval).
- **Phase 5 — Flexible entry polish.** Strategist navigates the graph from any entry point;
  prerequisite pull-forward; strong default recommendations.
- **Phase 6 — Finish the moves to context.** After the strategist path is proven, move the
  formulaic strategy playbooks (`campaignStrategyPlaybooks`, `creativePlaybooks`,
  `budgetStrategyPlaybook`) into grounded LLM context and delete the code constants.

---

## 10. Risks & open questions

1. **Specificity (co-top risk).** A universal architecture can still emit bland slop if the
   strategist is under-fed or allowed to bluff. Mitigation: the §3.5 specificity contract —
   context-retrieval as a named deliverable + grounding-required guardrail + the "is this
   plan visibly about THEM?" eval on a real scraped user. This risk is co-equal with #2.
2. **LLM numeric discipline (co-top risk).** The whole design depends on the LLM *always*
   calling math tools and never emitting a freehand number. Mitigation: the repurposed guard
   hard-fails any number not traceable to a tool call this turn; retry-then-canned.
   Needs real eval before deleting the deterministic generator.
2. **Conversion-event correctness across models.** Picking the wrong optimization event
   (e.g., Purchase for a business with no pixel purchase signal) is a real failure mode.
   The validity table + a "do you have signal for this event?" check guards it.
3. **Profitability for non-AOV models** (SaaS LTV, subscription, service). The math is
   generic given value-per-conversion, but *sourcing* that value is the hard part. Phase 0
   should define how each model supplies it (user-provided, with a sane prompt).
4. **The monitoring mismatch** (§8) — must be explicitly acknowledged, not discovered in
   production.
5. **Schema approval** for the `status` collapse (§6).

---

## 11. Verification & test strategy

- **Golden SALES regression:** the existing SALES+ecom path must produce an equivalent
  plan after each phase (snapshot test on `plan_data`).
- **Numeric-provenance test:** assert the strategist's plan contains no number absent from
  a tool-call result that turn.
- **New-model smoke:** end-to-end plan for a lead-gen and a service business (no AOV).
- **Flexible-entry test:** entering at "how many angles" surfaces the budget/product
  prerequisite before answering.
- `npm test` after each phase; extend `runBlot.stream.test.js` + `proposeAndEmit.test.js`.

---

## 12. Eng Review Outputs (2026-06-02)

### What already exists (reuse, don't rebuild)
- **Conversational gather:** `runBlot`, `set_budget`, `articulateProposedPlan` — the foundation. Extend.
- **Math:** `computeTargetCpa`, `mathHelpers` (break-even, funnel projection), `profitabilityCheck`, `computeAdSetCount` — sound, already model-agnostic. Wrap as the canonical tools (C1).
- **Precompute pattern:** `computeDecisionContext` already precomputes a deterministic block before the LLM turn — P1 extends this (split-by-dependency).
- **Objective mapping:** `objectiveMapping.js` already maps all 5 Meta objectives. The enum lock is artificial.
- **Validity:** `supportedObjectives`, `budgetFeasibility` guardrails — extend into the single validity source (A6).
- **Creative pipeline:** cohort-draft flow + 2-column editor — reuse, just not gated behind a separate phase.
- **State:** `working_draft` + `plan_data` already hold what a living plan renders from (A2).
- **Materialize/emit:** `articulateProposedPlan`/fused-emit + CampaignLinkCard — reuse for the materialize moment (A2).

### NOT in scope (deferred, with rationale)
- **Monitoring/analyzer generalization** — deeply ecom-coupled (funnel taxonomy, 7-layer waterfall, 50-purchases). Out of scope; M1 adds only a guard so non-SALES doesn't see a broken ecom dashboard. Separate effort (TODO).
- **Multi-platform (Google/TikTok)** — Meta only. `objectiveMapping.js` has a Google stub; not this effort.
- **L1-L4 benchmark layers** — kept dormant behind a maturity flag (Phase 0 collapses to 2 live layers). Re-activate when campaign volume exists.
- **Lookalike/audience experimentation** — keep current behavior.
- **Deleting the SetupCard React components** — already unwired; physical deletion is a separate cleanup pass.

### Failure modes (per new codepath)
| Codepath | Realistic failure | Test? | Error handling? | Silent? |
|---|---|---|---|---|
| Strategist picks conversion event | Picks an event the user has no pixel signal for (e.g. Purchase, no purchase pixel) | T1 new-model eval + validity guard | A6 validity + "do you have signal?" check | No — surfaced |
| Premise (`value_per_conversion`) wrong | LLM coaxes a wrong value → "grounded" wrong CPA | T1 eval validates premise + conversation confirms | Conversation must confirm with user | **Risk: silent if not confirmed** → A3 refinement |
| Grounding by construction | LLM smuggles a number into a prose field | Schema-shape unit test + prose regex backstop | Regex backstop + retry | No |
| Living-plan write (A2) | Tool writes a number while user edits same field | A2 reconciliation test | Debounce + optimistic reconciliation (must spec) | **Risk if unspecced** |
| Non-SALES push → monitoring | Ecom analyzer fires on a SaaS campaign | M1 guard test | M1 suppresses ecom analyzer | No — Meta-native metrics shown |
| Flag-gated cutover | Invert flag on, LLM underperforms | T1 eval informs flip; flag off = instant revert | A1 fallback to deterministic engine | No — one-line revert |

**Critical gaps flagged:** the *wrong-premise* failure (no test AND could be silent if the conversation doesn't confirm `value_per_conversion`) — A3 refinement + T1 premise-validation must close it. The *A2 write-race* (silent if reconciliation unspecced) — A2 must specify mechanics before Phase 4.

### Parallelization strategy
Phases are largely sequential (each builds on the prior engine state), but two independent lanes exist:
- **Lane A (engine):** Phase 0 cleanup → Phase 1 value-concept → Phase 2 gates → Phase 3 strategist invert + precompute. Shared core (`proposePlanDocument`, math, strategist) — sequential.
- **Lane B (eval harness, T1):** the eval harness + golden SALES regression can be built in parallel with Lane A Phases 0-2, since it tests behavior, not implementation. It must be READY before Phase 3's flag flips on. Independent files (test/eval dirs).
- **Lane C (UX collapse, Phases 4-5):** frontend (wizard→living panel) depends on Lane A Phase 3 landing (the plan shape). Starts after Phase 3. Touches `CampaignDetailContent`/`WizardFooter`/panels — disjoint from engine files, so once Phase 3 lands, C can run parallel to Phase 6 (playbook deletion).

Execution: **Lane B in parallel with Lane A from the start.** Lane C after Phase 3. Phase 6 (delete folded playbooks) parallel with Lane C. Conflict flag: Lane A Phase 3 and Lane C both touch `plan_data` shape — Phase 3 must finalize the schema before C consumes it.

## 13. Phase 3 build-spec — the strategist invert (the core, grounded)

Phase 0 is complete (see §0 / git). Phases 1-2 sub-items proved either cosmetic (the
value-concept rename — the math is already business-agnostic, verified) or premature
(splitting `learningPhaseViability`, opening gates) because they depend on the strategist.
And building strategist sub-modules unwired-ahead-of-their-consumer would recreate the
orphaned-playbook anti-pattern Phase 0 cleaned up. So the invert ships as ONE cohesive,
wired build — each sub-commit below is wired into the live (flag-gated) path as it lands.

**Verified seams (the real code the invert transforms):**
- `proposePlanWithLLM({ workingDraft, contextSnapshot, decisionContext })` — `llmPlanGenerator/index.js:35`. The LLM call. Today returns a v4-ish proposal; the invert restructures its contract.
- `articulateProposedPlan(...)` — `strategist/proposeAndEmit.js`. Orchestration: proposePlanWithLLM → sanityCheck → fallback → emit. Called by `runBlot` + `syntheticTrigger`.
- `routeObjective(objective, input)` — `plan/routeObjective.js`. Deterministic per-objective builders (SALES/LEADS/APP today; throws otherwise).
- `proposePlanDocument` tool + `llmPlanGenerator/schema.js` — the `v5_path_only` gate + `OUTCOME_SALES` enum lock to open behind the flag.
- Flag precedent: `process.env.REEL_GENERATION_ENABLED === "true"` (`buildImageTools.js:36`) — model A1's `ADAPTIVE_STRATEGIST_ENABLED` on it.

**The strategist contract (A3 + P1 + A4, locked):**
```
Input to the LLM strategist:
  - context brief        (A4: shaped, capped, high-signal — brand voice, products,
                          past performance, pixel/geo)
  - availability manifest (A4: each dimension present | absent | stale — so it knows
                          what it's missing → honest "I don't have your X")
  - precomputed strategy-INDEPENDENT numbers (P1 step 1: break-even, target
                          cost-per-result from economics — no strategy needed)
  - legal options menu   (A6: objective→event pairs + structures legal for this
                          business, from the extended guardrails)
Output from the LLM strategist (structured, A3):
  - strategy CHOICE only: objective, conversion_event, structure, audience approach,
    angle directions, rationale prose, restraint reasons
  - ZERO numeric slots — the schema has no field the LLM can put a number in
Then (deterministic, P1 step 3, no extra round-trip):
  - code computes strategy-DEPENDENT numbers (learning floor for chosen event, budget
    split for chosen structure) and fills the numeric fields of plan_data
```

**Ordered, wired sub-commits (each verifiable; flag-off guarded by the golden net):**

1. **Flag + pass-through.** Add `ADAPTIVE_STRATEGIST_ENABLED` env flag. When off (default),
   every path is byte-identical to today (golden net + full suite prove it). When on, route
   through a new `adaptiveStrategist/` entry that initially just delegates to the existing
   path. Wired, no behavior change. *Verify: flag-off golden net green; flag-on === flag-off.*
2. **Availability manifest (A4 factual core).** `buildAvailabilityManifest(contextSnapshot)`
   → `{ dimension: 'present'|'absent'|'stale' }`. Wired into the flag-on strategist context
   immediately (consumed in sub-commit 4). *Verify: unit tests over present/absent/stale.*
3. **Legal-options menu (A6).** Extend the guardrails layer with `legalOptionsFor(business)`
   → legal objective→event pairs + structures. Single Meta-validity source. Wired into
   flag-on context. *Verify: unit tests over objective/event legality + budget mins.*
4. **Strategist choice call (A3 + P1 steps 1-2).** Restructure `proposePlanWithLLM` (behind
   the flag) to: precompute strategy-independent numbers, feed brief + manifest + menu, and
   force a structured-choice output with NO numeric slots. *Verify: schema-shape test (no
   numeric fields); numeric-provenance test; flag-off path untouched.*
5. **Strategy-dependent compute + assembly (P1 step 3).** Code computes the choice-dependent
   numbers and assembles plan_data; generalize `routeObjective` so a non-SALES choice builds
   a valid structure (generic builder or strategist-directed). *Verify: golden SALES still
   identical flag-on; new-model smoke (leads/service/SaaS) produces a valid plan.*
6. **Shaped context brief (A4 shaping).** Now that the prompt exists, shape + cap the brief
   for signal/token budget. *Verify: brief is about THIS user (feeds the T1 specificity eval).*
7. **Move the playbook heuristics in (Phase 6).** Now `learningPhaseViability`'s
   `recommendObjectiveAlternative` + the formulaic strategy playbooks fold into the
   strategist's grounded judgment; delete the code constants. *Verify: behavior parity flag-off;
   strategist covers it flag-on.*

T1 eval harness (Lane B) must be green before the flag flips on in production (A1).

## Next step

Architecture, data flow, and edge cases are locked (§0); Phase 0 complete; the Phase 3
build is decomposed above into wired, verifiable sub-commits. Start: **sub-commit 1 (flag +
pass-through)**, then 2-7 in order. The golden SALES net guards flag-off throughout; the T1
eval gates the flag flip.

---

## 14. v4/v5 representation collapse — migration design (the invert's wiring blocker)

**Status:** designed, grounded in a verified consumer map (2026-06-02). User chose the full
collapse over the assembler bridge. This is the gate that lets the proven invert (§13) go live.

**Why it exists:** two plan representations coexist. (a) Canonical `plan_data.campaigns[]`
(`PlanOutputSchema`-derived) — the proposed_plan, → `llmPlanToPlanData` → push. (b) The flat
`plan_data.ad_sets` duplicate + the per-objective builder structure (`buildSalesPlan` →
`{campaign, ad_sets, economics}`) which also feeds dashboard economics/game_plan. The invert
routes to the builders (shape b) but the live flow expects shape (a) — so it can't wire until
the shapes are one.

**Verified consumer surface (the "don't attempt blind" map):**
- `campaigns[]` readers (~25): push, customer-list, campaign-actions/execute, aggregate-benchmarks
  cron, planViewModel, getCampaignsFromPlan, llmPlanToPlanData, detectCascadedChanges,
  rollupMetricsFromCampaigns, evaluatePlanChange, applyProductLearnings, computeBudgetStrategy,
  proposePlanDocument, computeSoftWarnings, sanityCheck/*, runBlot, …
- flat `ad_sets` readers (~20, the duplicate to retire): plans/[id] route, push, **campaign-actions/execute**,
  resolveListFromPlan, getCampaignsFromPlan, buildCampaignStructure, guardrails (maxAdSetLogic,
  audienceStrategy, signalDensity), buildDecisionWhys, buildPlanAlerts, planAudit, planNeedsPixel,
  buildPlanStructure, generateCreativeBatch, computeSoftWarnings, planContextHelpers (UI), …
- `getCampaignsFromPlan` already normalizes reads (campaigns[] first, flat as fallback). **This is
  the lever** — most readers can be migrated by routing through it.

**Canonical target:** `plan_data.campaigns[]` is the single source. The flat `ad_sets` is retired.
campaign-actions/execute + push already read `campaigns[].ad_sets` FIRST and flat only as fallback,
so the direction is aligned with existing code, not against it.

**Ordered migration (each step independently verifiable; flag-off untouched until the last):**
1. **Route every flat-`ad_sets` reader through `getCampaignsFromPlan`** (the normalizer). Pure
   read-path change; unit-test each migrated reader against both shapes. No writes change yet.
2. **Stop writing the flat duplicate** once all readers go through the normalizer. Snapshot/unit
   tests confirm plan_data shape; getCampaignsFromPlan's flat-fallback stays for any legacy row.
3. **Wire the invert (§13) to produce canonical `campaigns[]`** — the assembler from builder
   structure → `campaigns[]` becomes trivial once that's the only shape (no dual maintenance).
4. **Dashboard economics/game_plan**: these read the builder structure today; keep the builders
   producing them (memory: builders are NOT deletable — they feed the dashboard), but ensure the
   canonical `campaigns[]` is the structural source.

**THE IRREDUCIBLE RISK:** `campaign-actions/execute` + `push` are live Meta-mutation (money) paths
that **cannot be runtime-tested while the Meta app is in dev mode.** Mitigation: (a) exhaustive
UNIT tests of their read logic against both shapes (the read selection IS testable); (b) a
**hold-until-Meta-live gate** on verifying the actual Meta API call — do not consider the
mutation legs "verified" until they're exercised against live Meta. This is the one place the
collapse can't be fully proven now; surface it explicitly, don't paper over it.

**Sequencing recommendation:** steps 1-3 are testable now and unblock the invert behind the flag.
The Meta-mutation verification (the untestable leg) waits for Meta-live — so the flag does NOT
flip on in production for push-bearing flows until that leg is verified live. The invert can be
exercised end-to-end behind the flag (plan generation + dashboard) before then.

---

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|--------|---------|-----|------|--------|----------|
| CEO Review | `/plan-ceo-review` | Scope & strategy | 0 | — | not run |
| Codex Review | `/codex review` | Independent 2nd opinion | 0 | — | not run |
| Eng Review | `/plan-eng-review` | Architecture & tests (required) | 1 | CLEAR | 9 issues raised + resolved, 2 critical gaps flagged |
| Design Review | `/plan-design-review` | UI/UX gaps | 0 | — | not run (UX collapse = follow-on; recommend before Lane C) |
| DX Review | `/plan-devex-review` | Developer experience gaps | 0 | — | n/a |

- **OUTSIDE VOICE:** Claude subagent ran (Codex not installed). 8 findings; 3 flipped/refined locked decisions (A1 → flag-gate, P1 → split-by-dependency, +M1 monitoring guard); 3 folded as refinements (A3 premise-validation, A2 write mechanics, citation correction); 1 strategic point (validate-demand-first) resolved by the A1 flag-gate flip.
- **CROSS-MODEL:** review + outside voice agreed on flag-gating (A1) — strong signal, user accepted.
- **UNRESOLVED:** 0.
- **VERDICT:** ENG CLEARED — ready to implement. Recommend `/plan-design-review` before Lane C (UX collapse). `/plan-ceo-review` optional (scope already debated extensively with founder).
