# Blot — the strategist loop (discovery → living plan → monitor → adjust)

**Goal.** Blot must behave like a high-performing media buyer working *for* the user, not a settings form that emits a Meta campaign. It should understand the user's business and what they already have, compose a real testing strategy (across ALL objectives), launch it, watch it, and revise it as performance comes in — so a business owner who doesn't know how to run ads ends up running successful ones.

This doc captures the whole arc as independently-shippable pieces. It supersedes nothing; it sits above the plan/creative/analysis docs and wires them into one continuous strategist. Read [[BLOT-PIPELINE-LLM-FIRST]] (the 3-layer north star) and [[BLOT-GENERIC-STRATEGIST-PLAN]] first — this extends both.

## North star (three reframes)

1. **The plan is a living thesis, not a launch snapshot.** Today the plan is written once at build and frozen; the analyzer re-derives judgment from scratch each run and never touches the plan. Instead the plan carries a *thesis* (what we're testing, the bar, what winning looks like), a *decision policy* (the data conditions under which we scale / cut / refresh / hold), and a *state* (current phase, what's decided, what we're watching for) — and it EVOLVES. The analyzer reads it and writes back to it. One object is the single source of truth from discovery → launch → analysis → adjustment.

2. **Checkpoints are state-triggered decision points, not a calendar.** A fixed `[day 1,5,7]` schedule is the wrong primitive: it can't catch a day-3 event and it treats strategy as a timetable. Replace it with data-condition triggers (enough signal to judge an ad, a threshold breached, fatigue, learning exit). Time is just one kind of trigger.

3. **Monitor reads, analysis writes.** A cheap, deterministic, READ-ONLY monitor evaluates the plan's decision policy against fresh metrics daily and fires a notification (a pointer, per [[feedback_notification_safety]]) when a decision point is hit. It never touches the campaign or the plan. The user comes in, hits Analyze; the LLM does the real-time strategist read, recommends, the user approves, and THAT analysis is the only thing that updates the living plan. Next monitor run reads the updated policy. Deterministic detection, LLM decision, human execution.

## The strategy ladder (what "angles" really is)

Blot reasons top-down; "angles" is only rung 3:

1. **Goal + destination + desired action** — what should actually happen and where (sales on-site / store visits / calls / form fills / content clicks). The objective enum is not enough: "traffic to a website" ≠ "traffic to a physical store" (different CTA — Get Directions vs Learn More — different creative, maybe a different Meta setup Blot doesn't build yet).
2. **Offer / go-to-market mechanic** — the deal: discount, free-shipping threshold, bundle, guarantee, first-visit offer, lead magnet, subscribe-and-save. Highest leverage, business-model-specific, and it CHANGES THE ECONOMICS (an offer's margin hit flows into break-even).
3. **Angle** — the buyer reason that sells the offer.
4. **Creative execution** — hook, copy, visual.

Blot today does 3–4 (plus objective at the top). It's missing the goal/destination nuance within an objective, and the offer layer entirely.

**Dynamic LLM + exactly two guardrails.** The offer/angle strategy is LLM judgment per business — NOT a hardcoded playbook or decision tree (Hormozi etc. is model knowledge, not a module). Keep only two deterministic guardrails around the dynamic reasoning: (a) **economics** — any offer recomputes break-even; a guardrail catches "this loses money at your margin"; (b) **claims/authorization** — Blot proposes ("add a guarantee?"), the user confirms; it never fabricates a claim or an offer the business didn't authorize. Everything else is taste and strategy, left to the LLM. This matches [[feedback_surface_the_llm]] + the layered architecture.

## Cross-cutting principles (apply to every piece)

- **Perceive → record → reason, never enumerate.** Users arrive on a spectrum (nothing / ideas only / some creatives / a running campaign / a mix). Do NOT build a state machine of starting states. Give Blot the ability to perceive everything (vision on creatives, read live campaigns, read stated ideas), a structured place to record it (the fact sheet), and the job of meeting the user where they are. Intelligence handles the variability.
- **No silent drops of the user's own input.** A creative the user shared and confirmed must appear in the built ads or Blot says why — never dropped to a console log.
- **Fail loud, never default silently** (from [[BLOT-PIPELINE-LLM-FIRST]]): a missing required strategic decision bounces or surfaces; it does not decay to a house default.
- **HITL always.** Nothing launches or changes on Meta without approval. The monitor only notifies.

---

## The pieces

Each piece: **what**, **current state** (grounded), **proper build**, **dependencies**.

### P1 — Goal / destination / desired-action context (discovery)
- **What.** Early in discovery, Blot confirms what the user actually wants to happen and where, and threads that through objective, optimization event, CTA, and creative. Fixes the "traffic to a store vs a website" gap.
- **Current state.** The adaptive strategist picks the objective (`buildChoicePrompt.js` STRATEGY_PRINCIPLES) but reasons about business goal only loosely; there's no explicit goal/destination/desired-action captured. Store-visit optimization isn't in `legalOptions.js` — the local-store case may not be fully buildable; flag, don't fake.
- **Proper build.** Add a discovery beat that establishes goal + destination + desired action, records it in the fact sheet, and lets it drive objective/event/CTA. Infer aggressively from business type (a salon → foot traffic), confirm in one line — never interrogate.
- **Deps.** Feeds P2 (angles/creative) and P6 (discovery/fact sheet).

### P2 — Objective-aware angles + creative
- **What.** Angles AND creative generation adapt to the objective + goal. A traffic ad optimizes click-worthiness, an awareness ad memorability, a sales ad conversion — different hooks, CTAs, framework emphasis.
- **Current state (grounded).** Objective is NOT passed into the creative prompt — `buildCreativePhaseContext.js` omits it; `buildAdPrompt.js:221` and `singleAdSchema.js:85` key CTA off awareness_level only; `frameworks.js:124-127` ASK slot is purchase-shaped ("kills purchase fear"). Angles: `buildChoicePrompt.js` generates `angle_directions` in the objective-choosing call but the guidance is awareness×brand, not objective-appropriate. Net: a traffic ad is written like a sales ad.
- **Proper build.** Thread objective + goal/destination into `buildCreativePhaseContext` → creative prompts; branch CTA, framework emphasis, and visual brief by objective; make angle guidance objective-aware in `buildChoicePrompt`. Angles + creative move together (objective-aware angles executing objective-blind creative, or vice versa, is a mismatch).
- **Deps.** P1 (goal/destination). Completes the all-objectives work ([[project_objective_all_meta]]).

### P3 — Offer / GTM layer
- **What.** Blot reasons about the offer (the deal), not just the message — dynamically per business, grounded in economics, user-confirmed. The biggest new capability.
- **Current state.** Does not exist. Plan reasons about budget/audience/angle/creative; no offer concept.
- **Proper build.** Add an offer beat to discovery: Blot proposes offer ideas with tradeoffs, recomputes break-even with the offer's margin hit (economics guardrail), the user picks/refines (claims guardrail — propose+confirm, never fabricate), it locks into the thesis and shows on the brief as a lever. The analyzer can later revisit it ("creative tests fine, the offer's the weak link"). LLM-driven, two guardrails only.
- **Deps.** Economics integration (break-even recompute). Its own design pass — largest piece.

### P4 — Duration as a real decision
- **What.** Test length is a grounded strategic call, not a silent 14-day default.
- **Current state (grounded).** `campaignPlanInputSchema.duration_days` is framed as "YOUR strategic decision, no house default," but there's no forced gate like budget/geo, no prompt beat guiding the decision, and a silent `|| 14` fallback in `buildAdaptiveStrategistInput.js:19` (DEFAULT_DURATION_DAYS), `composePrefilled.js`, `proposePlanDocument.js`, and `budget.js` toDailyCents. So Blot effectively never decides it. `computeSpendAllocation` (mathHelpers.js) exists for total budgets but isn't forced into a decision. VERIFY current schema first (recently edited).
- **Proper build.** Make duration a grounded decision: prompt beat that ties it to spend allocation (total budget) or a learning-window + runtime rationale (daily budget); a gate/bounce if unreasoned (mirror budget/geo); downstream `|| 14` fallbacks become defensive-only, never the live path. Longer term duration becomes part of the living test plan (P7).
- **Deps.** None (contained). User-flagged first concern.

### P5 — Image-intent disambiguation (perceive → confirm → bind-loud)
- **What.** For every image the user brings via `#`, Blot knows whether it's (a) a finished ad to run as-is, (b) a product photo to build around, or (c) a reference ad to emulate with the user's product.
- **Current state (grounded).** The ENGINE exists and is fully wired: `assetMappingSchema` (proposeCreativePlan.js:95-108) carries `use: drop_in|like_this|seed`; each mode routes correctly (`resolveBoxMode` in buildCohortCreatives.js:87 → generateOneCreative: drop_in runs as-is + copy-only + skips judge; like_this reads style + composites the real product via generateReplicationConcept; seed = image-to-image base). There's even a `[SHARED IMAGES]` vision-classification block. `@`=product (labeled to model, not counted as user creative), `#`=asset. GAPS: (1) intent is inferred silently at build time from conversation, no capture/confirm; (2) seed-vs-like_this ambiguity has no tiebreaker (buildSimplePrompt.js:234); (3) drop_in isn't validated against ad-readiness; (4) **silent `ad_index` mismatch** (buildCampaign.js:142-156) drops a user's mapping to a console log — user's image just vanishes, they get a generated ad. Trust-breaking.
- **Proper build.** Perceive: strengthen vision role-classification per shared image (finished ad / product photo / reference / lifestyle) into a prior. Confirm: a short discovery beat where Blot states its read back ("first is a finished ad I'll run, second a product photo to build around, third a reference style") and the user nods/corrects — not silent inference. Bind loud: bind by `asset_id` → confirmed role, assign slots deterministically, and if a confirmed image can't be placed, SAY SO (kill the silent ad_index drop; extend `provided_creative_count` into a real reconciliation). Don't build a rigid per-image picker UI — capture intent in conversation with a vision prior.
- **Deps.** P6 (discovery/fact sheet) for the confirm beat + provenance. Engine done → contained ship-early.

### P6 — State-adaptive discovery + fact sheet + pre-launch creative critique
- **What.** Discovery perceives whatever the user has, records it (with provenance + Blot's assessment) in a fact sheet, and reasons down the ladder to form the thesis. Includes CRITIQUING shared creatives (craft-grounded, honest confidence, user owns the decision) — new behavior distinct from the analyzer's performance-based read.
- **Current state.** Perception plumbing exists (vision: landing-page audit, `resolveGatherImageVision`, inspect_landing_page; asset_mapping; `runInferredPlanGeneration` for imported campaigns). The fact sheet is partial (working_draft.user_inputs tracks assets + counts, not stated ideas/offer/goal or Blot's assessment). Pre-launch creative critique does NOT exist (analyzer critiques live creatives by performance; nothing critiques a shared creative by craft pre-launch).
- **Proper build.** Extend the fact sheet to capture goal/destination, offer, angles, and shared creatives — each tagged user's-vs-Blot's with Blot's assessment. Add pre-launch creative critique (vision → craft feedback, honest confidence, propose-don't-override). Discovery becomes state-adaptive (perceive/record/reason), not asset-collection-shaped. Video: images well-handled, video is thumbnail/frames only — be honest about the shallower read.
- **Deps.** Threads through P1/P2/P3/P5. Imported-campaign convergence: the inferred plan (`runInferredPlanGeneration`) becomes a living plan like built ones.

### P7 — Living plan (analyzer reads + writes back; decision policy replaces the calendar)
- **What.** The plan becomes the living strategy object; the analyzer reads it, judges actual-vs-plan, and writes back the updated state + revised decision policy. Checkpoints become state-triggered.
- **Current state (grounded).** The plan writes a full game_plan (`buildGamePlan.js` — checkpoints day 1/3/7/14, contingencies), scaling/pausing rules (`buildScalePauseRules.js`), learning_phase — but NOTHING fires them; schema flags `trigger_rule` "empty until Phase F evaluation." They're a user-facing contract, never re-read. The analyzer (`analyzeCampaign.js`) DOES read the plan summary (`planSummary.js`/`fmtPlanContext`) and judge actual-vs-plan objective-correctly, and there's a real recommend→approve→execute→learn loop (`registry.js`, `lifecycle-actions`) — but it re-derives from scratch and never updates the plan. Upper-funnel gets EMPTY scale/pause rules (`buildScalePauseRules.js:30`, reason "awareness_objective"). So: follow-through exists as a parallel re-analysis loop, not as execution of the plan's own strategy.
- **Proper build.** Make the decision policy the real thing the analyzer reads as its baseline (not decorative). After each analysis/action, write back the plan's state (phase, decisions, next watch-fors) and any revised policy. Replace the fixed checkpoint calendar with state-triggered decision points. Give upper-funnel real cost-per-result-based continuation rules. Built and imported plans share this shape.
- **Deps.** P8 (monitor reads the policy). The architectural heart — dedicated design + eng-review before code.

### P8 — Read-only monitor + notification (dead-man's-switch + failure taxonomy)
- **What.** A daily read-only sweep evaluates each living plan's decision policy against fresh metrics and notifies the user when a decision point is hit. Deterministic tripwire, never acts.
- **Current state.** No performance monitor fires the plan's rules (P7). Crons exist (`sync-metrics`, etc.) but none evaluates decision points. Autonomous monitoring deferred ([[project_learning_system]]).
- **Proper build.** Vercel Cron daily sweep (evolve toward Vercel Queues dynamic scheduling later). Per-campaign try/catch so one failure doesn't abort the sweep; transient → retry w/ backoff; persistent → classify + notify (auth-expired → "reconnect Meta" account-level; per-campaign → "open + hit Analyze"). **Dead-man's-switch**: an EXTERNAL heartbeat monitor alerts the TEAM if the sweep didn't run at all (self-reported failure can't cover total failure — if the cron never runs, nothing sends the user notification). Record each run for observability + idempotency (no double-notify). Notifications are pointers only (HITL).
- **Deps.** P7 (the decision policy it reads). Deferred for initial launch per founder, EXCEPT the notification-on-checkpoint UX; the monitor is what makes it real (without it, checkpoints can only be time-based and a day-3 event is unavoidably missed).

---

## Build sequence

Ship-early (contained, independently valuable, establish the careful rhythm):
1. **P4 — duration as a real decision.** Smallest, user-flagged first, self-contained.
2. **P5 — image-intent disambiguation.** Engine exists; add perceive→confirm→bind-loud. Kills the silent ad_index drop (trust bug).
3. **P1 + P2 — goal/destination context + objective-aware angles/creative.** Completes the all-objectives work.

Then the big capability:
4. **P3 — offer/GTM layer.** Own design pass; economics integration.

Then the loop (dedicated design + eng-review before code):
5. **P7 — living plan + decision policy.** The architectural heart.
6. **P8 — read-only monitor + notification + dead-man's-switch.**

Threading throughout:
7. **P6 — state-adaptive discovery + fact sheet + creative critique.** Grows with P1/P2/P3/P5; formalizes once the ladder is in.

Each slice: read the full path up and down BEFORE editing, wire properly (no injection/bandaid), test (unit + affected + full suite), verify, then dogfood. Update Status below per slice.

## Status
- Architecture LOCKED (this doc), 2026-07-08.
- P4 (duration): SHIPPED 2026-07-08. Diagnosis corrected on read: the schema (`campaignPlanInputSchema.duration_days`) is ALREADY required (`.int().min(1)`, no `.default()`) so Zod enforces presence; `args.duration_days` already flows into `budget_intent.duration_days` + `schedule_intent` and is honored by `buildAdaptiveStrategistInput` (the `|| 14` fallbacks are defensive, can't fire on the live path). The real gap was NO duration reasoning beat in the prompts (budget/geo/event all have beats; duration didn't) — so the LLM reflexively passed 14. Fix = a DURATION beat added to BOTH `buildSimplePrompt.js` and `planningLean.js`, grounded in the tools that already exist: total budget → `consult_budget_assessment.spend_allocation` (days_at_floor vs ~7-day learning window); daily budget → ~7 days learning + runtime to read the ad count cleanly (`recommend_test_size`, ~25 conv/ad); upper-funnel → size for a stable cost-per-result read. Prompt-only, no logic change (matches the LLM-decides-grounded-by-facts architecture). Full suite green.
- P5 (image-intent): SHIPPED 2026-07-08. Read the full path: perceive is already rich (`describeProvidedImages` → image_kind/ad_ready/leads_with, surfaced via `[SHARED IMAGES]`); two binding channels (`asset_mapping` flat+use+fragile-ad_index for build_campaign; `provided_image_asset_ids` per-angle+robust for confirm_creative_plan). Trust bug root cause: LLM guesses a GLOBAL ad_index it can't compute (depends on box expansion AFTER the call), a miss silently drops the image (applyAssetMapping returned boxes with the miss just console.logged), and `providedCreativeCount` floored boxes by distinct ad_index (collisions under-provisioned). Fix: (1) BIND-LOUD — `applyAssetMapping` rewritten to honor the ad_index hint when it lands on an empty box else RESCUE to the next open box preserving `use`; returns `{ boxes, placed, unplaceable }`; only genuinely-more-images-than-boxes is unplaceable, surfaced to the user via `asset_note` (never a silent console drop). `providedCreativeCount` now counts distinct ASSET_ID → a box per image guaranteed. (2) PERCEIVE — `[SHARED IMAGES]` now maps each image_kind→natural use (finished_ad→drop_in, product_photo→seed, lifestyle→like_this) and states drop_in is ONLY for ad-ready. (3) CONFIRM — read-back beat in both UNIFIED_BUILD blocks ("first runs as-is, second I build scenes around, third I recreate the style — right?") before building. Tests: applyAssetMapping rescue/collision/unplaceable/no-overwrite, buildSimplePrompt block. Full suite green. NOT dogfooded yet.
- P2 (objective-aware angles + creative): SHIPPED 2026-07-08 (commit d22d61fa). Read the full creative path and found the objective was never threaded into the copy/image prompts — `buildCreativePhaseContext` omitted it, so every objective got a purchase-funnel creative (sales angles, buy-now ASKs, SHOP_NOW CTAs). Fix = a deterministic objective→creative POSTURE (`creativeObjectivePosture.js`: objective → `{label, drives, cta_guidance, ask_framing, visual_emphasis}`, default SALES so the purchase funnel is byte-for-byte unchanged) threaded through: (1) `buildCreativePhaseContext.plan.objective` now exposed; (2) `buildAdPrompt` injects an Objective block ("what THIS ad must drive") + objective-scoped CTA line; (3) `buildVisualConceptPrompt` reframes the image goal per objective (traffic image earns the click, awareness earns the memory); (4) `singleAdSchema` CTA `.describe()` is objective-first ("never a buy CTA on a non-sales objective"); (5) `buildChoicePrompt` shapes the PROPOSED angles to the chosen objective (traffic→worth-the-click, awareness→stick-in-memory, not purchase-driving). Design decision: reframe the ASK/CTA/visual per objective, do NOT fork the HPPA copy frameworks (slots stay). Tests: creativeObjectivePosture.test.js (10) + objective assertions in buildAdPrompt.hook + buildVisualConceptPrompt. Full suite green (2496 passed). NOT dogfooded yet.
- P1 (goal/destination/desired-action discovery capture): NOT STARTED — deferred into P6 (state-adaptive discovery + fact sheet). The business-context awareness the user flagged (traffic-to-store vs traffic-to-website) lives here, not in the objective posture.
- P3 (offer/GTM layer): SHIPPED 2026-07-08 (commits 16329ad2 slice A, 09be144a slice B, da140cf6 slice C). Own design pass done via 3 parallel Explore agents (economics / plan-capture / prompt+brief). KEY FINDINGS: (1) economics is resolved in TWO independent places — computeBudgetRecommendation:544 (via effectiveAov/effectiveMargin, drives the budget card break-even/target) and composePrefilled:64 (via resolveRevenuePerOrder + inline margin cascade, drives the brief's hypothesis/profitability_verdict). An offer applied to only one splits the brain (same pattern as the objective split-brain). (2) `discovery_intent.offer` already exists in the loader contract but is never woven into the prompt (deferred — the beat handles a user-named offer conversationally). DESIGN: one pure `applyOfferToEconomics({aovCents,marginPct,offer})` helper called at BOTH seams reading the same `user_inputs.offer` → DRY, no split brain. The economics guardrail is FREE — feeding post-offer margin into the existing profitability_verdict flips it weak/tight with alternatives when a deal goes underwater; no new decision tree. Two guardrails only (economics recompute + claims: propose+confirm via the beat, renders on brief before push). SLICES: A = helper + `offer` on campaignPlanInputSchema (type/description/margin_impact_pct_points/aov_impact_pct/new_customer_only) + pack user_inputs.offer + both seams + persist plan_data.offer (product_focus/source_inputs_snapshot stay BASE, only hypothesis+break-even post-offer). B = OFFER beat in buildSimplePrompt + planningLean (propose-don't-impose, no house playbook, ground the economics, OPTIONAL, upper-funnel=messaging-only). C = read-only Offer row on PlanBlock brief + buildPlanSummary/fmtPlanContext analyzer read ("weigh whether the deal not the creative is the constraint"). Full suite green (2512). NOT dogfooded yet. GAP: consult_budget_assessment (chat advisory tool) doesn't auto-apply the offer — LLM passes post-offer margin there per the beat; the authoritative plan break-even IS offer-aware.
- P7 (living plan): design pending (eng-review before code).
- P8 (monitor): design pending; launch scope = notification UX, monitor makes it real.
- P6 (discovery/fact sheet): threads through P1/P2/P3/P5.
