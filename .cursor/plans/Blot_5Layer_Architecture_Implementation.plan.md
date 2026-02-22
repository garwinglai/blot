---
name: Blot 5-Layer Architecture Implementation
overview: Phased implementation plan to upgrade Blot to the 5-layer Route 2 model (BusinessUnderstanding → Strategy → Creative → Execution → Guardrails), incorporating completed phases and mandating adherence to [.claude/ARCHITECTURE.md](.claude/ARCHITECTURE.md).
todos: []
isProject: false
---

# Blot 5-Layer Architecture — Implementation Plan

**Mandate:** All implementation MUST follow [.claude/ARCHITECTURE.md](.claude/ARCHITECTURE.md) without exception. Do not deviate from its principles (short files, component-driven, reuse over custom, layout system, data hooks, etc.). When in doubt, reference the refactoring checklist.

---

## Architecture Reference (Always Follow)

From `.claude/ARCHITECTURE.md`:

- **Short files:** 50–80 lines max per file; break into sub-components
- **Component-driven:** Small, reusable pieces; composition over monoliths
- **Routes:** Thin wrappers only; no layout/padding logic in app routes
- **Reuse:** Check `components/ui/` and `components/layout/` before building anything
- **Component folders:** `ComponentName/ComponentName.jsx`, optional `SubComponent.jsx`, `index.js` barrel
- **Data:** Hooks in `hooks/`; external APIs in `services/`
- **Layouts:** Use `SideNavLayout` or `CenteredLayout`; never add custom `px-`*, `py-`*, `max-w-*` to pages

---

## Completed Phases (Current State)


| Phase                                           | What Exists                                                                                       | Key Files                                                                                                                                                                                                                                                                                                                      |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Phase 1 — Campaign Draft Engine**             | Structured draft proposal with guardrails, CampaignDraftApprovalCard, confirm flow                | [proposeCampaignDraft.js](src/lib/ai/tools/proposeCampaignDraft.js), [CampaignDraftApprovalCard](src/components/features/chat/ApprovalCard/CampaignDraftApprovalCard/), [guardrails/index.js](src/lib/ads/guardrails/index.js), [campaign-drafts/confirm](src/app/api/campaign-drafts/confirm/route.js)                        |
| **Phase 2 — Creative Batch Engine**             | Hooks, headlines, primary text, CTAs; CreativeBatchApprovalCard; auto-trigger after draft confirm | [proposeCreativeBatch.js](src/lib/ai/tools/proposeCreativeBatch.js), [runCreativeBatchForDraft.js](src/lib/ads/creative/runCreativeBatchForDraft.js), [CreativeBatchApprovalCard](src/components/features/chat/ApprovalCard/CreativeBatchApprovalCard/), [creativeBatchSchema.js](src/lib/ads/creative/creativeBatchSchema.js) |
| **Phase 4 — Structured Overrides** (Image path) | `copy_updates`, `dimensions`, `layout_id`, `objective` for propose_image_request                  | ImageRequestApprovalCard, fillImageRequest flow                                                                                                                                                                                                                                                                                 |
| **Tier + Guardrails + Hormozi**                | Budget tiers, tier-aware guardrails, constraints module, Hormozi value equation in creative       | [tiers.js](src/lib/ads/business/tiers.js), [guardrails](src/lib/ads/guardrails/), [constraints](src/lib/ads/constraints/), [hormoziCreativeConstraints.js](playbooks/hormoziCreativeConstraints.js)                                                                 |


**Flow today:** User message → AI calls `propose_campaign_draft` → CampaignDraftApprovalCard → Approve → confirm API → auto-generate creative batch → CreativeBatchApprovalCard → Approve.

---

## Gap: 5-Layer Route 2 Model

1. **BusinessUnderstandingLayer** — Build `BusinessProfile` from user + brandkit before any proposal
2. **StrategyEngineLayer** — Deterministic `StrategyPlan` from `BusinessProfile`
3. **CreativeEngineLayer** — `CreativePlan` with awareness levels, creative archetypes, 5-part CTAs
4. **ExecutionEngineLayer** — `CampaignDraft`/`AdSetDraft`/`AdDraft` + Final Review Card + stub submit
5. **Guardrails + Legal** — MUST NOT DO list, sensitive-niche confirmation

---

## Implementation Phases

### Phase A — Business Understanding ✓

**Goal:** `BusinessProfile` and `buildBusinessProfile`; niche gate; never assume AOV/margin.


