# Blot v5 — Phase C Spec: UI Scaffolding Rendering Skeleton Plan

**Phase:** C — UI scaffolding rendering skeleton plan
**Estimated days:** 5-7 (per master doc Section 22)
**Status:** spec drafted, awaiting founder approval before build session
**Derived from:** `BLOT-V5-ARCHITECTURE.md` (locked source of truth)
**Precedence:** if this spec contradicts the master doc, the master wins. Stop and reconcile.
**Depends on:** Phase A complete (schema substrate). Phase B complete (v5 plan_data persistence). Both verified per Change Log entries 2026-04-29 and 2026-04-30.

---

## 0. Phase intent

Phase C teaches the **plan view UI** to render v5-shaped plans natively. After Phase C, opening a SALES + ecom_dtc v5 plan in the campaign detail page surfaces every locked v5 contract field (hypothesis, expected_funnel_bands, test_structure, audience.ad_sets, branch_points, ownership, restraint, source_inputs_snapshot, playbook_versions) with confidence labels inline.

**"Skeleton plan" = static projected view, no live data and no analyzer findings.** Phase C wires the *shape*. Observed metrics, severity firing, real findings, drill-ins for cluster narratives, drift banners, and regeneration review all land in Phases D-F. Phase C ships the placeholder columns ("Actuals fill in after launch"), the severity utility (pure function, unit-tested, not yet wired to live data), and the empty states.

The build session for Phase C writes JSX/JS only. It does **not** touch SQL migrations, the analyzer, plan generation, or Meta API integration. Those are Phases A (done), B (done), D, E, F.

**Today's regression baseline:** the most recent commit (e4e20a9) makes v5 plans render via the v4 view-model fragment. That's the current fallback. Phase C replaces it with a native v5 path while keeping v4 unchanged.

**The deliverable is a UI change visible when opening a v5 plan, not a data shape change.** Phase B already produces the data.

---

## 1. Locked decisions from the master doc that affect this phase

These are verbatim references. Build session must read each in the master doc before writing code.

### From Section 1 — v1 scope (verbatim)

> **v1 scope:**
> - Objective: SALES (only)
> - Business model: ecom_dtc (only)
> - Funnel taxonomy: ecom_dtc_v1 (impression → hook → click → LPV → ATC → purchase for video; impression → click → LPV → ATC → purchase for static)

Phase C renders v5 surfaces only when `plan_data.plan_version === "5.0"`. v4 SALES plans, v4 LEADS/APP plans, and `meta_inferred` plans (`InferredPlanView`) all render unchanged.

### From Section 5 — funnel taxonomy (verbatim)

> **Video creatives — 6 stages:**
> Impression → Hook (3-sec view) → Click (outbound) → LPV → ATC → Purchase
>
> **Static creatives — 5 stages:**
> Impression → Click (outbound) → LPV → ATC → Purchase

> **Three states per stage:** `pass` / `fail` / `insufficient_signal` (when prereqs fail).

The FunnelChart redesign reads stage count from `plan_data.hypothesis.expected_funnel_bands.length`. Render is dynamic-length (5 or 6 rows). Per master Risk #6 (Section 24), the UI must handle both shapes from day one. No static-vs-video assumption baked into the renderer.

### From Section 6 — confidence labels (verbatim)

> **Confidence labels propagated to plan:**
> - L1/L2 → "Based on your 3 past campaigns for this product" (HIGH)
> - L3 → "Based on 47 similar Blot campaigns" (HIGH)
> - L4 → "Based on 12 similar Blot campaigns (relaxed match)" (MODERATE)
> - L5 → "Based on industry-objective data (Triple Whale 2025)" (MODERATE)
> - L7 → "Cross-industry baseline — limited confidence" (LOW)

Phase C renders the `attribution_text` from each band's `source` object verbatim. Confidence label is **plain inline text** (HIGH/MODERATE/LOW), not a badge with an icon (per Section 20 + Section 26 anti-patterns).

### From Section 12 — wired tables (verbatim, binding)

> **Wired to existing tables (no parallel architecture):**
> - `diagnosis_results` table = findings surface
> - `lifecycle_actions` table = recommendation queue + user action audit

Phase C **does not read** from `diagnosis_results` or `lifecycle_actions` for findings rendering. The findings queue gets a placeholder empty state ("No findings yet. Blot will surface them once the campaign runs.") because the analyzer hasn't fired anything in Phase B/C. Real reads land in Phase F.

### From Section 14 — plan checkpoints (verbatim)

> **Past checkpoints (date ≤ today) never rewritten.** Captured actual state at that moment.

> **MonitoringSection Timeline UI:**
> - Past checkpoints: filled circles with status colors (green/amber/red based on outcome)
> - User_action events: distinct icon with action_type label
> - Future checkpoints: hollow circles with projected dates and what will be evaluated

The dynamic timeline (past + user_action + future scheduled) requires `plan_checkpoints` rows the analyzer hasn't written yet, plus dynamic recompute logic that Phase F owns. **Phase C keeps the existing static `Timeline.jsx`** with a `@deprecated` JSDoc note referencing Phase F. No timeline rewire in Phase C.

### From Section 16 — LLM judgment surface (verbatim, binding)

