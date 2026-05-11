# Strategist Refactor Audit

Reference document for the Path B (AI Campaign Strategist) refactor. Every file in scope is classified by bucket. Tracks what becomes a tool vs. prompt context vs. guardrail vs. deletion.

## Buckets

| Code | Meaning |
|------|---------|
| **T** | Tool — deterministic function the AI calls. Returns typed facts. |
| **K** | Knowledge block — static text injected into system prompt. Topic-gated. |
| **C** | Context data — dynamic data loaded per session into Tier 1/2 context. |
| **G** | Hard guardrail — enforced at Zod/emit boundary. AI cannot bypass. Money + compliance only. |
| **S** | Soft guardrail — surfaces as warning on ApprovalCard. Approve button stays live. |
| **X** | Delete or merge — redundant, outdated, or replaced by AI. |
| **L** | Later — out of scope for v0. Operator phase. |
| **(keep)** | Reused as-is or as internal plumbing. |

---

## playbooks/ (36 files)

| File | Bucket | Notes |
|------|--------|-------|
| adIntentPlaybook.js | X | Mode classifier handles intent. |
| awarenessDirectionPlaybook.js | K | Inject when objective=AWARENESS. |
| benchmarks.js | C | Re-exports / aggregator for benchmark data. |
| budgetAdequacyPlaybook.js | T + K | Tool: `get_budget_floors(objective)`. K: education text. Merge `objectiveBudgetGuidancePlaybook` in. |
| budgetPacingPlaybook.js | K | Pacing strategy text. |
| budgetStrategyPlaybook.js | K | Allocation strategy text. |
| businessModelMap.js | X | AI infers business model from context. |
| campaignLifecyclePlaybook.js | L | Post-launch (scaling/pausing rules). |
| campaignStrategyPlaybooks.js | K | Budget-tier strategy text. |
| campaignStructurePlaybook.js | K | Campaign-shape guidance. |
| creativeDirectionPlaybook.js | K | Already exports `getCreativeDirectionBlock()`. |
| creativeFatiguePlaybook.js | L | Post-launch. |
| creativePlacementPlaybook.js | K | Format/placement guidance. |
| creativePlaybooks.js | K | Hook patterns, archetypes, awareness levels. |
| educationPlaybook.js | K | "What is X" educational content. |
| funnelBenchmarkPlaybook.js | T + C | Tool: `get_funnel_benchmarks`. Data joins context. |
| funnelMessagingPlaybook.js | K | Messaging by funnel stage. |
| funnelStrategyPlaybook.js | K | Strategy by funnel stage. |
| goalRecommendationPlaybook.js | X | AI recommends objective. |
| hormoziCreativeConstraints.js | K | Already exports `OGILVY_PROMPT`, `HORMOZI_VALUE_EQUATION_PROMPT`. |
| industriesMeta.js | C | Industry metadata constants. |
| industryBenchmarks.js | T + C | Tool: `get_industry_benchmarks`. Data joins context. |
| industryObjectiveBenchmarks.js | T | Tool lookup by industry × objective. |
| landingPagePlaybook.js | K | LP best practices. |
| objectiveBudgetGuidancePlaybook.js | X | Merge into `budgetAdequacyPlaybook`. |
| objectivePlacementPlaybook.js | K | Placement defaults by objective. |
| platformBestPracticesPlaybook.js | K | Meta best practices. |
| scalingDecisionPlaybook.js | L | Post-launch. |
| scalingPlaybook.js | X | Merge into `scalingDecisionPlaybook`. |
| seasonalityMultipliers.js | T | Tool: `get_seasonality_multiplier(month, industry)`. |
| segmentEfficiencyPlaybook.js | K | Audience segmentation guidance. |
| statisticalSignificancePlaybook.js | T + L | Tool: `compute_sample_size_required`. Mostly post-launch use. |
| strategicAdvicePlaybook.js | K | Already exports `getStrategicAdviceBlock()`. |
| testingMethodologyPlaybook.js | X | Merge into `testingStrategyPlaybook`. |
| testingStrategyPlaybook.js | L | Post-launch. |
| **NEW** metaUpdatesPlaybook.js | K | Recent Meta announcements feed. Always inject when discussing Meta-current behavior. |

---

## src/lib/ads/business/ (54 files)

### Math + tools (T)
| File | Bucket | Tool wrapper |
|------|--------|--------------|
| mathHelpers.js | T | `compute_break_even`, `compute_min_daily_budget` (alias) |
| profitabilityCheck.js | T | `project_profitability` (combined with `computeBudgetImpact`) |
| computeBudgetImpact.js | T | (folded into `project_profitability`) |
| computeMinDailyBudgetForLearning.js | T | `compute_min_daily_budget` |
| learningPhaseViability.js | T + S | `check_learning_viability` returns verdict; soft warning on plan |
| computeOptimizationEventCascade.js | T | `pick_optimization_event` |
| computeTargetCpa.js | T | `compute_target_cpa` |
| computeFunnelBandSpread.js | T | `compute_funnel_bands` |
| computeProductCohortMetrics.js | T | `compute_product_cohort_metrics` |
| campaignHistoricalCPA.js | T | (used by `applyProductLearnings`) |
| resolveCohortMetrics.js | T | `resolve_cohort_metrics` |
| rollupMetricsFromCampaigns.js | T + C | `calibrate_metrics`. Output joins Tier 2 context. |
| applyProductLearnings.js | T | `get_past_winning_angles` |
| audienceStrategy.js | T + S | `get_audience_strategy_options`; soft warning on plan |
| budgetComputation.js | T | (helper used by tool wrappers) |
| creativeCapacity.js | T | `compute_creative_capacity` |
| seasonality.js | T | (helper used by `get_seasonality_multiplier`) |

