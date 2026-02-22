# Tier, Guardrails, and Hormozi — UI Test Checklist

Run `npm run dev`, open `/home` chat, and verify each phase before moving on.

---

## Phase 1 — Budget Tiers + Tier Display

**What changed:** `getBudgetTier()`, tier in approval card.

| # | Action | Expected |
|---|--------|----------|
| 1 | Type: "I have $25/day. Create a leads campaign for my dental clinic." | Blot proposes a draft. |
| 2 | CampaignDraftApprovalCard shows | Budget: $25/day with a **Micro** badge (tier_0). |
| 3 | Type: "I have $50/day for leads, coffee shop." | Draft proposed. Card shows **Starter** (tier_1). |
| 4 | Type: "I have $150/day for sales, ecommerce store." | Draft proposed. Card shows **Growth** (tier_2). |
| 5 | Type: "I have $400/day for leads." | Draft proposed. Card shows **Scale** (tier_3). |

**Tier mapping:** Micro &lt;$30, Starter $30–99, Growth $100–299, Scale $300+.

---

## Phase 2 — Tier-Aware Guardrails

**What changed:** Guardrails use tier for max ad sets and audience recommendations.

| # | Action | Expected |
|---|--------|----------|
| 1 | Type: "I want $80/day with 4 ad sets for different audiences, leads campaign." | Blot proposes draft. **Suggestion** appears: "we recommend up to 3 ad sets... consider consolidating." |
| 2 | Type: "I have $20/day, 2 ad sets for leads." | **Suggestion** about 1 broad audience for faster learning. |
| 3 | Type: "I have $50/day, 1 broad ad set, leads." | No tier-related warnings; card shows Starter. |
| 4 | Type: "I have $200/day, 2 ad sets, sales." | No excessive warnings; card shows Growth. |

---

## Phase 3 — Constraints Module

**What changed:** `applyTierConstraints`, `getPromptConstraintsForTier` (used internally).

| # | Action | Expected |
|---|--------|----------|
| 1 | Same flow as Phase 2 | Tier and guardrail behavior unchanged. Constraints module is internal. |
| 2 | Run Phase 2 tests | All should still pass. |

---

## Phase 4 — Hormozi Creative Constraints

**What changed:** Value equation injected into creative prompt; copy favors outcome + proof.

| # | Action | Expected |
|---|--------|----------|
| 1 | Create draft: "I have $100/day for leads, dental clinic." Approve draft. | CreativeBatchApprovalCard appears. |
| 2 | Inspect hooks and headlines | Copy includes at least one of: specific outcome ("30 leads"), proof (numbers, testimonial style), or time/effort framing. |
| 3 | Check primary text | Avoids purely generic phrases like "discover the solution"; leans outcome- or proof-led. |

**Note:** This is a soft check. Copy may vary; the prompt steers toward Hormozi principles.

---

## Quick Smoke (All Phases)

1. "$50/day, leads, dental clinic" → Approve → see Starter badge, no blocking errors.
2. Approve draft → Creative batch with hooks/headlines/CTAs.
3. Verify hooks or headlines reference outcomes or proof where relevant.

---

## Rollback

If any phase fails, revert the corresponding commits. Phases are additive; each can be reverted independently.