| Task                                          | Files                                                           | ARCHITECTURE.md Notes                        |
| --------------------------------------------- | --------------------------------------------------------------- | -------------------------------------------- |
| JSDoc types + `buildBusinessProfile()`        | New: `src/lib/ads/business/BusinessProfile.js`                  | Keep file <80 lines; split helpers if needed |
| Niche gate logic                              | Same or new helper                                              | Single responsibility                        |
| Extend homeActionsPrompt                      | [homeActionsPrompt.js](src/lib/ai/prompts/homeActionsPrompt.js) | No logic bloat; inject instructions cleanly  |
| Store profile (conversation metadata or tool) | Stream/confirm flow                                             | Data through hooks where applicable          |


**BusinessProfile:** `budgetAmount`, `budgetPeriod`, `budgetTier`, `isColdStart`, `primaryProductIds`, `hasProductImages`, `AOV?`, `grossMarginPercent?`, `nicheCategory`, `hasPixel`, `breakEvenROAS?`, `breakEvenCPA?`

---

### Phase B — Strategy Engine + Strategy Approval Card ✓

**Goal:** `BusinessProfile` → `StrategyPlan`; feed CampaignDraftApprovalCard from StrategyPlan.


| Task                                      | Files                                                                                             | Status |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------- | ------ |
| `playbooks/ecommerceStrategyPlaybooks.js` | New: `getTierStrategy`, `getEcommerceOverrides` stubs                                            | Done   |
| `strategyEngine(businessProfile)`         | New: `src/lib/ads/strategy/strategyEngine.js` + JSDoc StrategyPlan                                | Done   |
| Refactor propose_campaign_draft           | Calls strategyEngine; passes strategy_reasoning, strategy_suggestions in draft_summary             | Done   |
| Ensure reasoning in card                  | DraftSummary shows reason + strategy_reasoning; tip merges suggestions + warnings                 | Done   |


---

### Phase C — Creative Plan + Creative Playbook ✓

**Goal:** `CreativePlan` with awareness levels, archetypes, 5-part CTA.


| Task                                   | Files                                                                                             | ARCHITECTURE.md Notes                                      |
| -------------------------------------- | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `playbooks/creativePlaybooks.js`       | New: `AwarenessLevel`, `HookVariant`, `CreativeArchetype`, `CTAFramework`, `TestingPhase`         | Stubs only                                                 |
| Extend creative schema                 | [creativeBatchSchema.js](src/lib/ads/creative/creativeBatchSchema.js)                             | Add awareness, creativeTypes, CTA 5-part                   |
| Update generateCreativeBatch           | [generateCreativeBatch.js](src/lib/ads/creative/generateCreativeBatch.js)                         | Awareness-aware hooks                                      |
| CreativeBatchApprovalCard enhancements | [CreativeBatchApprovalCard](src/components/features/chat/ApprovalCard/CreativeBatchApprovalCard/) | Break into sub-components if >80 lines; use `Button`, etc. |


---

### Phase D — Draft Objects + Final Review Card ✓

**Goal:** `CampaignDraft`/`AdSetDraft`/`AdDraft`; Final Review Card with Draft/Live buttons.


| Task                                 | Status |
| ------------------------------------ | ------ |
| Draft types (JSDoc)                  | Done — `src/lib/ads/draft/types.js` |
| Build draft from Strategy + Creative | Done — `buildCampaignDraft.js` |
| **FinalReviewCard**                  | Done — Save as Draft / Go Live / Cancel |
| Submit API stub                      | Done — `POST /api/campaign-drafts/submit` |
| Flow                                 | Creative approve → final_review_pending → FinalReviewCard → submit |


---

### Phase E — Guardrails, MUST NOT DO, Legal ✓

**Goal:** Codify MUST NOT DO; sensitive-niche confirmation; reasoning at all 3 cards.


| Task                                       | Status |
| ------------------------------------------ | ------ |
| MUST NOT DO list                           | Done — `config/blotGuardrails.js` (10 items) |
| Sensitive-niche detection                  | Done — requiresNicheConfirmation → SENSITIVE_NICHE_META_WARNING in prompt |
| Update homeActionsPrompt                   | Done — GUARDRAILS block + buildHomeActionsPrompt(_, { sensitiveNiche }) |
| Reasoning: Strategy, Creative, Final cards | Done — DraftSummary, CreativeBatchSummary, FinalReviewCard all show reason |


---

## Architecture Diagram (5-Layer Model)

