# BLOT-GEO-INTELLIGENCE-PLAN

Make geographic targeting a **Blot decision** grounded in business context, replacing today's silent pass-through of a saved Brand Kit default. Blot recommends and selects the region every campaign; the only thing it asks for is an address, and only when it decides local.

## North star

Three-layer, same as the rest of the pipeline: **facts → Blot decides → faithful translator → HITL**.

- **Facts:** industry, product type/price, whether a geocoded address exists (+ its city/country). No saved geo default.
- **Blot decides:** local vs regional vs national vs international, and the radius when local — surfaced in the plan wrap-up in Blot's own words.
- **Translator (deterministic):** turns Blot's decision + the server-resolved address into the Meta `geo_locations` shape, clamps radius, resolves state→region keys (already built).
- **HITL:** the user confirms/edits on the plan card; for local, an inline Address card is the confirm+edit surface.

## The data-model change (the unlock)

- **Onboarding:** keep the optional address field. Unchanged.
- **Brand Kit:** drop the "Where your ads run" region picker. Keep **only the address** (with lat/lng/place_id). Stop writing `business_profiles.campaign_defaults.geo`.
- **Why:** the address is durable business *data*; the region + radius are per-campaign *judgment*. A static saved default is exactly what short-circuits Blot's intelligence today (Blot's prose says "go local 10 mi" while the plan applies whatever's saved, or US). Removing it forces Blot's decision to become the plan's geo, and dissolves the "empty default" bug entirely.

This intentionally **inverts** the prior design choice that kept geo out of the plan tool schema ("geo is not an LLM decision"). Under the new model it is one, so it must enter the plan as a structured decision.

## Meta alignment

Today's four scopes (local radius / nationwide / states / countries) are all valid Meta targeting and our push wires the three needed fields — `custom_locations`, `regions` (with live state-code→region-key resolution in `resolveRegionKeys.js`), `countries`. Decision taxonomy Blot uses:

- **Local** — `custom_locations` (lat/lng + radius around the address); city+radius fallback later.
- **Regional** — `regions` (states).
- **National** — `countries: [country]`.
- **International** — `countries: [...]`.

Deferred but noted: `location_types` (home vs recent) is the highest-value future lever — a neighborhood shop wants people who *live* there; a business near an airport/stadium wants *recent*. Cheap to add, real strategic edge. Phase 5.

Source: [Meta Basic Targeting](https://developers.facebook.com/docs/marketing-api/audiences/reference/basic-targeting/).

## The decide-or-ask flow

- **Online/national** → Blot picks scope + country from context. Never asks. States choice + one-line why in the wrap-up; editable on the card.
- **Local, address on file** → Blot recommends address + radius directly.
- **Local, no address** → the only ask. Blot emits the **Address card** (below).
- **Ambiguous scope** (ships *and* has a storefront) → one clarifying question. Otherwise Blot decides.

## The Address card (inline) — includes the confirm + save-as-default addition

A tool Blot can emit (e.g. `request_business_address`) rendered as an inline chat card with the Places autocomplete widget (client-side geocode → lat/lng, so no raw address flows through the model).

Behavior (model: **one-off + opt-in save**, confirmed):

1. **No address on file** → empty widget for entry.
2. **Address already on file** → still show the card, **pre-filled** with the Brand Kit address, asking the user to confirm it's the right place for this campaign. The field is **editable** — the user can change it.
3. **The confirmed address always targets THIS campaign** — it rides on the conversation as campaign-scoped geo context, independent of the durable Brand Kit save.
4. **"Save to my Brand Kit" checkbox (default on)** → additionally persists the address to `business_profiles` for reuse. Unchecking = use once without overwriting their saved business address (e.g. a pop-up in another city). Editing + checked re-saves.
5. On submit → carry the address to Blot (campaign-scoped) + optionally persist to Brand Kit → Blot recommends the radius → continues the plan.

Round-trip mechanics: the card sends a follow-up user message with structured `extraBody` (the geocoded address + `save_to_brand_kit` flag) — coordinates ride on `extraBody`, never through the model's tool JSON. The stream route stashes the campaign address on the conversation (and persists to Brand Kit when the flag is set); `proposeCampaignPlan` reads that per-conversation address override first, then the Brand Kit address, when resolving a local radius. Keeps the radius as Blot's call while giving the user full control of the address and whether it's durable.

## Prompting — do it right, not a bandage

The geo prompt block ([buildSimplePrompt.js:50-55](src/lib/ai/agents/blot/simple/buildSimplePrompt.js) + lean variant in `planningLean.js`) is already good prose guidance (non-templated, analyst voice). We **update its premise, not its style**:

- Old: "geo comes from the saved default; don't take addresses in chat; if unset, send them to Brand Kit and come back."
- New: "you decide the geo for this campaign from business context; the plan applies your decision; local + address on file → recommend a radius; local + no address → ask via the address card; state your choice + one-line rationale in the wrap-up so the user confirms or edits."

Rules: no "print Region: X, Radius: Y" template — the decision flows through the **tool input** (structured), the **prose stays natural**. Prompt edits grounded in Anthropic prompt-engineering guidance (via the `claude-api` skill) so the block reads as decision criteria, not output formatting. Aligns with [feedback_chat_voice_analyst] (bloat came from hard templates).

## Consent point

The pre-emit plan wrap-up (the prompt's "show your thinking" line already routes geo-surfacing there). Blot states where the ads run and why as part of the natural summary; the plan card's region line is the edit surface.

## Surface area / phases

1. **Geo as a plan decision (foundation, additive/non-breaking).** Add geo decision fields to `campaignPlanInputSchema`; generalize `translateSavedGeoIntent` → build Meta geo from a decision + server-resolved Brand Kit address; keep saved-default read as a fallback until the prompt passes geo. `proposeCampaignPlan.js`.
2. **Prompt rewrite.** Invert the GEO block premise (full + lean). `buildSimplePrompt.js`, `planningLean.js`.
3. **Brand Kit → address-only.** Reduce `AdRegionField` to the address field; stop writing `campaign_defaults.geo`; update context assembly ([chat/stream/route.js:389](src/app/api/chat/stream/route.js)) to surface `has_address` + city + industry instead of "Saved ad region."
4. **Address card.** New tool + component (reuse `AddressAutocomplete`): pre-fill+confirm+edit, radius recommendation, "save as default" back to Brand Kit, resume loop.
5. **Optional.** `location_types` (home/recent) lever; city-radius fallback.
6. **Verify.** Build + lint + end-to-end trace of the campaign path.

## Edge cases / failure modes

- **Geocode fails** (no lat/lng) → can't do radius; re-ask or fall back to city/region; never silently ship nationwide.
- **Misclassification** (local flagged national or vice-versa) → HITL card is editable; product-type/price tempers it.
- **Existing users with a saved `campaign_defaults.geo`** → Phase 1 keeps reading it as a fallback so nothing breaks mid-migration; Phase 3 removes the write path. Transitional state is no worse than today.
- **Non-US address** → radius in km; `countries` for international. Intent shape already supports `unit`.
- **Multi-location business** → out of scope v1 (single-address radius). Note it, don't fake it.
- **SAC housing/employment** min-radius rule is documented but not enforced today — out of scope here, flagged.

## Non-negotiables respected

HITL (user confirms/edits, no autonomous geo mutation) · deterministic translator for the Meta shape · no schema/DB migration (address columns + campaign_defaults already exist; we stop writing one JSONB key) · extend existing patterns (translator, tool façade, AddressAutocomplete, voice blocks).
