# Phase 1 — Campaign Draft Engine: UI Test Checklist

Run `npm run dev`, open `/home` chat, and verify each scenario. Phase 1 adds structured campaign drafts with guardrails. No Meta publishing yet.

---

## Prerequisites

1. **Apply migration:** `npx supabase db push` (or run migration `20260219_create_campaign_drafts.sql`).
2. **Ensure dev server is running:** `npm run dev`.
3. **Be logged in** with a user that has a Brand Kit (optional but helps context).

---

## Test 1: Happy path — create draft and confirm

| # | Action | Expected |
|---|--------|----------|
| 1 | Type: "I have $100/day. Help me create a campaign to get leads for my dental clinic." | Blot responds with a campaign proposal. |
| 2 | Verify **CampaignDraftApprovalCard** shows: campaign name, objective, budget ($100/day), ad sets. | Clean minimal card with Approve / Reject. |
| 3 | Click **Approve**. | Card updates to "Done." |
| 4 | In Supabase: `SELECT * FROM campaign_drafts ORDER BY created_at DESC LIMIT 1` | One row with `status = 'confirm'`, `budget_total_cents = 10000`. |

---

## Test 2: Guardrail — budget too low

| # | Action | Expected |
|---|--------|----------|
| 1 | Type: "Create a leads campaign with $20/day." | Blot explains budget is too low (Meta requires ~$40/day for leads/conversions) and asks to increase. |
| 2 | No ApprovalCard appears. | Tool returns error; AI asks for clarification. |

---

## Test 3: Guardrail — too many ad sets for low budget

| # | Action | Expected |
|---|--------|----------|
| 1 | Type: "I want a campaign with $80/day, 5 ad sets for different audiences." | Blot explains that with $80/day, use at most 3 ad sets for stable learning. |
| 2 | No ApprovalCard (or AI adjusts and proposes 3 ad sets). | Guardrail blocks or AI self-corrects. |

---

## Test 4: Total budget — AI asks for duration

| # | Action | Expected |
|---|--------|----------|
| 1 | Type: "I have $350 total. Create a sales campaign for Leo Bed." | Blot asks "Over how many days?" (total needs duration to convert to daily). |
| 2 | Reply: "7 days" | Blot proposes draft with $350 total over 7 days (~$50/day). Card shows budget clearly. |

## Test 5: Missing info — AI asks first

| # | Action | Expected |
|---|--------|----------|
| 1 | Type: "Help me create a campaign." | Blot asks for budget, objective, and business type. Does NOT call the tool yet. |
| 2 | Reply: "$75/day for traffic, for my coffee shop." | Blot proposes a draft with approval card. |

---

## Test 6: Confirm and conversation metadata

| # | Action | Expected |
|---|--------|----------|
| 1 | Create a draft, approve it (from Test 1). | Success. |
| 2 | In Supabase: `SELECT metadata FROM conversations WHERE id = '<conv_id>'` | `metadata.campaign_draft_id` equals the confirmed draft id. |

---

## Test 7: Reject draft

| # | Action | Expected |
|---|--------|----------|
| 1 | Create a draft (e.g. "I have $60/day for leads, dental clinic"). | Approval card appears. |
| 2 | Click **Reject**. | Card disappears. Draft remains in DB with `status = 'review'` (not confirmed). |

---

## Quick smoke test (minimal)

1. "I have $100/day. Create a leads campaign for my clinic."
2. Approval card appears → Click Approve.
3. "Done." shown.
4. Check `campaign_drafts` table: 1 row, status = confirm.