```mermaid
flowchart TB
    subgraph Input
        UserMsg[User Message]
        BrandKit[BrandKit]
    end

    subgraph Layer1 [BusinessUnderstandingLayer]
        BuildProfile[buildBusinessProfile]
        BusinessProfile[BusinessProfile]
    end

    subgraph Layer2 [StrategyEngineLayer]
        StrategyEngine[strategyEngine]
        StrategyPlan[StrategyPlan]
    end

    subgraph Layer3 [CreativeEngineLayer]
        CreativeEngine[creativeEngine]
        CreativePlan[CreativePlan]
    end

    subgraph Layer4 [ExecutionEngineLayer]
        BuildDraft[buildCampaignDraft]
        CampaignDraft[CampaignDraft]
    end

    subgraph Cards [Approval Cards]
        StrategyCard[Strategy Approval Card]
        CreativeCard[Creative Plan Approval Card]
        FinalCard[Final Review Card]
    end

    UserMsg --> BuildProfile
    BrandKit --> BuildProfile
    BuildProfile --> BusinessProfile
    BusinessProfile --> StrategyEngine
    StrategyEngine --> StrategyPlan
    StrategyPlan --> StrategyCard
    StrategyCard -->|Approve| CreativeEngine
    BusinessProfile --> CreativeEngine
    CreativeEngine --> CreativePlan
    CreativePlan --> CreativeCard
    CreativeCard -->|Approve| BuildDraft
    StrategyPlan --> BuildDraft
    CreativePlan --> BuildDraft
    BuildDraft --> CampaignDraft
    CampaignDraft --> FinalCard
    FinalCard -->|Draft or Live| StubAPI[Stub API]
```



---

## Budget Tiers and Guardrails (Implemented)

**Budget tiers:** tier_0 (&lt;$30/day), tier_1 ($30–99), tier_2 ($100–299), tier_3 ($300+).

**Tier-aware guardrails:** maxAdSetLogic uses `BUDGET_TIERS[tier].maxAdSets`; audienceStrategy uses tier for broad recommendation.

**Constraints:** `applyTierConstraints()`, `getPromptConstraintsForTier()` in [constraints/index.js](src/lib/ads/constraints/index.js).

**Hormozi:** Value equation prompt injected into [generateCreativeBatch](src/lib/ads/creative/generateCreativeBatch.js) — Dream Outcome, Perceived Likelihood, Time Delay, Effort.

**UI tests:** See [PHASE_TIER_GUARDRAILS_UI_TESTS.md](.cursor/plans/PHASE_TIER_GUARDRAILS_UI_TESTS.md).

---

## Migration Strategy

**Recommendation:** Incremental (Option 1). Add BusinessProfile/StrategyPlan as optional enrichment; keep current flow working. Layer Phases A–E without breaking existing behavior.

---

## File Summary


| File                                                         | Action                   |
| ------------------------------------------------------------ | ------------------------ |
| `src/lib/ads/business/BusinessProfile.js`                    | New                      |
| `src/lib/ads/strategy/strategyEngine.js`                     | New (done)               |
| `playbooks/ecommerceStrategyPlaybooks.js`                    | New (done)               |
| `playbooks/creativePlaybooks.js`                             | New                      |
| `config/blotGuardrails.js`                                   | New                      |
| `src/lib/ads/draft/types.js`                                 | New                      |
| `src/components/features/chat/ApprovalCard/FinalReviewCard/` | New (folder + component) |
| `src/app/api/campaign-drafts/submit/route.js`                | New (stub)               |
| `src/lib/ai/tools/proposeCampaignDraft.js`                   | Modify                   |
| `src/lib/ads/creative/generateCreativeBatch.js`              | Modify                   |
| `src/lib/ads/creative/creativeBatchSchema.js`                | Modify                   |
| `src/lib/ai/prompts/homeActionsPrompt.js`                    | Modify                   |
| `src/lib/ads/business/tiers.js`                              | New (done)               |
| `src/lib/ads/business/BusinessProfile.js`                    | New (done)               |
| `src/lib/ads/constraints/index.js`                           | New (done)               |
| `playbooks/hormoziCreativeConstraints.js`                   | New (done)               |


---

## Refactoring Checklist (Before Committing)

Per [.claude/ARCHITECTURE.md](.claude/ARCHITECTURE.md):

- File under 80 lines?
- Using layout components (not custom padding/margins)?
- Using UI primitives (not custom buttons/inputs)?
- Route is a thin wrapper?
- Component folder has index.js?
- Data fetching through hooks?
- No duplicated patterns?

