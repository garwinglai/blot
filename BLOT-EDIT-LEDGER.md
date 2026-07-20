# BLOT-EDIT-LEDGER

**Status:** In progress (started 2026-07-19)
**Owner:** Garwing
Extends [[BLOT-RESTRATEGIZE-ON-EDIT]]. `RESTRATEGIZE_ON_EDIT_ENABLED` is RETIRED — always on.

## Problem

Firing a Blot re-analysis turn on every manual strategic edit is too much. The user
wants edits to accumulate into a **ledger** and only reanalyze on demand.

## Behavior (decided)

- Manual edit (campaign setup OR ad set page) → save as normal, but do NOT fire a chat
  turn. Instead append the change to an **edit ledger**.
- The ledger renders as a **card IN THE CHAT** (a sticky element, not a message) that lists
  the accumulated edits with a count and grows as more edits land.
- Two buttons: **Re-review plan** and **Deny**.
  - Re-review → fires ONE Blot turn that re-analyzes ALL accumulated edits (reevaluate_plan
    reads the current plan = cumulative; the ledger list tells Blot what changed).
  - Deny → no turn.
- On either button the ledger clears and shows a confirmation ("Edits reanalyzed" /
  "Edits reanalysis denied"). The next manual edit starts a FRESH ledger.
- **Chat-direct edits are unchanged** — asking Blot to change something still proposes +
  re-analyzes immediately via propose_plan_edit.
- **Strategic edits only** enter the ledger. Cosmetic (tracking, identity, campaign name)
  are saved but not laddered.
- **Full tool coverage** — the AI must be able to READ and PROPOSE every editable field,
  including per-ad-set ones, so Re-review can act on anything the user can edit.

## Data model

`conversations.metadata.edit_ledger`:
```
{
  plan_id,
  status: "collecting" | "reanalyzed" | "denied",
  entries: [ { field, label, from, to } ],   // deduped by field
  updated_at,
}
```
- Dedupe by field: repeated edits to one field keep the ORIGINAL `from` (baseline before
  the first edit this session) and update `to`. If an edit returns a field to its baseline
  (`from === to`), drop the entry.
- A terminal status (reanalyzed/denied) resets to a fresh `collecting` ledger on the next edit.
- Persisted server-side (survives reload; atomic append avoids rapid-edit races).

## Slices

- **A — Ledger core (pure). ✅ SHIPPED.** `editLedger.js`: LEDGER_FIELDS registry, `mergeLedger`
  (dedupe by field, baseline preserve, drop net-zero), `clearLedger`. 7 tests.
- **B — PATCH append. ✅ SHIPPED.** Manual strategic edit (`editSource !== "chat"`) merges into
  `conversations.metadata.edit_ledger` and returns it; PATCH no longer fires the auto turn.
  Client (PlanBriefV5 + usePlan) dispatches `blot:ledger-updated`.
- **C — Ledger card in chat. ✅ SHIPPED.** `EditLedgerCard` above the composer, driven by
  `useChatOrchestration` state (seeded from conversation metadata, live via `blot:ledger-updated`).
  List + count + two buttons + terminal confirmation.
- **D — Re-review / Deny. ✅ SHIPPED.** Re-review dispatches `blot:auto-send` (hidden) seeded with
  the ledger list → reevaluate_plan turn, then clears to "reanalyzed". Deny clears to "denied".
  Clearing PATCHes `conversations.metadata.edit_ledger`; confirmation auto-hides after 3.5s.
- **E — Full AI tool coverage. ✅ SHIPPED.** `propose_plan_edit` gained an `ad_set_index` param +
  12 `adset_*` fields; `applyPlanEdit` routes them via `PER_AD_SET_TRANSFORMS` to the existing
  `buildAdSetXxxUpdate(pd, i, v)` transforms. Campaign gaps closed: `margin_percent` (new
  `buildMarginUpdate`), `bid_strategy`, `lead_conversion_location` (both existing transforms),
  `spend_cap_cents` (flat). Card renders per-ad-set rows as "Ad set N · <field>". +5 tests.
- **F — Ad set page wiring. ✅ SHIPPED.** `editLedger.js` gained `AD_SET_LEDGER_FIELDS` + an
  index-aware `mergeLedger` (keys `field#index`, read-as-display so net-zero dedupe still works).
  `hasStrategicEdit` detects ad-set-level changes. `PlanAdSetsTab.updatePlan` dispatches
  `blot:ledger-updated`. +3 tests.

## Status: COMPLETE

All six slices shipped. Manual edits (campaign setup + ad set page) accumulate in the chat
ledger; Re-review runs one grounded re-analysis over all of them; Blot can propose changes to
every editable field (campaign + per-ad-set). Flag `RESTRATEGIZE_ON_EDIT_ENABLED` RETIRED
2026-07-20 — this is the only path now. Full suite
3056 pass.

Follow-up (not blocking): a few object ad-set fields (interests/placements/etc.) compare via a
display string, so a same-shape swap (e.g. two interests of equal count) could be missed — tighten
to a content hash if it ever matters. bid_strategy via chat can't set a cap AMOUNT (downgrades to
no-cap) — add a paired amount field if needed.

## Key files

- `src/app/api/plans/[id]/route.js` — PATCH (append to ledger instead of firing turn).
- `src/lib/ads/business/editLedger.js` — ledger core (new).
- `src/lib/ads/business/restrategizeDiff.js` — hasStrategicEdit (already broadened).
- `src/components/features/platform/PersistentChatPanel/` — the ledger card.
- `src/lib/ai/shared/proposePlanEdit.js` + `applyPlanEdit.js` — AI tool coverage.
- `src/lib/ads/plan/adSetEditTransforms.js` — per-ad-set transforms to expose.
