# BLOT — Ad Sets Page + Per-Ad-Set Destinations (Living Plan)

Living SoT for the ad-set settings surface and per-ad-set conversion locations.
Read fully before working in this area.

## Why

Meta attaches the conversion location at the **ad-set** level
(`optimization_goal` + `destination_type` + `promoted_object`), and the actual
target (Instant Form `lead_gen_form_id`, or a website link URL) rides on the
**ad's creative**. So a single Leads campaign can legitimately run one ad set on
an Instant Form and another on a website landing page. Blot can't express that
today because destination is a single **plan-level** field. This work moves
destination — and the rest of the editable ad-set settings — to per-ad-set.

Verified against Meta docs (marketing-api/guides/lead-ads/create): the form is
"not a property of the ad set or campaign level — it's exclusively defined
within the creative's call-to-action." Ad-set fields (`optimization_goal`,
`destination_type`, `promoted_object`) decide the *type*; the ad's creative
carries the *specific* form id / URL.

## Locked decisions (from the user)

1. **Full ad-set surface** — the Ad sets page exposes destination + audience/
   targeting + budget + schedule + optimization goal/event + bid strategy +
   placements (Advantage+ vs manual).
2. **Mixed destinations now** — build multi-ad-set with independent destinations
   end to end, including making the Creatives tab ad-set-aware so each ad
   inherits its ad set's destination (form vs URL).
3. **Audience per ad set** — targeting moves out of the Plan brief onto the Ad
   sets page (customer lists included). Matches Meta's model.
4. **No wizard steps — eager generation.** On plan creation Blot generates the
   plan, ad sets, AND creatives up front. The four surfaces (Brief / Ad sets /
   Creatives / Review) are free-navigation tabs, NOT gated steps. The bottom bar
   is a single **Review** button, disabled until plan + ad sets + creatives are
   all generated, then enabled. No "Build the ads" click, no makeshift step
   advancing.

## Non-negotiables carried in

- No schema changes — everything lives in `plan_data` JSONB (ad-set objects) and
  the existing `creative_cohort_drafts` rows.
- Human-in-the-loop before launch is unchanged — the single gate becomes Review
  → Launch to Meta.
- Consolidation philosophy preserved: Blot still **defaults to one consolidated
  ad set**. Splitting into multiple ad sets (with distinct destinations) is an
  opt-in action on the Ad sets page, not the default.
- Deterministic where it's math (budget splits, per-ad-set resolution); LLM only
  for strategy/creative.

## Architecture

### Data model (plan_data JSONB — no schema change)

Ad-set object (normalized across the 3 persisted shapes — flat `ad_sets[]`,
`campaigns[].ad_sets[]`, `audience.ad_sets[]`) gains/uses:

```
{
  id | index,                    // stable ref for creatives to point at
  name, role,
  conversion_location,           // "INSTANT_FORM" | "WEBSITE" (per ad set)
  optimization_goal,             // already present; now per-ad-set authoritative
  optimization_event,            // already present
  destination_type,              // already present ("ON_AD" | "WEBSITE")
  promoted_object,               // already present ({page_id} | {pixel_id,...})
  lead_form_id, lead_form_name,  // per ad set (INSTANT_FORM path)
  lead_form_spec,                // per ad set (editor draft)
  landing_url,                   // per ad set (WEBSITE path; else plan/product)
  targeting,                     // audience — now edited per ad set
  daily_budget | budget_split_pct,
  billing_event, bid_strategy, bid_amount,
  placements,                    // Advantage+ (auto) vs manual placement list
  start_time, end_time,
}
```

