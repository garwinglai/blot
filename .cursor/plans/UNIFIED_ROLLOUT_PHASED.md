# Unified Plan — Phased Rollout + Test Prompts

**Source:** `~/.cursor/plans/unified_deterministic_playbooks_and_ui_04669f02.plan.md`

**Rule:** Stop at the end of each phase. Do not continue until user confirms.

---

## Phase 1: Foundation (Math + Guardrails)

**Status:** ✅ DONE

### Tasks

| # | Task | File | Status |
|---|------|------|--------|
| 1.1 | Create `calculateBreakEvenROAS`, `calculateBreakEvenCPA`, `calculateMinBudgetForLearning` | `src/lib/ads/business/mathHelpers.js` | ✅ |
| 1.2 | Use mathHelpers in BusinessProfile; fix breakEvenCPA formula | `src/lib/ads/business/BusinessProfile.js` | ✅ |
| 1.3 | Add MUST_NOT_DO: no AI math, no invented metrics, structure system-determined | `config/blotGuardrails.js` | ✅ |
| 1.4 | Add "Break-even ROAS/CPA come from system—do not calculate" | `src/lib/ai/prompts/homeActionsPrompt.js` | ✅ |
| 1.5 | Extract AOV/margin from chat; inject break-even into prompt when known | `extractBusinessMetrics.js`, `route.js`, `homeActionsPrompt.js` | ✅ |

### UI Test Prompts (Copy-Paste)

```
My AOV is $80, margin is 40%.
```

Then ask:
```
What's my break-even ROAS and CPA?
```

**Expected:** Blot states Break-even ROAS: 2.50, Break-even CPA: $32.00 directly (no redirect to dashboards).

```
My AOV is $80, margin is 40%. Create a $50/day leads campaign for my clinic.
```

**Expected:** Campaign draft card appears. Click "Show tip" → see learning-phase budget options (1w, 2w, 4w).

---

## Phase 2: Deterministic Campaign Structure

**Status:** 🔲 TODO

### Tasks

| # | Task | File | Notes |
|---|------|------|-------|
| 2.1 | **New** `buildCampaignStructure({ budgetCents, objective, businessProfile })` → `{ ad_sets, campaignType, reasoning }` | `src/lib/ads/draft/buildCampaignStructure.js` | Logic: cold start → 1 broad; budget tier → maxAdSets; AOV rules; min budget per ad set |
| 2.2 | Override ad_sets with buildCampaignStructure output; remove ad_sets from required AI input | `src/lib/ai/tools/proposeCampaignDraft.js` | AI no longer proposes ad_sets; system determines them |
| 2.3 | Add AOV/cold start overrides; add `user_friendly_reasoning` for UI | `src/lib/ads/strategy/strategyEngine.js` | StrategyPlan extends with user_friendly_reasoning |
| 2.4 | Implement getEcommerceOverrides for cold start, AOV tiers | `playbooks/ecommerceStrategyPlaybooks.js` | Return overrides when cold start or AOV thresholds met |

### UI Test Prompts (Copy-Paste)

```
Create a $50/day leads campaign for my dental clinic.
```

**Expected:** Campaign draft shows 1–2 ad sets; reasoning reflects budget tier.

```
I have $25/day and no Meta pixel yet. Create a sales campaign.
```

**Expected:** Cold start → 1 broad ad set; reasoning mentions building signal.

```
My AOV is $100, margin 50%. Create a $200/day sales campaign.
```

**Expected:** Higher tier structure; ecommerce overrides may apply if implemented.

---

**⛔ STOP — Do not proceed to Phase 3 until instructed.**

---

## Phase 3: Playbook Content

**Status:** ✅ DONE

### Tasks

| # | Task | File | Notes |
|---|------|------|-------|
| 3.1 | Add HOOK_PATTERNS_BY_ANGLE, HEADLINE_FORMULAS, CTA_BANK_ECOMMERCE | `playbooks/creativePlaybooks.js` | Ogilvy + Hormozi-aligned |
| 3.2 | Add OGILVY_PROMPT, OGILVY_HORMOZI_COMBINED_PROMPT | `playbooks/hormoziCreativeConstraints.js` | Combined constraint block |
| 3.3 | Add getRecommendedAngles, getHookPatternsForAngle, getHeadlineFormulasForAngle, getCTAsForObjective, getCreativeMixByTier | `playbooks/ecommerceStrategyPlaybooks.js` | Deterministic pattern lookup |

### UI Test Prompts (Copy-Paste)

```
Create a $100/day sales campaign for my coffee brand. [Approve draft]
```

**Expected:** Creative batch uses patterns from playbooks; hooks/headlines feel more structured.

```
I want to run leads for my clinic. $60/day. [Approve draft → creative batch]
```

**Expected:** CTAs align with CTA_BANK_ECOMMERCE; angle matches objective.

