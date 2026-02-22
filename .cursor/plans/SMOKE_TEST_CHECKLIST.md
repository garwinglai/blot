# Image Request Routing — Smoke Test Checklist

Run `npm run dev`, open `/home` chat, and verify each scenario.

## Direct path (improved prompt in chat, no approval card)

| # | Action | Expected |
|---|--------|----------|
| 1 | Upload image → "Remove the background" | Improved prompt appears in chat (blockquote). No approval card. |
| 2 | Upload image → "Erase the watermark" | Improved prompt in chat. Preservation instructions visible. |
| 3 | Upload image → "Change the headline to red" | Improved prompt in chat. Element-specific references. |
| 4 | Upload image → "Make it more minimalist" | Improved prompt in chat. |

## Approval path (approval card)

| # | Action | Expected |
|---|--------|----------|
| 5 | "Make me an ad for my coffee brand" (no image) | ImageRequestApprovalCard with prompt, copy, layout. |
| 6 | Upload image → "Add a headline and CTA to this" | Approval card (creative edit). |
| 7 | Upload image → "Place my product on a coffee shop table" | Approval card (scene placement = creative). |

## Revise draft

| # | Action | Expected |
|---|--------|----------|
| 8 | Get approval card from #5 or #6 → Reject → "Change the layout to bottom text" | Approval card with updated proposal (is_edit flow). |

## Error handling

| # | Action | Expected |
|---|--------|----------|
| 9 | "Remove the background" (no image attached) | Error: "No image provided. Please attach an image to edit." |
| 10 | Upload invalid/corrupt image → "Change the text to blue" | Graceful error (vision may fail; prompt improvement continues). |

---

**Build verified:** `npm run build` passes.