Creative (cohort_drafts) gains an **ad-set reference** (`ad_set_ref` — the ad
set's stable id/index) so each ad knows which ad set it belongs to and inherits
that ad set's destination.

Plan-level `lead_conversion_location`, `pixel_id`, `lead_form_id` stay as the
**default / single-ad-set** source, and per-ad-set values override. Migration is
lazy: an ad set with no `conversion_location` falls back to the plan-level value
(so existing plans keep working with zero backfill).

### Push (money path)

`resolveOptimization(planData, pixelId, pageId)` — today called ONCE and fanned
to all ad sets — becomes `resolveAdSetOptimization(planData, adSet, {pixelId,
pageId})` called **inside** the ad-set loop in `pushAdSetsAndAds`. It reads the
ad set's own `conversion_location` (falling back to plan-level). `leadFormId` and
the ad link URL are resolved per ad set from the ad set (and its ads). The Meta
write layer already accepts every per-ad-set field (`createAdSet`), so this is a
resolution refactor, not a Meta-API change.

Invariant: a single-ad-set plan must produce byte-identical Meta output to today
(regression tests pin this).

### Eager generation

On plan persist/approve, an orchestrator chains: build ad sets from the plan
structure → generate creatives for each ad set (respecting each ad set's
destination). Runs automatically; progress is surfaced on the tabs and in the
Review button state. Plan/ad-set edits mark affected creatives **stale** and
offer regenerate — they do NOT silently re-burn generation credits.

### Edit → creative regen: blast-radius classifier + explicit consent

After eager generation, editing the plan or an ad set may or may not invalidate
the existing creatives. Blot decides **whether** a regen is actually warranted
(deterministic rulebook — the mapping is knowable), and when it is, it
**recommends + asks for explicit consent** before touching creatives. It never
auto-regenerates and never auto-discards. The user makes the call: keep the
creatives, or regenerate.

`classifyCreativeImpact(edit)` → `{ impact, delta?, reason }`:

| Edit | impact | Behavior |
|---|---|---|
| Objective change (Sales↔Leads↔…) | `content` | CTA + whole framing shift → recommend regen; consent (Keep / Regenerate) |
| Offer / discount / incentive change | `content` | Offer is baked into image + copy → recommend regen; consent |
| Product change | `content` | Recommend regen; consent |
| Destination change (form ↔ website) | `content` (copy/CTA) | CTA + link change; image usually reusable → recommend copy/CTA refresh; consent (may keep image) |
| Ad-count change, or budget change that moves recommended count | `count_delta` | Add/subtract N creative slots → recommend the delta; consent before add/remove |
| Audience / targeting change | `none` | Targeting isn't the creative. No forced regen; Blot may *suggest* a copy refresh if the audience shifts hard |
| Placement change (Advantage+ ↔ manual) | `none` | Same creative, different surfaces → no regen |
| Budget control (CBO↔ABO), bid strategy/amount, schedule, ad-set name | `none` | No regen |
| Landing-URL edit (same destination) | `none` | Link field only → no regen |

- `none` → apply silently.
- `count_delta` / `content` → Blot surfaces the recommendation + a Choices/Approval
  consent card (chat-primary). Explicit user decision required; default is to
  KEEP unless the user chooses regenerate. The classifier is deterministic; the
  LLM only phrases the recommendation. Aligns with human-in-the-loop +
  no-hard-blocks (surface, user decides).

### UI

- Bottom bar: replace the step-dot wizard (`WizardFooter`) progression with free
  tab navigation + one primary **Review** button (enabled when
  `planComplete && adSetsReady && creativesReady`). Review page keeps **Launch
  to Meta**.
- `AdSetsTab`: one card per ad set with the full editable surface; add / remove /
  split ad sets; per-ad-set destination toggle (Instant Form ↔ Website).
- `CreativesTab`: ads grouped under their ad set; the destination field follows
  the ad set — the Instant Form editor (already built) for form ad sets, the
  landing-URL field for website ad sets.
- Review: per-ad-set breakdown incl. destination; launch checks run per ad set
  (form present for form ad sets, pixel for website ad sets).

## Phases

- **P0 — Data model + accessors** (no UI): normalized ad-set list accessor,
  per-ad-set destination/form/url/targeting/budget/bid/placement getters+setters,
  creative→ad-set link, lazy plan-level fallback. Tests.
- **P1 — Push per-ad-set**: `resolveAdSetOptimization` inside the loop;
  per-ad-set form/url attach; single-ad-set regression pinned.
- **P2 — Eager generation + tabs**: auto-generate ad sets + creatives on plan
  time; wizard → free-nav tabs + single gated Review button; progress states.
  Includes `classifyCreativeImpact` (blast-radius classifier) + the regen consent
  card — edits classify impact, and only `count_delta`/`content` prompt the user.
- **P3 — Ad sets page**: full editable surface, add/split, audience per ad set.
- **P4 — Creatives tab ad-set-aware**: grouping + destination-follows-ad-set;
  mixed destinations end to end.
- **P5 — Review + per-ad-set launch checks**.
- **P6 (LAST — DISCUSS FIRST) — Blot decides the destination structure.** Deferred
  by the user to the FINAL step: surface it for a conversation before building.
  Today Blot decides ad-set COUNT (structure_approach, math-clamped) + the single
  destination (recommend → user confirms), but there's NO structural pattern for
  a deliberate form+website MIX (leads only makes a 2nd ad set for retention,
  which rarely fires). User decision (locked): Blot WEIGHS strategy and
  decides/proposes the structure incl. whether to mix; destination KEEPS its
  explicit-confirm gate. Build = 4 bricks: (1) buildLeadsPlan/buildAdSet stamp
  destination per ad set + a new "destination-split" pattern; (2) add per-ad-set
  destination to StrategyChoiceSchema (`.strict()` forbids it today); (3) prompt
  teaching when a mix beats a single destination; (4) consent on the
  destination(s). Strategy-core change — do it deliberately, not rushed.

## Open risks / watch items

- **Creative-model coupling** is the hard part — ads must map to ad sets so the
  right form/URL attaches. This is where correctness bugs will hide; verify at
  push with mixed-destination fixtures.
- **Eager-gen cost** — generating creatives at plan time burns credits before
  the user tweaks. Mitigation: generate once; edits mark stale + offer
  regenerate, never auto-reburn.
- **Multi-shape ad-set storage** — 3 concurrent shapes in plan_data. The
  normalized accessor must read/write all three or we get drift.
- **Consolidation default** — must stay one ad set unless the user splits, or we
  regress the 2026 structure verdict.
- **Launch checks** — pixel gate must become per-ad-set (only website ad sets
  need a pixel; only form ad sets need a form).