---

**⛔ STOP — Do not proceed to Phase 4 until instructed.**

---

## Phase 4: Creative Pipeline

**Status:** ✅ DONE

### Tasks

| # | Task | File | Notes |
|---|------|------|-------|
| 4.1 | **New** `creativePlanFromPlaybook(draft, brandKit)` → CreativePlan | `src/lib/ads/creative/creativePlanFromPlaybook.js` | Deterministic plan from playbook |
| 4.2 | Accept CreativePlan; inject strict pattern-only prompt; Ogilvy + Hormozi block | `src/lib/ads/creative/generateCreativeBatch.js` | Use plan instead of inferring |
| 4.3 | Call creativePlanFromPlaybook before generateCreativeBatch | `src/lib/ads/creative/runCreativeBatchForDraft.js` | Wire new flow |
| 4.4 | Add product_focus block when has_product_images | `src/lib/brand/formatBrandContext.js` | Product-aware context |
| 4.5 | (Optional) Soft validation: headline length, CTA in bank, hook keywords | `src/lib/ads/creative/validateCreativeBatch.js` | New file |

### UI Test Prompts (Copy-Paste)

```
Create a $80/day sales campaign for my product launch. [Approve draft → approve creative batch]
```

**Expected:** Creative batch follows playbook; headlines ≤40 chars; CTAs in bank.

```
Create leads campaign. I have product images. $100/day. [Full flow]
```

**Expected:** Product focus in brand context; creatives reference product.

---

**⛔ STOP — Do not proceed to Phase 5 until instructed.**

---

## Phase 5: UI/UX (All Cards)

**Status:** ✅ DONE

### Tasks

| # | Task | File | Notes |
|---|------|------|-------|
| 5.1 | "X audiences" → "Who we'll reach"; 1 broad → "People most likely to buy..."; tier badge → Details; "Show tip" → "Why this setup" | `DraftSummary.jsx` | Campaign card simplification |
| 5.2 | Hooks→Opening lines; Primary text→Ad description; CTAs→CTA (optional); Angle→Approach; add "Optional. You can also use Meta's button." | `CreativeBatchSummary.jsx` | Creative card relabeling |
| 5.3 | Add "What happens next"; "Go Live"→"Continue to Images"; "Save as Draft"→"Save for later" | `FinalReviewCard.jsx` | Final review updates |

### UI Test Prompts (Copy-Paste)

```
Create a $50/day leads campaign. [Approve draft]
```

**Expected:** Card shows "Who we'll reach"; "Why this setup" instead of "Show tip"; tier in Details.

```
[Approve draft → creative batch]
```

**Expected:** "Opening lines", "Ad description", "Approach" labels; CTA helper text.

```
[Approve creative batch]
```

**Expected:** FinalReviewCard shows "What happens next"; "Continue to Images" / "Save for later" buttons.

---

**⛔ STOP — Do not proceed to Phase 6 until instructed.**

---

## Phase 6: Revenue Cards

**Status:** ✅ DONE

### Tasks

| # | Task | File | Notes |
|---|------|------|-------|
| 6.1 | Display "Break-even ROAS: X | Max CPA: $Y" when profile has AOV+margin | `DraftSummary.jsx` | In campaign card |
| 6.2 | Same break-even display when available | `FinalReviewCard.jsx` | In final review |
| 6.3 | Include break-even in reasoning when AOV + margin known | `strategyEngine.js` | Already partially done; align with plan |

### UI Test Prompts (Copy-Paste)

```
My AOV is $80, margin is 40%. Create a $50/day leads campaign.
```

**Expected:** DraftSummary shows "Break-even ROAS: 2.50 | Max CPA: $32".

```
[Full flow: draft → creative → final review]
```

**Expected:** FinalReviewCard shows break-even metrics when AOV/margin in profile.

---

**⛔ STOP — Do not proceed to Phase 7 until instructed.**

---

## Phase 7: Enhancements

**Status:** 🔲 TODO

### Tasks

| # | Task | File | Notes |
|---|------|------|-------|
| 7.1 | Add FAQ block: Broad, tier labels, Meta account, what happens after approve | `homeActionsPrompt.js` | Prompt extension |
| 7.2 | Add "Regenerate all" button → propose_creative_batch | `CreativeBatchApprovalCard.jsx` | Triggers new batch |
| 7.3 | (Optional) Mock feed preview: headline + 2 lines + image placeholder | `CreativeBatchApprovalCard` sub-component | Simple preview |

### UI Test Prompts (Copy-Paste)

```
What does "Broad" targeting mean?
```

**Expected:** Blot answers from FAQ block (concise).

```
[On creative batch card] Click "Regenerate all"
```

**Expected:** New creative batch generated; card updates.

---

**⛔ END OF ROLLOUT**