### Context loaders (C)
| File | Bucket |
|------|--------|
| BusinessProfile.js | C (loader) |
| extractBusinessMetrics.js | C (loader) |
| pixelResolution.js | C (loader) |
| resolveBenchmarks.js | C (loader, internal) |
| resolveL1Benchmarks.js | C (loader, internal) |
| resolveL2Benchmarks.js | C (loader, internal) |
| benchmarkRefresh.js | C (refresh job, internal) |
| tiers.js | C (constants) |
| objectiveMapping.js | (keep — constants) |
| actionTypeTable.js | (keep — constants) |

### Hard guardrails (G)
| File | Bucket |
|------|--------|
| checkCpaSanity.js | G |
| preLaunchChecks.js | G |
| specialAdCategories.js | G |

### Soft guardrails (S)
*All soft guardrails sit in `src/lib/ads/guardrails/` — see that section. The business/ math files above are the *inputs* to soft guardrails.*

### Knowledge blocks (K)
| File | Bucket |
|------|--------|
| knowledgeBlocks.js | (keep + extend) — K-block composer pattern |

### Internal plumbing (keep)
| File | Bucket |
|------|--------|
| applyPlanEdit.js | (keep — used by `propose_plan_edit`) |
| detectCascadedChanges.js | (keep — used by edit) |
| evaluatePlanChange.js | (keep — used by edit) |
| planAudit.js | (keep — audit log) |
| resolveCampaignFetchTarget.js | (keep — internal) |
| index.js | (keep — barrel export) |

### Delete after Path B is default (X)
| File | Bucket | Why |
|------|--------|-----|
| buildPlanStructure.js | X | AI assembles via tool calls |
| buildBlotRecommendations.js | X | Replaced by agent |
| buildDecisionWhys.js | X | AI articulates whys |
| buildGamePlan.js | X | AI articulates game plan |
| buildPlanAlerts.js | X | AI raises alerts in chat |
| buildLearningPhase.js | X | AI articulates learning phase |
| prefillPlanFields.js | X | Replaced by `loadStrategistContext` + agent |
| extractUserSignals.js | X | AI extracts from chat naturally |
| personalizedBudgetOptions.js | X | AI personalizes |
| shouldSurfaceRecommendation.js | X | AI decides what to surface |
| computeIntakeOptions.js | X | Funnel scaffolding |
| intakeState.js | X | Funnel state machine |
| computeAdSetCount.js | X | AI decides (may keep as advisory tool if drift) |
| computeAdsPerAdSet.js | X | AI decides |

### Later (L) — post-launch operator
| File | Bucket |
|------|--------|
| buildScalePauseRules.js | L |
| detectPhaseTransition.js | L |
| learningPhaseLock.js | L |
| sampleSizeGates.js | L |

---

## src/lib/ai/tools/ (23 tools)

### Keep — strategist v0 (T)
| File | Bucket | Notes |
|------|--------|-------|
| proposePlanDocument.js | T | Emit boundary (v5 Zod) |
| proposePlanEdit.js | T | Edit emit boundary |
| proposeCreativeBatch.js | T | Creative emit |
| consultBrandContext.js | T (drill-down) | Tier 3 |
| consultProductCatalog.js | T (drill-down) | Tier 3 |
| consultBudgetAssessment.js | T (drill-down) | Tier 3 |
| consultCampaignSummary.js | T (drill-down) | Tier 3 |
| listCampaigns.js | T | |
| webSearch.js | T (extend) | Add recency + authority + bias guardrails |
| analyzeAdPerformance.js | T + L | Kept for analyze mode v0; refactor in operator phase |

### Replace
| File | Bucket | Notes |
|------|--------|-------|
| blotCampaignTools.js | (replace) | Strategist tool registry takes over for `mode=plan` |
| buildToolsForMode.js | (replace) | Strategist tool registry takes over for `mode=plan` |
| index.js | (keep — extend) | Re-export new strategist tools |

### Later (L) — post-launch operator
| File | Bucket |
|------|--------|
| pauseEntity.js | L |
| resumeEntity.js | L |
| scaleBudget.js | L |
| duplicateCampaign.js | L |
| archiveEntity.js | L |
| recommendRevertScale.js | L |
| askCampaignForAction.js | L |

### Delete — funnel-forcing tools (X)
| File | Bucket |
|------|--------|
| askAudienceType.js | X |
| askBudgetConfirm.js | X |
| setBudgetClarification.js | X |
| confirmCampaignIntent.js | X |
| suggestNewCampaign.js | X |

