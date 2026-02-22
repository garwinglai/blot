# Phase 2 — Creative & Strategy Engine: UI Test Checklist

Run `npm run dev`, open `/home` chat, and verify each scenario. Phase 2 adds AI-generated creative batches (hooks, headlines, copy, CTAs) after campaign draft confirmation. No Meta publishing yet.

---

## Prerequisites

1. **Apply migrations:** `npx supabase db push` (or run migrations in order:
   - `20260219_create_campaign_drafts.sql`
   - `20260219_create_creative_experiments.sql`)
2. **Ensure dev server is running:** `npm run dev`.
3. **Be logged in** with a user that has a Brand Kit (recommended for better creative output).

---

## Test 1: Happy path — draft → approve → creative batch auto-shows → approve

| # | Action | Expected |
|---|--------|----------|
| 1 | Type: "I have $100/day. Help me create a campaign to get leads for my dental clinic." | Blot proposes a campaign draft. |
| 2 | **CampaignDraftApprovalCard** appears. Click **Approve**. | Draft confirms; **CreativeBatchApprovalCard** appears automatically (no need to type anything). Shows hooks, headlines, primary text, CTAs, angle name. |
| 3 | Click **Approve** on the creative batch card. | Card shows "Done. Creative batch approved." |
| 4 | In Supabase: `SELECT * FROM creative_experiments ORDER BY created_at DESC LIMIT 1` | One row with `status = 'approved'`, `draft_id` matches confirmed draft, `hooks`, `headlines`, `primary_text`, `ctas` populated. |

---

## Test 2: Creative batch auto-triggers on approve (no user prompt)

| # | Action | Expected |
|---|--------|----------|
| 1 | Create a draft (e.g. "I have $60/day for leads, dental clinic"). | Approval card for campaign draft appears. |
| 2 | Click **Approve** on the campaign draft. | Creative batch is generated automatically; CreativeBatchApprovalCard appears immediately (no typing "generate creatives" required). |

---

## Test 3: CreativeBatchApprovalCard content

| # | Action | Expected |
|---|--------|----------|
| 1 | Complete Test 1 through step 3 (creative batch proposed). | Card shows: angle badge (e.g. "Benefit-Led"), persona (if inferred), Hooks list, Headlines list, Primary text list, CTAs list, optional creative direction notes, brand alignment %. |
| 2 | Hooks and headlines are Meta-compliant lengths. | Hooks ≤125 chars, headlines ≤40 chars (or close). Copy feels on-brand. |
| 3 | Card has Approve / Reject buttons. | Same UX as CampaignDraftApprovalCard. |

---

## Test 4: Reject (campaign draft or creative batch)

| # | Action | Expected |
|---|--------|----------|
| 1 | Create draft (or approve draft then see creative batch). | Approval card appears. |
| 2 | Click **Reject**. | Card disappears. User message "No thanks, I'll pass on this." is sent; AI acknowledges and asks what else Blot can help with. |
| 3 | For creative batch: In Supabase `SELECT status FROM creative_experiments ORDER BY created_at DESC LIMIT 1` | `status = 'proposed'` (not approved). |

---

## Test 5: Regenerate creatives via chat (optional)

| # | Action | Expected |
|---|--------|----------|
| 1 | Complete Test 1 steps 1–3 (draft approved, creative batch approved). | — |
| 2 | Type: "Try different creatives" or "Regenerate with a different angle". | Blot can call propose_creative_batch with campaign_draft_id from metadata; new CreativeBatchApprovalCard appears. |

---

## Test 6: Brand Kit influence

| # | Action | Expected |
|---|--------|----------|
| 1 | Ensure Brand Kit has: business name, voice, value props, words to avoid. | — |
| 2 | Create draft, approve, generate creatives. | Generated copy references or aligns with brand (e.g. uses business name, avoids words_to_avoid, fits voice). |
| 3 | Check brand_tone_score in approval card or DB. | Score 0–1; higher when brand context is strong. |

---

## Test 7: Angle selection

| # | Action | Expected |
|---|--------|----------|
| 1 | Create a leads campaign for a product. Approve draft. "Generate creatives". | AI picks an angle (e.g. benefit, social_proof, curiosity). |
| 2 | Angle name badge visible in CreativeBatchApprovalCard. | e.g. "Benefit-Led", "Social Proof", "Curiosity / Question". |
| 3 | Copy style matches angle. | e.g. Benefit-Led → benefit-focused headlines; Social Proof → trust/numbers. |

---

## Quick smoke test (minimal)

1. "I have $100/day. Create a leads campaign for my clinic."
2. Campaign draft card appears → Click Approve.
3. Creative batch card appears automatically with hooks, headlines, CTAs → Click Approve.
4. Check `creative_experiments`: 1 row, status = approved.

---

## Edge cases (optional)

- **No Brand Kit:** Creative batch still generates; brand_tone_score may be null or lower.
- **Multiple creatives in same conversation:** Each propose_creative_batch creates a new creative_experiments row; approval updates only the relevant one.
- **Draft from different conversation:** propose_creative_batch requires draft_id; if user references an old draft, AI would need to fetch or user provides context.
