# 5-Layer Architecture — UI Walkthrough Test

End-to-end manual test for Phases A–E. Use this to verify the full campaign flow.

---

## Prerequisites

- [ ] Dev server running (`npm run dev`)
- [ ] Logged in to Blot
- [ ] Brand kit set up (business profile + branding)
- [ ] Meta ad account connected (optional for full flow; some steps work without it)

---

## Test Flow Overview

```
1. Start conversation
2. Request campaign → CampaignDraftApprovalCard (Phase A/B)
3. Approve draft → CreativeBatchApprovalCard (Phase C)
4. Approve creative → FinalReviewCard (Phase D)
5. Save as Draft or Go Live → Submit stub (Phase D/E)
```

---

## Stage 1: Start & Request Campaign

### What to do
1. Open the home chat.
2. Send: **"I want to run a $50/day sales campaign for my product launch"**

### What to expect
- Blot responds with a short acknowledgment.
- An **approval card** appears below the message: **CampaignDraftApprovalCard**
- You should see:
  - **Campaign name** (e.g. product launch, current month)
  - **Goal** (Sales)
  - **Budget** (e.g. $50/day)
  - **Tier badge** (e.g. "Starter" for $30–100/day)
  - **Reasoning** — a short explanation (e.g. "At $50/day (tier_1), recommend up to 2 ad set(s). Broad targeting lets Meta find your best converters.")
  - **Audiences** — at least one ad set, likely "Broad — Let the platform find your best customers"
  - **Reject** and **Approve** buttons

### Phase checks
- **Phase A:** Business profile built from brand kit (no visible change, used internally)
- **Phase B:** Strategy reasoning visible in card
- **Phase E:** Reasoning block is shown

---

## Stage 2: Approve Campaign Draft

### What to do
1. Click **Approve** on the campaign draft card.

### What to expect
- Card shows a loading state: **"Generating creative batch..."**
- After a few seconds, the card updates and shows **CreativeBatchApprovalCard** in place:
  - **Creative batch** header
  - **Angle badge** (e.g. "Benefit-Led", "Promo / Offer")
  - **Awareness badge** (e.g. "Most Aware") — Phase C
  - **Creative type badges** (e.g. "UGC", "Testimonial") if present — Phase C
  - **Persona** (e.g. "busy professionals seeking convenience")
  - **Hooks** — 2–6 attention-grabbing lines
  - **Headlines** — 2–6 Meta-style headlines (~40 chars)
  - **Primary text** — 1–4 body copy options
  **CTAs** — 1–5 call-to-action options
  - **Direction** — creative direction notes (if any)
  - **Brand alignment** — percentage (if present)
  - **Reject** and **Approve** buttons

### Phase checks
- **Phase C:** Awareness level and creative types appear as badges.
- **Phase E:** If Blot provided a custom reason, it appears above the creative list.

---

## Stage 3: Approve Creative Batch

### What to do
1. Click **Approve** on the creative batch card.

### What to expect
- Card is replaced by **FinalReviewCard**:
  - **Final review** header
  - **Reason** (e.g. "Review and submit as draft or go live.")
  - **Campaign name + budget** (e.g. "Product Launch — $50/day")
  - **Creative angle** (e.g. "Creative: Benefit-Led")
  - **Save as Draft** — saves draft without publishing
  - **Go Live** — stub; shows "Go live not yet implemented — draft saved."
  - **Cancel** — closes the card

### Phase checks
- **Phase D:** FinalReviewCard appears after creative approval.
- **Phase E:** Reasoning shown.

---

## Stage 4: Submit (Draft or Live)

### What to do
1. Click **Save as Draft** or **Go Live**.

### What to expect
- Buttons show loading state briefly.
- Card changes to a success state: **"Draft saved."** (or the stub message for Go Live).
- Conversation remains open; you can send another message.

### Phase checks
- **Phase D:** Submit API stub returns success.

---

## Bonus Tests

### Sensitive niche (Phase E)
If your brand kit has **industry** or **industry_category** containing "politics", "health", "finance", or "legal":
- The system prompt includes a Meta policy warning.
- Blot may mention stricter policies when you propose a campaign in that niche.

### Low budget (<$30/day)
- Send: **"$20/day lead gen campaign"**
- Expect: 1 ad set, "Broad" only, possibly a $40/day recommendation in the reasoning.

### Total budget (ask for duration)
- Send: **"$500 total campaign for conversions"**
- Blot should ask: **"Over how many days?"**
- Reply: **"14 days"**
- Expect: Draft with ~$36/day, tier_1, 1–2 ad sets.

### Regenerate creatives
- After approving a draft, send: **"Try different creatives"** or **"Regenerate with a different angle"**
- Blot uses `campaign_draft_id` from conversation metadata to call `propose_creative_batch`.
- A new CreativeBatchApprovalCard should appear.

---

## Quick Checklist

| Stage          | Card                 | Key things to verify                          |
|----------------|----------------------|-----------------------------------------------|
| Request campaign | CampaignDraftApprovalCard | Strategy reasoning, tier badge, audiences     |
| Approve draft  | CreativeBatchApprovalCard | Hooks, headlines, CTAs, awareness badge       |
| Approve creative | FinalReviewCard     | Draft/Live buttons, campaign + creative summary |
| Submit         | Success state       | "Draft saved." or stub message                |

---

## Troubleshooting

- **No approval card:** Check that you're in the home chat (not campaign-specific). Ensure `useTools` is true (system prompt overridden).
- **Creative batch fails:** Verify campaign draft status is `confirm`. Check `creative_experiments` table for errors.
- **Final review doesn’t appear:** Confirm `creative-batch/approve` returns `final_review_pending`. Check browser network tab.
- **Sensitive niche warning missing:** Ensure `industry` or `industry_category` in brand kit includes a sensitive keyword (e.g. "health", "finance").
