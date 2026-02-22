# Phase 4 — Structured Tool Overrides: UI Test Checklist

Run `npm run dev`, open `/home` chat, and verify each scenario. Phase 4 enables instant updates when the model passes structured args (`layout_id`, `dimensions`, `copy_updates`, `objective`) in the tool call.

**Success signal:** Response feels faster (skips second LLM) and approval card shows the requested change immediately.

---

## Prerequisite

| # | Action | Expected |
|---|--------|----------|
| 0 | "Create an ad for my coffee brand" (or similar) | Approval card appears with prompt, copy, layout, dimensions. |

---

## Copy overrides (`copy_updates`)

| # | Action | Expected |
|---|--------|----------|
| 1 | With approval card from #0, click "Ask for changes" (or Reject) | Card disappears, draft saved. |
| 2 | Type "change headline to Save 20% Today" | Response is fast. New approval card shows headline "Save 20% Today". |
| 3 | With new card, type "make the CTA say Shop Now" | Response is fast. Approval card shows CTA "Shop Now". |
| 4 | Type "update the subhead to Limited time offer" | Response is fast. Approval card shows updated subhead. |

---

## Dimensions override (`dimensions`)

| # | Action | Expected |
|---|--------|----------|
| 5 | With approval card, type "make it 4:5" | Response is fast. Approval card shows 4:5 ratio; layout options filtered to 4:5. |
| 6 | Type "change to 9:16" | Response is fast. Approval card shows story aspect. |

---

## Layout override (`layout_id`)

| # | Action | Expected |
|---|--------|----------|
| 7 | With approval card, type "use layout with text on bottom" or "use bottom text top image" | Response is fast. Approval card wireframe shows bottom text / top image layout. |
| 8 | Type "switch to sq_bottomText_topImage" (if model knows template ids) | Response is fast. Layout updates. |

---

## Objective override (`objective`)

| # | Action | Expected |
|---|--------|----------|
| 9 | With approval card, type "set objective to conversions" | Response is fast. Approval card shows Objective: Conversions. |

---

## Fallback: no structured args (LLM path)

| # | Action | Expected |
|---|--------|----------|
| 10 | Type "make it more vibrant and use warmer colors" | Uses full LLM path (fillImageRequest). Slower but correct. Approval card reflects the creative changes. |

---

## Combined overrides

| # | Action | Expected |
|---|--------|----------|
| 11 | Type "make it 4:5, change headline to Summer Sale, use layout with text on bottom" | Model may pass layout_id, dimensions, copy_updates. Response is fast. Card shows all three changes. |

---

**Note:** The model does not always pass structured args. If it doesn't, the request falls through to the full `fillImageRequest` LLM path and will still work correctly, just slower. Tests 2–9 verify that when the model does pass args, we get instant updates.
