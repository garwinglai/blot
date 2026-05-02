# Blot v5 Phase Prompts

**Purpose:** ready-to-paste prompts for handing off each phase to a fresh Claude Code session. Use these verbatim in a new session.

---

## How to use

For each phase, you'll run TWO sessions:

1. **Spec session** — produces a phase spec doc that derives from the master architecture doc
2. **Build session** — implements against the locked spec

After each phase build:
- Verify deliverables match the phase spec
- Diff the master doc against what was actually built
- If they disagree, append a Change Log entry to `BLOT-V5-ARCHITECTURE.md` and reconcile (either update doc OR revert code)
- Commit the doc update with the phase's code changes

---

## Spec session prompt template

Use this verbatim at the start of every phase. Replace `[PHASE LETTER]` and `[PHASE NAME]`.

```
Read BLOT-V5-ARCHITECTURE.md in full before doing anything else. This is the locked source of truth for v5.

Then read MEMORY.md in this project's memory folder to understand project context.

Then read recent git log (last 10 commits) to understand what's been built since the doc was written.

Once you have all that context, write a focused phase spec doc at BLOT-V5-PHASE-F-SPEC.md for [Analyzer + diagnostic tree + cluster findings (single phase)].

The spec must include:
1. Locked decisions from the master doc that affect this phase (verbatim references, not paraphrases)
2. Files to extend (with full paths)
3. Files to create (with full paths)
4. Files to deprecate (with full paths)
5. Schema migrations needed (with column names and types)
6. Test surface (what needs new tests)
7. Explicit non-goals (what is NOT in this phase)
8. Deliverable checklist for me to verify against
9. Risk callouts for this specific phase from section 24 of master doc

Do NOT start building. Just write the spec doc. After writing it, summarize for me in under 200 words what the phase will produce.

Wait for me to review and approve the spec before next session builds against it.
```

---

## Build session prompt template

Use this verbatim at the start of every phase build. Replace `[PHASE LETTER]`.

```
Read in this order before doing anything:
1. CLAUDE.md at repo root (project-wide rules — file size limits, component folder structure, design philosophy)
2. BLOT-V5-ARCHITECTURE.md in full (locked source of truth, especially Section 25 wire map and Section 26 anti-patterns)
3. BLOT-V5-PHASE-F-SPEC.md (locked spec for this phase)
4. MEMORY.md
5. Recent git log (last 10 commits)

PRE-FLIGHT VERIFICATION (mandatory — do this BEFORE writing any code):

After reading the above, produce a list and wait for my confirmation:
1. Files I will modify: paths + the existing function/pattern I will extend
2. Files I will create: paths + reason why creation is necessary (must not duplicate existing wire-map entries)
3. Schema changes: SQL summary
4. Anti-patterns from Section 26 that apply to this phase + how I'll avoid them
5. Risks from Section 24 of master doc that apply to this phase

Show me this list. WAIT for my confirmation before writing a single line of code. If my response is "go," proceed. If I push back, revise the list.

Build hygiene rules — non-negotiable:
- Make small commits (5-10 per phase, not one giant commit)
- Extend existing files per Section 25 wire map; never create parallel pipelines
- After completing each major file, run `git status` + `git diff` and summarize what changed in one sentence
- Every threshold value gets a source comment: `// Source: ... | confidence: HIGH/MEDIUM/LOW`
- No new libraries without my approval
- No autonomous Blot execution — every action surface is HITL
- Stop and ask if you hit something not covered by the spec
- Stop and ask if you would touch a file NOT in Section 25 wire map