> **8 LLM call sites in v1:**
> | 1 | `hypothesis.bet` | Cosmetic | One-line plan summary |
> | 2 | `restraint[].reason` | Cosmetic | Plain-language not-doing explanation |

Phase B already produces these strings. Phase C renders them as-is. **No new LLM calls in Phase C.** Cluster finding narratives (call site #8) are Phase F.

### From Section 20 — UI surfaces (verbatim, binding)

> **Three primary surfaces inside CampaignDetailPage:**
>
> **FunnelChart (redesign):**
> - Live primary monitoring surface
> - Per-stage row with projected band + observed + severity indicator + drill-in
> - Severity coloring (locked from threshold work):
>   - ok: neutral
>   - watch: amber (0.9-1.0× band low)
>   - warn: orange (0.7-0.9× band low)
>   - critical: red (<0.7× band low)
>   - info above-band: green (1.0-1.3× band high)
>   - unmeasured: grey with prereq disclosure
> - Drill-in opens panel with band source attribution, likely_consequence_of indicator, per-ad-set breakdown, per-ad breakdown, cluster finding for stage
> - Static creatives: hook row hidden
> - Mixed creatives: row shows "video subset only"
> - Per-ad-set view toggle when ad_set_count > 1

Phase C scope inside that block:
- Per-stage row with projected band ✓ (Phase C)
- Observed column placeholder ("Actuals fill in after launch") ✓ (Phase C)
- Severity indicator pure function written and unit-tested, **not yet wired** (no observed data fires it) ✓ (Phase C)
- Drill-in panel: band source attribution + per-ad-set breakdown ✓ (Phase C — data exists from Phase B)
- Drill-in panel: likely_consequence_of, per-ad breakdown, cluster finding ✗ (Phase F)
- Static vs video stage rendering ✓ (Phase C — renders dynamic-length)
- Per-ad-set view toggle when `ad_set_count > 1` ✓ (Phase C — data exists from Phase B)

> **Findings + recommendations queue:**
> - Lives inside PlanTab as section above FunnelChart
> - Cluster finding cards: severity icon + stage + confidence label + narrative + per-step approve/skip action sequence
> - Conflict cards: stack-vertical layout, both options visible, no Blot recommendation between them
> - Suppression-aware rendering: "Watching — not enough time has passed. Re-checking Day X."
> - Lifecycle states surfaced (open / user_actioned / auto_resolved / regressed / user_dismissed)
> - Customize flow: checkbox-style step picker (approve some skip some)

Phase C scope inside that block:
- Section structurally exists above FunnelChart in v5 plan brief ✓ (Phase C)
- Empty state placeholder copy ✓ (Phase C)
- Real cluster cards / conflict cards / suppression UI / lifecycle states / customize flow ✗ (Phase F)

> **PlanTab structural additions:**
> - PlanInputDriftBanner — yellow banner at top when source_inputs_snapshot diverges
> - PlanRegenerationReview — replaces FunnelChart during pending-confirmation, shows structural diff with confirm/revert
> - MonitoringSection unified Timeline — past immutable + user_action events + future scheduled checkpoints

All three are Phase F (analyzer fires `input_drift` finding; regen review reads pending state; unified timeline reads `plan_checkpoints` after analyzer writes them). **Phase C does not scaffold these.** Empty containers are not better than no containers.

> **Cross-cutting:**
> - Confidence labels visible inline (not in tooltip), plain text per Blot design philosophy
> - "Unseen" indicators ("new" badge for findings since last visit, tracked per-user `viewed_at` timestamp)
> - Empty states with honest copy ("Data populates after 24h" / "Connect Shopify to track add-to-cart")

Phase C honors all three: inline confidence labels, honest empty-state copy throughout, "unseen" indicator stays as today (`useMarkViewed` is per master Section 25 a KEEP — Phase C doesn't extend it).

> **Design philosophy (per Blot CLAUDE.md):**
> - No purposeless gradients, no decorative icons, no AI shimmer
> - Severity uses semantic color, not visual flair
> - Confidence labels plain text, not badges with icons
> - Drill-in panels prefer dense intentional layout
> - Cosmetic text one short line, never multi-paragraph
> - Default to removing rather than adding

Build session must read this list before writing any new component.

### From Section 23 — locked vs deferred scope (verbatim)

> **Out of scope entirely:**
> - Multi-campaign Option C (never)

> **Deferred to v1.1+:**
> - v4 plan migration (v4 plans become read-only legacy; user must regenerate to opt into v5)

v4 plans render unchanged. The Phase B fallback (v5 plans rendering via v4 view-model fragment, commit e4e20a9) gets superseded by the native v5 path Phase C builds. The fallback path stays in code as a final guard but is no longer the primary read.

### From Section 24 — open architectural risks (verbatim, binding to Phase C)

> 6. **Static creative funnel handling** — taxonomy is dynamic-length (5 vs 6 stages). UI rendering, analyzer aggregation, plan storage all need to handle the variable shape.

> 7. **Folklore-grade thresholds in v1** — ~30% of v1 thresholds are LOW confidence. UI must surface this honestly without making the product feel uncertain.

Both are central Phase C concerns. See Section 9 below.

### From Section 25 — wire map (verbatim, binding)

> **Critical rule: extend these files, do not create parallel ones.**

The exhaustive UI file list lives in master Section 25 under "UI components" and "Hooks (data fetching)." Phase C touches the rows tagged EXTEND there, only.

### From Section 26 — anti-patterns (verbatim, binding)

> - **Don't create new SWR hooks for plan data. Extend `usePlanDashboardData.js`. New hooks fragment the read pattern.**
> - **Don't create new context providers. v5 reads from existing `WorkspaceContext`. New panel-level state is a v1.1 concern at most.**
> - **Don't bury confidence labels in tooltips. Inline plain text only.**
> - **Don't write multi-paragraph empty states. One short line.**
> - **Don't side-by-side conflict cards. Stack-vertical for consistency.**
> - **Don't use gradients, AI shimmer, decorative icons.** Per Blot CLAUDE.md design philosophy.

The "extend `usePlanDashboardData.js`" rule is the most important here. Build session must add v5 view-model fields **inside** the existing hook, returned alongside `dashboard.v4` as `dashboard.v5`. New hook files are a flag — pause and confirm.

---

## 2. Files to extend

All paths absolute from repo root. Each row lists the extension purpose. No file outside this list is modified by Phase C without confirmation.

### View-model layer (master Section 25 — Hooks)

| Path | Extension purpose |
|---|---|
| `src/hooks/plan/planViewModel.js` | Add `buildV5ViewModel(pd)` pure function returning camelCased v5 shape (`hypothesis`, `testStructure`, `audienceAdSets`, `branchPoints`, `ownership`, `restraint`, `sourceInputsSnapshot`, `playbookVersions`, `funnelTaxonomyId`, `constraintRegime`). Mirror the `buildV4ViewModel` structure: pure function, returns `null` when not v5, no DB calls. Add `isV5Plan(pd)`. Keep `isV4Plan` accepting v5 (per current line 14-17 — needed for v4 fragment fallback during transition). |
| `src/hooks/plan/usePlanDashboardData.js` | When `pd.plan_version === "5.0"`, also expose `dashboard.v5` alongside `dashboard.v4` (v5 plans carry both per Section 3 of master). Add `isV5` boolean. Existing v4 path untouched. v5 plan brief reads `dashboard.v5` first, falls back to `dashboard.v4` for fields not yet wired (no fields should remain unwired by end of Phase C). |
| `src/hooks/plan/planViewModel.test.js` | Add `buildV5ViewModel` shape contract tests (every v5 top-level key surfaces correctly, missing fields produce `null` not `undefined`, taxonomy id round-trips). |
| `src/hooks/plan/usePlanDashboardData.test.js` | Add v5 fixture cases: `dashboard.v5` populated, `dashboard.v4` still populated (backward-compat fragment), `isV5 === true`. v4 fixture cases unchanged. |

### Plan brief view (master Section 25 — UI components)

| Path | Extension purpose |
|---|---|
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/PlanBrief.jsx` | Branch on `dashboard.isV5`. v5 path renders the new section composition (Hero → Strategy → Hypothesis → Projections (FunnelChart redesigned) → Test structure → Audience → Findings queue empty → Monitoring (existing) → Advanced details (extended)). v4 path unchanged. Build session must keep this file ≤ 80 LOC by extracting any v5-specific composition into a small `PlanBriefV5.jsx` sibling if needed. |
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/FunnelChart.jsx` | Redesign for v5: when caller passes a v5 vm, render per-stage rows from `expected_funnel_bands[]` with stage label, projected band (low_pct - high_pct), `attribution_text`, inline confidence label, and an "Actuals" placeholder column ("—" with "Fills in after launch" footer). Static taxonomy = 5 rows; video = 6 rows; mixed = 6 rows with hook row noted as "video subset only" (per master Section 5 + 20). When caller passes a v4 vm, existing projection table renders unchanged. |
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/StrategyParagraph.jsx` | When v5 vm: render `hypothesis.bet` as a single-line strategy summary above (or in place of) the current narrative paragraph. Per master Section 16 the `bet` is one short LLM-generated line. v4 unchanged. |
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/VerdictCard.jsx` | When v5 vm: read from `hypothesis.profitability_verdict` (state, expected_roas, break_even_roas, gap_pct, reasoning, alternatives[]). Render state badge as plain text inline. v4 unchanged. |
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/StatsPanels.jsx` | When v5 vm: read from `hypothesis.expected_unit_economics` (aov_cents, margin_percent, gross_per_sale_cents, target_cpa_cents, expected_profit_per_sale_cents). LTV fields render only when non-null. v4 unchanged. |
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/AudienceGroups.jsx` | When v5 vm: render `audience.ad_sets[]` (length 1 or 2). Each ad set shows role, budget_split_pct, targeting summary, optimization_event. When length === 2, surface per-ad-set `expected_funnel_bands` differences (1-line note). v4 unchanged. |
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/AdvancedDetails.jsx` | When v5 vm: append read-only sections for branch_points (declared 11), ownership (proactive vs user-only lists), restraint, playbook_versions, source_inputs_snapshot. The existing audit_log SAMPLE_HISTORY stub (line 253+) stays as-is — Phase F rewires it. Existing v4 sections unchanged. **This file is currently 546 LOC. Build session must extract v5 sections into separate sub-components in `PlanBriefView/v5/` (Section 3 below) so AdvancedDetails.jsx stays inside the 80-LOC component-folder budget per CLAUDE.md (the "50-80 lines max" rule applies to new files — existing oversize files are not Phase C's cleanup target, but new v5 surfaces must not bloat them further).** |
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/MonitoringSection.jsx` | Add JSDoc `@deprecated since 5.0 — Phase F rewires Timeline to dynamic plan_checkpoints with anchored_to_action_id. Static CHECKPOINTS retained for v5 plans until Phase F lands.` No behavior change. |
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/Timeline.jsx` | Same JSDoc deprecation marker. No behavior change. Master Section 14 mandates dynamic recompute, but that requires analyzer-fired `plan_checkpoints` rows that don't exist until Phase F. |
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/AudienceGroups.jsx` (note) | If the file currently reads only `vm.prospecting` / `vm.retention` (v4 shape), the v5 branch reads the v5 array. Build session checks the file before editing and reports the actual read pattern to founder. |

### Plan tab wrapper (master Section 25)

| Path | Extension purpose |
|---|---|
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanTab/PlanTab.jsx` | Unchanged. Existing routing (empty / loading / failed / inferred / blot_authored) handles v5 plans correctly via `PlanBrief` (v5 plans have `source === "blot_authored"`). v5 work happens inside `PlanBrief.jsx`, not here. |
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanTab/InferredPlanView.jsx` | Unchanged. Inferred plans are a separate read path. |

### Editorial / recommendations table (master Section 25)

| Path | Extension purpose |
|---|---|
| `src/components/features/ads/AdCampaign/CampaignDetailPage/CampaignTab/Editorial/RecommendationsTable.jsx` | Master Section 25: "EVALUATE: extend for cluster cards or replace with new component." Phase C does **not** extend or replace it. Phase F owns the cluster-card decision. The findings queue placeholder lives inside `PlanBrief.jsx`'s v5 path, not here. |

---

## 3. Files to create

All under `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/`. New subdirectory keeps the v5 presentational sub-components co-located but every file is **rendered from** the existing `PlanBrief.jsx` / `AdvancedDetails.jsx` / `FunnelChart.jsx` — they are not a parallel render tree. v5 sub-components are presentational only (no SWR, no context). Each ≤ 80 LOC per CLAUDE.md.

| Path | Purpose | Approx LOC budget |
|---|---|---|
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/FunnelBandRow.jsx` | Single per-stage row: stage label, projected band (low–high), attribution_text, inline confidence label, "Actuals" placeholder column. Optional `onDrillIn` prop opens drill-in panel. Receives one band object from `expected_funnel_bands[]`. | ~60 |
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/BandSourceDrillIn.jsx` | Drill-in panel content (rendered inline or in a Modal — build session picks the existing pattern in PlanBriefView/, defaulting to inline expand-row). Shows: band source object verbatim (`layer`, `layer_name`, `attribution_text`, `evidence_link`), `data_volume`, `requires`, per-ad-set band rows when `audience.ad_sets.length > 1`. **No** likely_consequence_of, per-ad breakdown, or cluster finding (Phase F). | ~80 |
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/ConfidenceLabel.jsx` | Plain-text inline label for HIGH / MODERATE / LOW. No badge, no icon, no tint. Just text. Reusable across band rows, profitability verdict, target CPA, hypothesis bet. Color treatment is semantic only (e.g., LOW could be slate/muted; never red/yellow flair). | ~30 |
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/BetLine.jsx` | Renders `hypothesis.bet` as one short line. If empty, renders nothing (no fallback prose). Per master Section 16 + 26 anti-patterns: cosmetic single line, never multi-paragraph. | ~20 |
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/TestStructureSummary.jsx` | Reads `test_structure`. Renders Option label ("Multi-ad single ad set"), `ad_count`, `angles_planned`, and (when populated post-pre-push-backfill) `angles_under_test[]` + `hooks_under_test[]` summaries. | ~70 |
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/AudienceAdSetCard.jsx` | One-ad-set rendering helper used by `AudienceGroups.jsx` v5 path. Role + budget_split_pct + targeting summary + optimization_event. When ad_set_count > 1, the parent renders 2 of these. | ~70 |
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/BranchPointsList.jsx` | Read-only declared 11 branches. Each row: branch_id, trigger_rule (text reference), playbook_ref. Section header copy: "Blot watches for these signals once your campaign runs." Used inside AdvancedDetails. | ~50 |
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/OwnershipCard.jsx` | Two columns (or stacked on narrow): "Blot will recommend" list (proactive) and "You'll start these" list (user-initiates-only). Pulled verbatim from `ownership` object. Used inside AdvancedDetails. | ~50 |
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/RestraintList.jsx` | Restraint items with `not_doing` + `reason` + optional `revisit_at` summary. Used inside AdvancedDetails. Displayed near OwnershipCard. | ~50 |
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/PlaybookVersionsList.jsx` | Read-only key-value list of pinned versions (funnelTaxonomy, diagnosticTree, killScale, fatigue, profitability, benchmarks_data). Plain table inside AdvancedDetails. | ~30 |
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/SourceInputsSnapshotCard.jsx` | Read-only key-value of snapshot fields (industry, sub_niche, business_model, aov, margin, pixel_id, geo, snapshot_at). No drift comparison (Phase F). Inside AdvancedDetails. | ~50 |
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/FindingsQueueEmpty.jsx` | Empty-state card placeholder for the findings queue above FunnelChart. One-line copy: "No findings yet. Blot will surface them once your campaign runs." Used by `PlanBrief.jsx` v5 path. | ~25 |
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/severity.js` | Pure function `computeStageSeverity({ observed_pct, low_pct, high_pct, requires_met })` returning one of `"ok" | "watch" | "warn" | "critical" | "info_above" | "unmeasured"`. Thresholds verbatim from master Section 20 with `// Source: master Section 20 | confidence: HIGH` comment. **Not yet wired** — `FunnelBandRow.jsx` always passes `observed_pct: null`, returning `"unmeasured"` or rendering as projected-only. The util exists so Phase D-F can wire it without revisiting the threshold definitions. | ~50 |
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/severity.test.js` | Unit tests at each tier boundary. | — |
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/__tests__/FunnelBandRow.test.js` | If a render-test pattern exists in the repo, smoke test for static (5-stage) and video (6-stage) rendering. If no React-testing pattern exists in the codebase (vitest-only logic tests), skip and note in Section 6. | — |
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/index.js` | Barrel export per CLAUDE.md component-folder convention. | ~20 |

**No new SWR hooks. No new context providers. No new playbook files.** (Master Section 26 anti-patterns.)

---

## 4. Files to deprecate

**No file deletions in Phase C.** Per master Section 23, v4 plans become read-only legacy and the v4 read path stays for those rows. The v4 fragment fallback inside v5 (commit e4e20a9) also stays as a final guard.

Soft-deprecation markers (commented `@deprecated` JSDoc, no behavior change):

| Path | Marker |
|---|---|
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/MonitoringSection.jsx` | `@deprecated since 5.0 — Phase F unifies Timeline with past + user_action + future scheduled checkpoints sourced from plan_checkpoints. Current static rendering retained for v5 plans until Phase F lands.` |
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/Timeline.jsx` | `@deprecated since 5.0 — Phase F replaces hardcoded CHECKPOINTS array with reads from plan_checkpoints (master Section 14). Retained for now so v5 plans render without a regression.` |
| `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/AdvancedDetails.jsx` (line 253+ SAMPLE_HISTORY stub) | `@deprecated since 5.0 — Phase F rewires this to read from campaign_plans.audit_log per master Section 25 wire map.` No behavior change in Phase C. |
| `src/components/features/ads/AdCampaign/CampaignDetailPage/CampaignTab/Editorial/RecommendationsTable.jsx` | No marker. Master Section 25 says "EVALUATE: extend for cluster cards or replace with new component." Phase F owns the decision. |

The `Timeline.jsx` static CHECKPOINTS array, `MonitoringSection.jsx`, and the `SAMPLE_HISTORY` stub all stay readable. Phase F is the right phase to retire them because that's when the data they need (plan_checkpoints rows, audit_log entries) actually exists.

---

## 5. Schema migrations needed

**None.** Phase A landed every column and table the v5 read path needs. Phase C is read-only UI; no DB writes.

If during build the session feels a new column or table is needed, **stop and confirm**. Same anti-pattern rule as Phase B (master Section 26).

---

## 6. Test surface

### New unit tests

- `src/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/severity.test.js` — pure-function tier boundaries:
  - `requires_met: false` → `"unmeasured"` regardless of observed value
  - `observed_pct === null` → `"unmeasured"` (Phase C default)
  - observed at 0.95× low_pct → `"watch"` (master Section 20)
  - observed at 0.80× low_pct → `"warn"`
  - observed at 0.50× low_pct → `"critical"`
  - observed at high_pct × 1.15 → `"info_above"`
  - observed within band → `"ok"`
  - boundary tests at exact 0.9, 0.7, 1.0, 1.3 multipliers (no off-by-one ambiguity)
- `src/hooks/plan/planViewModel.test.js` — extend with v5 cases:
  - `isV5Plan` matches `plan_version === "5.0"`
  - `buildV5ViewModel` returns null for non-v5 plans
  - returned object has `hypothesis`, `testStructure`, `audienceAdSets`, `branchPoints`, `ownership`, `restraint`, `sourceInputsSnapshot`, `playbookVersions`, `funnelTaxonomyId`, `constraintRegime`
  - `branchPoints` always length 11 with branch_ids matching master Section 10
  - missing nested fields produce `null` (preserving JSON shape) not `undefined`
- `src/hooks/plan/usePlanDashboardData.test.js` — extend with v5 fixture cases:
  - v5 plan → `dashboard.isV5 === true`, `dashboard.v5` populated, `dashboard.v4` also populated (backward-compat fragment)
  - v4 plan → `dashboard.isV5 === false`, `dashboard.v5 === null`, `dashboard.v4` populated
  - existing v4 cases regress green

### Render smoke tests (conditional)

The codebase uses vitest, no React Testing Library imports detected during Phase B. Build session checks for any `@testing-library/react` import or `render` import in `src/**/__tests__/`:
- **If present:** add smoke tests for `FunnelBandRow`, `BetLine`, `ConfidenceLabel`, `BranchPointsList` (each renders without throwing for the canonical Phase B fixture).
- **If absent:** skip render tests, note in the deliverable summary, rely on view-model tests + manual QA.

### Manual QA checklist (per master Section 22 build hygiene)

Build session runs the dev server, opens a v5 plan, and verifies:
1. v5 plan brief renders without console errors.
2. Hypothesis bet line renders as one line (no multi-paragraph).
3. FunnelChart shows 6 rows for video taxonomy (or 5 for static), each with band, attribution_text, confidence label inline.
4. Profitability verdict renders state, expected_roas, break_even_roas, gap_pct.
5. StatsPanels shows aov, margin, gross/sale, target CPA, profit/sale.
6. Audience renders 1 or 2 ad sets with role, budget split, targeting summary.
7. Test structure summary visible (Option A, ad_count, angles_planned).
8. AdvancedDetails surfaces branch_points (length 11), ownership, restraint, playbook_versions, source_inputs_snapshot.
9. Findings queue empty state visible above FunnelChart.
10. Severity util passes unit tests (no observed data fires color in Phase C).
11. v4 plan still renders unchanged (regression guard — open one in dev).
12. Inferred plan still renders unchanged.
13. No gradients, no decorative icons, no AI shimmer per master Section 20.
14. Confidence labels are plain text inline, not badges with icons.
15. No multi-paragraph empty states.

### Pre-existing failing tests (DO NOT touch)

Per Phase A + Phase B Change Log: `resolveBenchmarks.test.js` has 3 pre-existing failures (`industry_external` vs `industry_objective` source label) that are **not** Phase C regressions. Build session must verify these remain at the same count and not introduce new failures elsewhere — but must not "fix" them in Phase C (Phase E owns that file's behavior).

### Run discipline

`npm test` after every commit. Single-file run with `npx vitest run <path>` while iterating. `npm run lint` clean (warnings allowed at Phase A baseline; no new errors).

---

## 7. Explicit non-goals

The following are **out of scope for Phase C**. Build session must not do these even if tempting.

1. **Live observed metrics in FunnelChart.** Phase D-F. The "Actuals" column is a placeholder ("—" / "Fills in after launch").
2. **Severity coloring firing on band rows.** Phase D-F. The severity util is written and tested but `observed_pct` is always `null` in Phase C, so rows render projected-only.
3. **Findings queue with real findings.** Phase F. Empty state placeholder only.
4. **Cluster finding cards.** Phase F.
5. **Conflict cards.** Phase F.
6. **PlanInputDriftBanner.** Phase F (analyzer fires `input_drift` finding).
7. **PlanRegenerationReview.** Phase F.
8. **Drill-in: likely_consequence_of, per-ad breakdown, cluster finding for stage.** Phase F. Phase C drill-in covers band source attribution + per-ad-set breakdown only.
9. **Dynamic plan_checkpoints rendering in MonitoringSection / Timeline.** Phase F. Static `Timeline.jsx` stays for v5 plans with a deprecation note.
10. **AdvancedDetails audit_log rewire from SAMPLE_HISTORY stub.** Phase F.
11. **Notification settings changes.** Existing modal stays as-is.
12. **"Unseen" indicator extension to finding-level viewed_at.** Master Section 25 says "KEEP, possibly extend for finding-level viewed_at" — possibility deferred to Phase F when findings actually exist.
13. **Inferred plan view changes.** `InferredPlanView.jsx` unchanged.
14. **v4 plan visual changes.** Regression guard — v4 must render identically to today.
15. **LEADS / APP plan rendering changes.** v4 shape, unchanged.
16. **Backfilling existing v4 plans into v5 view-model.** Per master Section 23: read-only legacy.
17. **New SWR hooks for plan data.** Master Section 26 anti-pattern. Extend `usePlanDashboardData.js`.
18. **New context providers.** Master Section 26 anti-pattern.
19. **New playbook files.** Master Section 26 anti-pattern.
20. **Meta API field extensions.** Phase D.
21. **Analyzer changes.** Phase F.
22. **Plan generation changes.** Phase B done.
23. **Schema migrations.** Phase A done.
24. **`branding.learning_signals` deprecation.** Phase E.
25. **Native Postgres ENUMs.** Codebase uses TEXT + CHECK consistently.
26. **Pushing to remote.** Local commits only per build hygiene.
27. **Deletions of v4 sub-components inside PlanBriefView.** All stay until v1.1 minimum.
28. **Cleanup of `AdvancedDetails.jsx` (currently 546 LOC).** Existing oversize files are not Phase C's cleanup target. New v5 surfaces extract into `PlanBriefView/v5/` so the file doesn't bloat further.
29. **Replacing `RecommendationsTable.jsx`.** Phase F decides extend vs replace.
30. **Per-ad breakdown in band drill-in.** Phase F (Phase B doesn't write per-ad views; analyzer produces them).

---

## 8. Deliverable checklist

Founder verifies against this. Build session is done when **every** box is checkable.

### v5 plan brief structure (per master Section 20)

- [ ] Opening a v5 plan in CampaignDetailPage's PlanTab renders without console errors.
- [ ] `dashboard.isV5 === true` for v5 plans, `false` for v4 plans.
- [ ] `dashboard.v5` populated for v5 plans with all top-level fields (hypothesis, testStructure, audienceAdSets, branchPoints, ownership, restraint, sourceInputsSnapshot, playbookVersions, funnelTaxonomyId, constraintRegime).
- [ ] `dashboard.v4` still populated for v5 plans (backward-compat fragment).
- [ ] v4 plans render unchanged (regression guard).

### Hypothesis surface (per master Section 3)

- [ ] `hypothesis.bet` renders as one short line near the top of the plan brief.
- [ ] `hypothesis.profitability_verdict` renders state, expected_roas, break_even_roas, gap_pct, reasoning, alternatives in VerdictCard.
- [ ] `hypothesis.expected_unit_economics` renders aov, margin, gross/sale, target CPA, profit/sale in StatsPanels. LTV fields rendered only when non-null.
- [ ] `hypothesis.target_cpa_band` rendered with point estimate + low/high + source attribution + confidence label inline.

### Funnel bands (per master Section 5 + 6 + 20)

- [ ] FunnelChart redesigned: per-stage rows from `expected_funnel_bands[]`.
- [ ] Video taxonomy renders 6 rows (Impression → Hook → Click → LPV → ATC → Purchase).
- [ ] Static taxonomy renders 5 rows (no Hook).
- [ ] Each row shows: stage label, projected band (low_pct - high_pct), attribution_text, inline confidence label, "Actuals" placeholder column with "Fills in after launch" footer.
- [ ] Source attribution drill-in shows `source.layer`, `source.layer_name`, `source.attribution_text`, `source.evidence_link`, `data_volume`, `requires`.
- [ ] Per-ad-set band drill-in surfaced when `audience.ad_sets.length > 1`.
- [ ] Per-stage severity util defined and unit-tested but not yet wired (no observed data fires color in Phase C).

### Test structure (per master Section 8)

- [ ] Test structure summary renders Option A label, ad_count, angles_planned.
- [ ] When `angles_under_test[]` populated post-pre-push-backfill, list visible.
- [ ] When `hooks_under_test[]` populated post-pre-push-backfill, list visible.

### Audience (per master Section 9)

- [ ] AudienceGroups renders `audience.ad_sets[]` (length 1 or 2).
- [ ] Each ad set shows role, budget_split_pct, targeting summary, optimization_event.
- [ ] When length === 2, per-ad-set `expected_funnel_bands` differences surfaced.

### Read-only declarations (per master Section 10 + 15)

- [ ] AdvancedDetails (or extracted v5 sub-components) surfaces:
  - [ ] BranchPointsList: 11 declared branches with branch_id + trigger_rule + playbook_ref.
  - [ ] OwnershipCard: proactive list + user-only list verbatim from `ownership`.
  - [ ] RestraintList: each restraint item's `not_doing` + `reason` + optional revisit_at.
  - [ ] PlaybookVersionsList: 6 pinned version keys.
  - [ ] SourceInputsSnapshotCard: 8 snapshot fields read-only.

### Findings queue (per master Section 20)

- [ ] Empty-state placeholder card visible above FunnelChart in v5 plan brief.
- [ ] Copy is one short line: "No findings yet. Blot will surface them once your campaign runs."

### Design philosophy compliance (per master Section 20 + CLAUDE.md)

- [ ] No purposeless gradients in any new component.
- [ ] No decorative icons.
- [ ] No AI shimmer / animated effects on confidence labels or bands.
- [ ] Confidence labels are plain text inline (HIGH / MODERATE / LOW), not badges with icons.
- [ ] All empty states are one short line.
- [ ] Severity colors (when wired in Phase F) use semantic color, not visual flair — Phase C ships the util, not the trigger.
- [ ] Drill-in panels prefer dense intentional layout (no padding bloat).

### Code & process

- [ ] Every new file ≤ 80 LOC (per CLAUDE.md component file budget).
- [ ] No new SWR hooks. No new context providers. No new playbook files.
- [ ] Every new threshold or constant has a `// Source: ... | confidence: HIGH/MEDIUM/LOW` comment per master Section 26.
- [ ] `npm run lint` passes (warnings allowed at Phase A/B baseline; no new errors).
- [ ] `npm test` passes — new tests green; existing v4 tests still green; pre-existing `resolveBenchmarks.test.js` failures unchanged in count.
- [ ] Commits are small (5-10 commits, each scoped to one extended file or one new sub-component).
- [ ] Master doc Change Log appended with a Phase C landing entry.
- [ ] Nothing pushed to remote.
- [ ] Deprecation JSDoc added to MonitoringSection, Timeline, AdvancedDetails SAMPLE_HISTORY stub per Section 4 above.

### Pre-flight (per master Section 22 + 26)

- [ ] Build session opens by reading master Section 25 (wire map).
- [ ] Build session lists files-to-touch (Section 2 + 3 above) to founder before writing code.
- [ ] Build session greps the existing `PlanBriefView/` files to confirm current shape before extending (e.g., `AudienceGroups.jsx` read pattern).

---

## 9. Risk callouts (from master Section 24)

Phase C is medium-risk. The shape change touches the most-trafficked component file in the plan brief tree (`PlanBrief.jsx`), and the dual-shape FunnelChart is the central visual.

### Risk #6 — Static creative funnel handling

> *"Taxonomy is dynamic-length (5 vs 6 stages). UI rendering, analyzer aggregation, plan storage all need to handle the variable shape."*

**Phase C relevance: HIGH — UI rendering is exactly this risk.** Mitigation:
- `FunnelBandRow.jsx` is per-stage; `FunnelChart.jsx` renders `expected_funnel_bands.map(band => <FunnelBandRow .../>)`. No hardcoded stage list.
- Stage label comes from the band's `stage` field, which Phase B writes from `funnelTaxonomy.constants.js`.
- Test coverage: render with both static (5) and video (6) fixtures.
- Mixed-creative case ("video subset only" footer on Hook row): per master Section 5, hook stage rolls up at ad-level only across video subset. Phase C renders the row but flags it. Mixed handling in analyzer is Phase F.

### Risk #7 — Folklore-grade thresholds in v1

> *"~30% of v1 thresholds are LOW confidence. UI must surface this honestly without making the product feel uncertain."*

**Phase C relevance: HIGH — this is the surface where confidence shows up.** Mitigation:
- `ConfidenceLabel.jsx` renders plain inline text (HIGH/MODERATE/LOW), per master Section 20.
- Each band row carries the source attribution next to the confidence label. The user sees both at once: "Based on industry-objective data (Triple Whale 2025) · MODERATE."
- LOW-confidence bands don't get hidden, hedged, or de-emphasized — they're surfaced honestly.
- Section 20 + Section 26 anti-patterns explicitly prohibit tooltips for confidence; Phase C renderer enforces inline.

### Risk #4 — Plan_checkpoints dynamic recompute (cross-phase)

> *"class-A/B/C events triggering timeline reshape is mathematically clean but engineering-complex (concurrency, race conditions, deletion-vs-supersede)."*

**Phase C relevance: LOW — Phase C does not implement dynamic recompute.** Phase C keeps the static `Timeline.jsx` with a deprecation marker. The risk lands in Phase F. Phase C does not block on it.

### Cross-phase risk — v4 / v5 dual-render drift

The `PlanBrief.jsx` extension creates a dual-shape component: v5 path renders new sections, v4 path stays for legacy plans. **If the build session feels tempted to "clean up" the v4 path, stop.** v4 stays untouched per master Section 23. Both paths must coexist until v1.1 (when v4 plans get manual regeneration). Reviewer flags any v4 deletion in Phase C as a deviation.

### Cross-phase risk — file size budget violations

`AdvancedDetails.jsx` is currently 546 LOC, well over CLAUDE.md's 50-80 budget. Phase C must not bloat it further. New v5 sections extract into `PlanBriefView/v5/` sub-components. If the build session feels the need to add even 50 LOC to AdvancedDetails.jsx itself, that's the wrong direction — extract more aggressively.

### Cross-phase risk — severity util written but unwired

`severity.js` is a pure function unit-tested with full tier coverage, but Phase C never calls it with real `observed_pct`. The risk: Phase D-F discovers the util's contract doesn't match what the analyzer actually emits, and the util needs revision. Mitigation:
- The function signature mirrors what master Section 20 says verbatim. Any contract drift signals master-doc drift, not util drift.
- If Phase D-F finds the contract wrong, reconcile via Change Log entry.

### Cross-phase risk — cluster findings surface scoped wrong

Master Section 20: "Findings + recommendations queue: Lives inside PlanTab as section above FunnelChart." Phase C scaffolds the empty state inside `PlanBrief.jsx` (which is rendered by PlanTab via blot_authored branch). If Phase F decides the section should be at PlanTab.jsx level instead (above PlanBrief entirely), Phase C placement could shift. Mitigation:
- Phase C scaffolds inside PlanBrief.jsx (the simplest place that satisfies "above FunnelChart in v5 plan brief"). Phase F can hoist if needed; the empty state is one tiny component, easy to relocate.

---

## 10. Build hygiene reminders (from master Section 22 + 26)

The build session must:

- Open with the pre-flight verification step. List the files-to-touch (Section 2 + 3 above) to founder before writing code.
- Read master Section 25 (wire map) before grepping for files.
- Grep each existing UI file's actual read pattern before extending (e.g., `AudienceGroups.jsx` may already be a thin map over `vm.adSets`; build session reports the current shape to founder before changing).
- Make 5-10 small commits, each scoped to one extended file or one new v5 sub-component.
- Every new constant gets a `// Source: ... | confidence: HIGH/MEDIUM/LOW` comment.
- Every new file ≤ 80 LOC per CLAUDE.md.
- Hand v4 unchanged. Resist cleanup urge.
- Stop and confirm if a new SWR hook or context "obviously needed."
- Stop and confirm if a new playbook file feels needed.
- Stop and confirm if AdvancedDetails.jsx is about to grow.
- After the build, append a Change Log entry to `BLOT-V5-ARCHITECTURE.md` describing the Phase C landing date, deviations (none expected), and any open follow-ups for Phase D.
- Not push to remote.

---

## End of Phase C spec.