---

## src/lib/ads/guardrails/ (5 files + index)

| File | Bucket |
|------|--------|
| supportedObjectives.js | G — unsupported objectives blocked |
| budgetFeasibility.js | G (below Meta min) + S (recommendation overage) |
| signalDensity.js | S — warn if budget/ad-set count won't get signal |
| maxAdSetLogic.js | S — warn if too many ad sets for budget |
| audienceStrategy.js | S — Andromeda-era recommendations |
| index.js | (keep — `runGuardrails` orchestrator) |

---

## src/lib/ads/plan/ (6 files + helpers + v5)

### Top level
| File | Bucket |
|------|--------|
| planDataSchema.js | G — v5 Zod boundary |
| applyConstraintRegime.js | G — boundary enforcement |
| buildSalesPlan.js | **DELETE NOW (v4)** |
| buildLeadsPlan.js | **DELETE NOW (v4)** |
| buildAppPlan.js | **DELETE NOW (v4)** |
| routeObjective.js | **DELETE NOW (v4)** |

### helpers/
| File | Bucket |
|------|--------|
| buildAdSet.js | (keep — composition primitive) |
| buildTargeting.js | (keep — composition primitive) |

### v5/
| File | Bucket |
|------|--------|
| buildAudienceAdSets.js | (keep — composer) |
| buildTestStructure.js | (keep — composer) |
| buildBranchPoints.js | (keep — composer) |
| buildExpectedFunnelBands.js | (keep — composer) |
| buildSourceInputsSnapshot.js | (keep — composer) |
| buildPlaybookVersions.js | (keep — composer) |
| buildRestraintAndOwnership.js | (keep — composer) |
| buildHypothesis.js | X — AI articulates hypothesis |
| funnelTaxonomy.constants.js | (keep — constants) |
| playbookVersions.constants.js | (keep — constants) |

---

## src/lib/ai/diagnostics/v5/ (post-launch — all L)

All files L (post-launch operator phase): `hookFailureLlm.js`, `clickFailureLlm.js`, `lpMessageMatchLlm.js`, `pdpCheckoutLlm.js`, `holisticClusterLlm.js`, `runLlmDiagnostic.js`, `sharedGuards.js`, `cannedFallbacks.js`, `conflictOptionText.js`.

---

## Cleanup Roadmap

### Phase 2 deletes (now — no users on v4)
```
src/lib/ads/plan/buildSalesPlan.js
src/lib/ads/plan/buildLeadsPlan.js
src/lib/ads/plan/buildAppPlan.js
src/lib/ads/plan/routeObjective.js
src/lib/ads/plan/__tests__/buildSalesPlan.test.js
src/lib/ads/plan/__tests__/buildLeadsPlan.test.js
src/lib/ads/plan/__tests__/buildAppPlan.test.js
```

### Cleanup Pass deletes (after Path B is default; separate effort)
```
# Funnel scaffolding
src/lib/ads/business/buildPlanStructure.js
src/lib/ads/business/buildBlotRecommendations.js
src/lib/ads/business/buildDecisionWhys.js
src/lib/ads/business/buildGamePlan.js
src/lib/ads/business/buildPlanAlerts.js
src/lib/ads/business/buildLearningPhase.js
src/lib/ads/business/prefillPlanFields.js
src/lib/ads/business/extractUserSignals.js
src/lib/ads/business/personalizedBudgetOptions.js
src/lib/ads/business/shouldSurfaceRecommendation.js
src/lib/ads/business/computeIntakeOptions.js
src/lib/ads/business/intakeState.js
src/lib/ads/business/computeAdSetCount.js
src/lib/ads/business/computeAdsPerAdSet.js

# Funnel-forcing AI tools
src/lib/ai/tools/askAudienceType.js
src/lib/ai/tools/askBudgetConfirm.js
src/lib/ai/tools/setBudgetClarification.js
src/lib/ai/tools/confirmCampaignIntent.js
src/lib/ai/tools/suggestNewCampaign.js

# Replaced playbooks
playbooks/businessModelMap.js
playbooks/goalRecommendationPlaybook.js
playbooks/adIntentPlaybook.js

# v5 planner pieces AI now articulates
src/lib/ads/plan/v5/buildHypothesis.js
```

### Merges (Cleanup Pass)
- `objectiveBudgetGuidancePlaybook.js` → `budgetAdequacyPlaybook.js`
- `scalingPlaybook.js` → `scalingDecisionPlaybook.js`
- `testingMethodologyPlaybook.js` → `testingStrategyPlaybook.js`

---

## Net for v0

- ~10 deterministic math tools
- ~6 drill-down tools (4 existing `consult*` + `get_review_themes` + `read_past_ad`)
- ~2 conversation tools (`ask_user`, `request_panel`)
- ~10 K-blocks injected by topic + 1 new (`metaUpdatesPlaybook`)
- ~5 hard guardrails (G)
- ~5 soft guardrails (S)
- ~7 files marked **DELETE NOW** (v4)
- ~22 files marked X (cleanup pass after Path B default)
- ~30 files marked L (operator phase, untouched)