STOP SIGNALS — halt and ask the user when:
- Spec contradicts wire map
- Spec gap discovered (something the spec doesn't cover but the work requires)
- Schema-break risk (existing data wouldn't survive the migration)
- Existing function signature would change in breaking way
- Need a new dependency or library
- Existing test would need to be deleted (vs updated)
- Discovered a pattern in the codebase the spec didn't mention

Once you've completed the phase per the spec deliverable checklist:
1. Run the tests (npm test)
2. Run the linter (npm run lint)
3. Verify the deliverable against the checklist
4. Update BLOT-V5-ARCHITECTURE.md Change Log if anything deviated from the spec
5. Tell me what's done, what was harder than expected, what to verify, and what's NOT done

Do not push to remote.

Begin Phase  with the pre-flight verification first.
```

---

## Per-phase context

### Phase A — Database substrate

**Goal:** all v5 schema migrations, no behavior change.

**Spec session prompt:** use the template above with:
- `[PHASE LETTER]` = A
- `[PHASE NAME]` = Database substrate (all v5 migrations)

**Specific reminders for spec session to include:**
- Section 19 of master doc lists all schema additions
- New tables: `pixel_health_snapshots`, `folklore_validation_log`
- Column additions to: `campaign_plans`, `lifecycle_actions`, `diagnosis_results`, `platform_benchmarks`, `campaign_health_scores` (drop UNIQUE, add date), `plan_checkpoints`, `campaign_metrics_daily`, `campaign_funnel_daily`
- `branding.learning_signals` deprecation strategy (keep column, plan to remove in v5.1)
- `branding.calibrated_metrics` L2 filter rule (enforce in code, not schema)
- All migrations must be idempotent (`IF NOT EXISTS` etc.)

**Verification after build:**
- All migrations run cleanly
- Existing reads still work (no schema-break)
- New columns are nullable or have safe defaults
- Indexes added where the doc specifies

---

### Phase B — Skeleton v5 plan generation

**Goal:** v5 plans can be generated end-to-end with placeholder bands. No analyzer yet.

**Spec session prompt:** use the template above with:
- `[PHASE LETTER]` = B
- `[PHASE NAME]` = Skeleton v5 plan generation (wireframe data, no real bands yet)

**Specific reminders for spec session to include:**
- Section 3 (plan schema) and Section 4 (source inputs snapshot) from master doc
- Extend `prefillPlanFields.js` (don't replace)
- Narrow `proposePlanDocument` LLM tool to 2-3 fields (per Section 16)
- Source inputs snapshot freezing
- Branch points template instantiation (per Section 10 — 11 branches as named refs)
- Restraint computation
- Playbook version pinning via registry pattern
- Update `planDataSchema` validation
- Mark v4 paths as deprecated (no removal yet — backward compat)
- Bands use placeholder values (real waterfall is Phase E)

**Verification after build:**
- Generating a new plan via chat produces v5 plan_data with all contract fields populated (with placeholder bands marked clearly)
- Source inputs snapshot exists and is frozen
- Playbook versions are pinned
- LLM tool only generates `hypothesis.bet` and `restraint[].reason`
- v4 plans still render correctly (backward compat)

---

### Phase C — UI scaffolding rendering skeleton plan

**Goal:** demoable end-to-end UI showing skeleton v5 plan structure.

**Spec session prompt:** use the template above with:
- `[PHASE LETTER]` = C
- `[PHASE NAME]` = UI scaffolding rendering skeleton v5 plan

**Specific reminders for spec session to include:**
- Section 20 (UI surfaces) from master doc
- Honor Blot CLAUDE.md design philosophy (Jobs/Rams principles, no AI slop, plain language)
- FunnelChart redesign with placeholder actuals
- Findings + recommendations queue inside PlanTab (placeholder cards)
- Cluster card pattern (per Section 12 holistic recommendations)
- Conflict cards stack-vertical layout
- PlanInputDriftBanner
- PlanRegenerationReview
- MonitoringSection unified Timeline
- Confidence labels visible inline (plain text, no badges with icons)
- Empty states with honest copy
- Per-ad-set view toggle when ad_set_count > 1 (placeholder until Phase E provides real per-ad-set bands)

**Verification after build:**
- All three primary surfaces render correctly with skeleton data
- Static creative ads hide hook row
- Mobile and desktop both clean
- Demo can walk a stakeholder through plan generation → review → "what would happen post-launch" without showing real data

---

### Phase D — Meta API + sync extensions

**Goal:** new fields populated in `campaign_metrics_daily` and `campaign_funnel_daily`. Pixel health weekly sync running.

**Spec session prompt:** use the template above with:
- `[PHASE LETTER]` = D
- `[PHASE NAME]` = Meta API and sync extensions

**Specific reminders for spec session to include:**
- Section 18 (Meta API integration) from master doc
- Extend Meta sync code (in `src/services/meta/`) to request video metrics + outbound clicks
- New weekly pixel-health sync writing to `pixel_health_snapshots`
- EMQ + CAPI coverage tracking
- Backfill last 30 days for testing
- Defensive handling for Meta API field-shape variance (per Section 24 risk #8)

**Verification after build:**
- Running campaigns have new column data flowing
- Pixel health table populates weekly
- Existing sync still works (no regression)
- Sample query: SELECT video_3_sec_watched, outbound_clicks FROM campaign_metrics_daily WHERE date = today returns real values

---

### Phase E — 7-layer waterfall + bands computation

**Goal:** real bands computed for plans (replaces Phase B placeholders).

**Spec session prompt:** use the template above with:
- `[PHASE LETTER]` = E
- `[PHASE NAME]` = 7-layer waterfall and per-stage bands computation

**Specific reminders for spec session to include:**
- Section 6 (waterfall) and Section 7 (per-stage bands) from master doc
- L1/L2 layer logic in `resolveBenchmarks.js` extension (per-product, per-brand calibrated_metrics)
- Generalize `pastCampaignBlending.js` from CPA-only to multi-metric (CTR/CPM/CVR with directional dampening per metric — per Section 24 risk #3)
- Per-stage funnel-band computation with structured source attribution
- Per-ad-set bands (audience_role dimension)
- L2 filter rule: brand-driven metrics only (CTR/CPM), skip for product-driven (CVR/ATC/Purchase)
- Deprecate `branding.learning_signals` reads (compute from product_learnings)
- Aggregator changes to roll up per-stage rates from `campaign_funnel_daily` (now populated post-Phase D)

**Verification after build:**
- Generating a new plan now uses real bands from waterfall (no placeholders)
- Source attribution fields populated correctly per layer
- Confidence labels match data sufficiency
- Bands differ correctly between prospecting and retention ad sets when ad_set_count = 2

---

### Phase F — Analyzer + diagnostic tree + cluster findings

**Goal:** the brain. Cron tick produces full AnalyzerResult; findings written to diagnosis_results; cluster recommendations rendered.

**Spec session prompt:** use the template above with:
- `[PHASE LETTER]` = F
- `[PHASE NAME]` = Analyzer + diagnostic tree + cluster findings (single phase)

**Specific reminders for spec session to include:**
- Sections 10, 11, 12, 13, 14, 15, 16, 17, 21 from master doc
- Extend `evaluateCheckpoints.js` (don't create parallel service)
- Funnel state computation at 3 granularities (campaign, ad_set, ad)
- 11 diagnostic tree branches per Section 10
- Cluster finding detection
- Suppression schedule reading from lifecycle_actions
- Decision_log funnel-stage outcome computation
- Dynamic plan_checkpoints recompute on user action (per Section 14)
- LLM call sites with full guardrails (per Section 16)
- Diagnostic services (per Section 17, with derived heuristic for D1)
- Validation log + LLM telemetry (per Section 21)
- Per Section 24 risk #2: branches interact heavily, plan test surface accordingly

**TRACER BULLET RECOMMENDATION:** before building all 11 branches, build hook_failure end-to-end first as a tracer bullet. Validate the architecture on one slice. Then add other branches as breadth.

**Verification after build:**
- Cron tick on test campaign produces full AnalyzerResult written to right tables
- Funnel_states populated at all 3 granularities
- At least hook_failure branch works end-to-end (tracer bullet)
- Cluster findings render in UI from real analyzer output
- Conflict findings detected and rendered when both scale_signal + funnel-failure trigger
- Decision_log re-evaluation cadence honored per action-type table
- Plan checkpoints recompute when user actions a change

---

## Post-build cycle

After each phase build session completes:

1. **Verify the deliverable checklist.** Walk through every item in the phase spec.
2. **Diff the master doc.** If the build deviated, the doc must update OR the code must reconcile.
3. **Append Change Log entry.** Date, what changed, why, section affected.
4. **Commit doc + code together.** The architecture and the implementation move as one.
5. **Decide whether next phase starts now or after dogfooding.** No users yet, but you (founder) should dogfood each phase before stacking the next.

---

## When to skip the build session

If a phase spec exposes a major architectural gap:
- STOP. Don't build.
- Revisit the master doc with me.
- Update the master doc + Change Log.
- Re-derive the phase spec.
- Then build.

The cost of pausing is low. The cost of building on bad architecture is high.
