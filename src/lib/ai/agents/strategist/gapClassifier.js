/**
 * Gap classifier — computes HARD / SOFT / INFORMATIONAL gaps from a
 * working_draft. Drives the strategist's "what to ask vs proceed" decision.
 *
 *   HARD = must be filled before emit. Strategist asks one-at-a-time.
 *   SOFT = default cascade exists; cascade silent. Surface on review card
 *          with source label so user can override.
 *   INFO = Blot decides; user adjusts on review.
 *
 * AOV and margin are HARD when context is empty — their cascade is truncated
 * (no industry-prior fallback) so a null effective value means user input is
 * required. Sensitive economics never silently filled with industry guesses.
 */

import {
  effectiveAov,
  effectiveMargin,
  effectiveBudget,
  effectiveSchedule,
  effectivePixelId,
  effectiveProductId,
  effectiveSubNiche,
  chosenProduct,
  VALID_PRODUCT_TYPES,
} from "./resolvers";
import { getIndustryByLabel } from "@/playbooks/industriesMeta";
import { classifyAudienceState, canSeedAudience, canUseRetention } from "@/lib/audiences/state";
import { isLeadGenMode, effectiveLeadValueCents } from "./campaignMode";
import { isAdaptiveStrategistEnabled } from "./adaptiveStrategist/flag";

/**
 * @typedef {Object} Gap
 * @property {string} field
 * @property {"HARD" | "SOFT" | "INFO"} tier
 * @property {string} reason
 */

/**
 * @param {Object} draft — working_draft
 * @param {Object} [contextSnapshot] — fresh-loaded context (preferred over
 *   draft.context_snapshot, which can drift across persistence). Falls back
 *   to draft.context_snapshot when omitted (legacy callers / tests).
 * @returns {{ hard: Gap[], soft: Gap[], info: Gap[], all: Gap[] }}
 */
export function classifyGaps(draft, contextSnapshot) {
  const cs = contextSnapshot || draft?.context_snapshot || null;
  const gaps = [];

  // Gap order matters — the strategist surfaces ONE gap per turn, picking from
  // the top of [GAPS]. The order encodes priority:
  //
  //   1. product_id            — you can't reason about anything without it
  //   2. AOV / margin / type   — product economics; foundation for break-even
  //   3. budget / schedule     — math depends on having economics first
  //   4. pixel / geo / niche   — targeting + compliance
  //
  // Bug we're fixing: budget used to appear BEFORE product economics, so when
  // a user picked a product without AOV, the LLM saw budget as the next gap
  // and went straight there. The pricing card never surfaced. Reordering puts
  // product economics immediately after product_id pick, which is the natural
  // user flow ("I picked a product, now I confirm what it costs").

  // Lead-gen businesses have no product to advertise — the conversion's value
  // is lead economics (deal value × close rate), not a product's AOV. Branch the
  // economics gaps accordingly (mode is inferred from the absence of products;
  // Blot confirms it conversationally). Product pick + product_type wall are
  // skipped; lead value + margin become the HARD economics gaps instead.
  //
  // Gated on the flag: the deterministic articulation is SALES-locked, so the
  // lead-gen path only makes sense when the Adaptive Strategist (which builds
  // LEADS) is enabled. Flag OFF → product path, unchanged (a no-products
  // business stays on the product gap, exactly as before this feature).
  const leadGen = isAdaptiveStrategistEnabled() && isLeadGenMode(draft, cs);
  if (leadGen) {
    if (effectiveLeadValueCents(draft) == null) {
      gaps.push({
        field: "lead_value",
        tier: "HARD",
        reason: "Need what a closed lead is worth (average deal value times your close rate) to size the budget and target a cost per lead.",
      });
    }
    if (draft?.user_inputs?.margin_override_pct == null) {
      gaps.push({
        field: "margin_pct",
        tier: "HARD",
        reason: "Need your gross margin on a closed lead to know what you can afford to pay per lead.",
      });
    }
  } else {
  if (effectiveProductId(draft).value == null) {
    gaps.push({ field: "product_id", tier: "HARD", reason: "User must pick which product to advertise" });
  }

  // Product-level economics: the pricing card surfaces when ANY of these
  // five product fields are missing on the chosen product:
  //   - aov_cents      (optional on submit, but if absent the card surfaces
  //                     once to give the user the chance to add it)
  //   - price_cents    (required)
  //   - margin_pct     (required)
  //   - product_url    (required — Meta needs an ad destination)
  //   - product_type   (required — gates v5 path eligibility)
  //
  // Five fields, one card. Each missing field generates its own gap entry
  // so the [GAPS] block + reason tells the LLM exactly what's missing,
  // but they all map to the same `product_pricing` card_type — the user
  // sees + fills the missing fields in one place.
  //
  // The AOV gate closes when EITHER aov_cents > 0 lives on the product
  // OR the user has acked the pricing card in THIS conversation (per-
  // conversation flag on working_draft.user_inputs.aov_acked_for_product).
  // We deliberately don't write price as AOV when the user blanks it —
  // that would pollute the products row. The resolver cascade falls back
  // to price_cents at read time so break-even math works without needing
  // AOV persisted.
  //
  // Why per-conversation rather than per-product: a permanent product-row
  // timestamp would close the gate forever after the first test submit,
  // meaning fresh conversations using the same product would never see the
  // AOV card again — even though break-even math materially changes when
  // real AOV (vs price fallback) lands.
  //
  // Skip the product-level check entirely until product_id is picked; that
  // gap fires above and gates everything downstream.
  const productId = effectiveProductId(draft).value;
  if (productId != null) {
    const product = chosenProduct(draft, cs);
    const hasUserOverride = draft?.user_inputs?.aov_override_cents != null;
    const productHasAov = product?.aov_cents != null && product.aov_cents > 0;
    // Per-conversation per-product ack: stamped on every product_pricing
    // submit for this product_id in this working_draft. A fresh
    // conversation has no ack, so the card surfaces again — which is what
    // we want, because break-even math is sensitive to real AOV vs the
    // price fallback.
    const aovAcksMap = draft?.user_inputs?.aov_acked_for_product;
    const userAckedAovCard =
      aovAcksMap != null && aovAcksMap[String(productId)] != null;
    const productHasPrice = product?.price_cents != null && product.price_cents > 0;
    const hasMarginOverride = draft?.user_inputs?.margin_override_pct != null;
    const productHasMargin = product && product.margin_pct != null && product.margin_pct > 0;
    const productHasUrl = typeof product?.landing_page_url === "string"
      && product.landing_page_url.trim().length > 0;
    const productType = product?.product_type;
    const hasValidType = typeof productType === "string" && VALID_PRODUCT_TYPES.has(productType);

    // AOV — optional. Card surfaces once per conversation to give the user
    // a chance to enter bundle-aware AOV; if they submit blank, the per-
    // conversation aov_acked_for_product flag closes the gate (we don't
    // write price as AOV — that would pollute the row). Resolver falls
    // back to price_cents at read time.
    if (!hasUserOverride && !productHasAov && !userAckedAovCard) {
      gaps.push({
        field: "aov_cents",
        tier: "HARD",
        reason: "Need the average order value for this product to size the budget accurately.",
      });
    }

    // Price — required.
    if (!productHasPrice) {
      gaps.push({
        field: "price_cents",
        tier: "HARD",
        reason: "Need the price of this product.",
      });
    }

    // Margin — required.
    if (!hasMarginOverride && !productHasMargin) {
      gaps.push({
        field: "margin_pct",
        tier: "HARD",
        reason: "Need the profit margin on this product to know what you can afford to spend per sale.",
      });
    }

    // Product URL — required as the ad destination.
    if (!productHasUrl) {
      gaps.push({
        field: "product_url",
        tier: "HARD",
        reason: "Need the product page URL so Meta has somewhere to send traffic.",
      });
    }

    // Product type — required for v5 path eligibility (only
    // physical_product + digital_product launch through the live SALES path;
    // service / subscription hit a "coming soon" wall at emit). Shopify
    // imports often arrive with type=null (or free-text that normalizes to
    // null) — this catches that case.
    if (product && !hasValidType) {
      gaps.push({
        field: "product_type",
        tier: "HARD",
        reason: "Need to know if this is a physical, digital, service, or subscription product.",
      });
    }
  } else {
    // Defensive: if product_id is missing AND nothing in cascade yields a
    // value, surface the gap so we don't silently proceed with industry priors.
    if (effectiveAov(draft, cs).value == null) {
      gaps.push({ field: "aov_cents", tier: "HARD", reason: "No AOV anchor; pick a product first" });
    }
    if (effectiveMargin(draft, cs).value == null) {
      gaps.push({ field: "margin_pct", tier: "HARD", reason: "No margin anchor; pick a product first" });
    }
  }
  } // end product-mode economics branch

  // ── Intent-dimension gaps — SOFT, non-blocking ──
  // Geo + audience used to be HARD gates that marched the user through cards
  // before budget. They're now SOFT: the budget recommendation defaults them
  // (geo=US-national, audience=cold prospecting) so Blot can recommend without
  // first asking. They surface as nudges — "set a default to sharpen the plan"
  // — and the user can edit them in the plan document. The plan builders apply
  // the same defaults at draft time (buildTargeting → US, audience_type → cold).

  // Geo: SOFT. Defaults to US-national. The nudge matters for local-service
  // businesses (lawyer in Brooklyn, plumber in Phoenix) where national is the
  // wrong default — but it never blocks drafting.
  const userPickedGeo = draft?.user_inputs?.geo_intent != null;
  if (!userPickedGeo) {
    gaps.push({
      field: "geo",
      tier: "SOFT",
      reason: "Geo defaults to US-national. Set a region (local-radius, regional, or specific countries) to sharpen targeting — especially for local-service businesses.",
    });
  }

  // Customer list / audience role: SOFT. Defaults to cold prospecting. Picking
  // a real customer list unlocks past-customer exclusion, lookalike seeding,
  // and the retention path — but cold prospecting is a valid default that never
  // blocks drafting.
  const userPickedAudience = draft?.user_inputs?.customer_list_choice != null;
  if (!userPickedAudience) {
    gaps.push({
      field: "customer_list_choice",
      tier: "SOFT",
      reason: "Audience defaults to cold prospecting. Pick a customer list to unlock past-customer exclusion, lookalikes, and the retention path.",
    });
  }

  // Meta connection — SOFT when not connected. Doesn't block plan generation;
  // launch (push to Meta) is blocked downstream until the user connects.
  // Letting the plan generate first lets users see Blot's value before
  // committing to OAuth.
  const hasMeta = cs?.setup_state?.has_meta;
  if (!hasMeta) {
    gaps.push({
      field: "meta_connection",
      tier: "SOFT",
      reason: "Meta ad account not connected. Plan generates without it; launch is blocked until you connect.",
    });
  }

  // Pixel: SOFT in every case (downgraded from HARD). Sales / conversion
  // objectives require a pixel, but we let the plan generate and surface
  // pixel as a recommendation. Cases that fire:
  //   - no pixel value resolvable (Meta not connected OR Meta connected but
  //     no pixel attached to ad account)
  //   - multiple pixels and user hasn't picked one
  //   - pixel attached but has zero events in 28d for the chosen objective
  //     (the planning layer falls through to a softer optimization event;
  //     gap notes the maturity issue for the recommendations card)
  const pixel = effectivePixelId(draft, cs);
  const userPickedPixel = draft?.user_inputs?.pixel_id_choice != null;
  // Account-level default pixel (set via DefaultsPanel → Pixel). Counts as a
  // valid pick: the user has explicitly told Blot which pixel to use across
  // their plans. Without this, the multi-pixel gap stays open even after the
  // user sets a default, because pixel_id_choice on working_draft only seeds
  // on the first turn. Per-plan overrides still work through the intake card.
  const accountDefaultPixel = cs?.business?.campaign_defaults?.pixel;
  const hasAccountDefaultPixel = !!accountDefaultPixel?.id
    && accountDefaultPixel.behavior === "use_default";
  const availablePixels = cs?.meta?.pixels || [];
  const multiplePixels = availablePixels.length >= 2;
  if (pixel.value == null) {
    gaps.push({
      field: "pixel_id",
      tier: "SOFT",
      reason: hasMeta
        ? "Pixel not committed. Required for sales objective tracking."
        : "No pixel attached. Connect Meta and pick a pixel before launch.",
    });
  } else if (multiplePixels && !userPickedPixel && !hasAccountDefaultPixel) {
    gaps.push({
      field: "pixel_id",
      tier: "SOFT",
      reason: `Ad account has ${availablePixels.length} pixels — pick which one Meta should optimize against.`,
    });
  }

  // Audience — split by whether the user has picked a list:
  //   (1) SOFT: no customer audience exists at all. Adding one unlocks
  //       past-customer exclusion, lookalike seeding, and the retention path.
  //       The user can take action (upload via Settings → defaults → audience).
  //   (2) INFO: user picked a list but it isn't in a state Meta can deliver
  //       against yet (matching, too_small, tos_pending, failed). Surface
  //       state + match count so the user understands why the plan is using
  //       cold prospecting fallback. Not actionable in-flight — Meta resolves
  //       matching, the user can't speed it up. Read-only context.
  const audienceChoice = draft?.user_inputs?.customer_list_choice;
  const audiences = cs?.meta?.audiences || [];
  if (audienceChoice && audienceChoice !== "cold_prospecting") {
    const list = audiences.find((a) => a.id === audienceChoice);
    const state = list ? classifyAudienceState(list) : null;
    if (state && state !== "ready") {
      gaps.push({
        field: "audience_not_ready",
        tier: "INFO",
        reason: `Customer list "${list.name || "(unnamed)"}" is ${state}. Plan uses cold prospecting fallback until Meta finishes.`,
        // Detail consumed by buildRecommendations INFO row builder.
        list_state: state,
        list_name: list.name || null,
        match_count: list.meta_match_count ?? null,
      });
    }
  }
  // Surface the audience recommendation based on the user's SAVED DEFAULTS
  // (business_profiles.campaign_defaults.audience), not the per-campaign
  // customer_list_choice or the raw meta.audiences list. Reason: the
  // recommendations card is a settings-level nudge ("set up your default
  // audience so every future campaign benefits"), not a per-campaign warning.
  // If the user has a real default audience saved, every campaign auto-seeds
  // it and there's nothing to recommend.
  //
  // Fires when EITHER:
  //   - No audience default saved at all (never set, or behavior !== "use_default")
  //   - Default is set to "cold_prospecting" (cold doesn't count as audience)
  const savedAudienceDefault = cs?.business?.campaign_defaults?.audience;
  const hasUsableAudienceDefault =
    savedAudienceDefault?.behavior === "use_default" &&
    savedAudienceDefault?.customer_list_id &&
    savedAudienceDefault.customer_list_id !== "cold_prospecting";
  if (!hasUsableAudienceDefault) {
    const isColdDefault =
      savedAudienceDefault?.behavior === "use_default" &&
      savedAudienceDefault?.customer_list_id === "cold_prospecting";
    gaps.push({
      field: "no_audience",
      tier: "SOFT",
      reason: isColdDefault
        ? "Saved audience default is cold prospecting. Setting a real customer-list default unlocks past-customer exclusion, lookalike seeding, and the retention path for every campaign."
        : "No audience default saved. Setting one unlocks past-customer exclusion, lookalike seeding, and the retention path for every future campaign.",
      // Hint for buildRecommendations so the soft row can carry the right copy.
      audience_state: isColdDefault ? "cold_default" : "no_default",
    });
  }

  // Brand info — SOFT per missing field. Each affects creative quality.
  // Capped at the four most-impactful fields so the recommendations card
  // stays scannable on thin brand kits.
  const bk = cs?.business?.brand_kit || {};
  const voiceEmpty = !bk.voice || (Array.isArray(bk.voice) && bk.voice.length === 0);
  if (voiceEmpty) {
    gaps.push({
      field: "brand_voice",
      tier: "SOFT",
      reason: "Brand voice not set. Creative copy will be generic until you describe how the brand sounds.",
    });
  }
  if (!bk.target_audience) {
    gaps.push({
      field: "brand_target_audience",
      tier: "SOFT",
      reason: "Target audience description missing. Helps Blot frame creative against who the buyer actually is.",
    });
  }
  // value_props exists in the DB schema (branding.value_props) and the
  // useBrandKit hook surfaces it, but no UI surface lets users edit it
  // today — flagging it as SOFT would be a dead-end gap. Skip until the
  // brand kit panel adds a value-props editor.
  if (!bk.words_to_avoid || bk.words_to_avoid.length === 0) {
    gaps.push({
      field: "brand_words_to_avoid",
      tier: "SOFT",
      reason: "No banned-words list. Lets Blot avoid phrases off-brand to your voice.",
    });
  }

  // Budget + schedule come AFTER intent dimensions (geo + audience) so the
  // budget recommendation surfaces with the right projected_cpa the FIRST
  // time the user sees it (no number jumps when geo/audience get confirmed
  // later). Budget math also depends on AOV/margin for the break-even
  // comparison — those are gated above.
  if (effectiveBudget(draft).value == null) {
    gaps.push({ field: "budget", tier: "HARD", reason: "No sane default; user must set amount + period" });
  }

  if (effectiveSchedule(draft).value == null) {
    gaps.push({ field: "schedule", tier: "HARD", reason: "Default 7d learning-phase test; user confirms" });
  }

  // Sub-niche: HARD only when industry has a `subNiche` definition (regulated).
  const industryLabel = cs?.business?.industry;
  const industry = industryLabel ? getIndustryByLabel(industryLabel) : null;
  if (industry?.subNiche && effectiveSubNiche(draft).value == null) {
    gaps.push({
      field: "sub_niche",
      tier: "HARD",
      reason: `${industryLabel} requires SAC declaration before Meta will deliver`,
    });
  }

  // ── INFO gaps — things Blot found the user should know ─────────────────
  // INFO items surface alongside SOFT in the recommendations card before
  // plan review. They're read-only context (not actions to take). Dynamic
  // INFO items (profitability, pixel maturity, off-season) are added later
  // by runStrategist after the budget cascade has run — they need data
  // gapClassifier doesn't have access to at this stage.

  // Audience capabilities — for each uploaded list in `ready` state, surface
  // the real plan roles Blot can use it for. Pulls from canSeedAudience +
  // canUseRetention so the user sees what's actually possible given the
  // list's size + Meta's delivery signals. Not-ready lists surface as the
  // `audience_not_ready` SOFT gap above; this INFO gap is the positive frame.
  for (const aud of cs?.meta?.audiences || []) {
    if (classifyAudienceState(aud) !== "ready") continue;
    const canSeed = canSeedAudience(aud);
    const canRetain = canUseRetention(aud);
    // reason: LLM-facing, jargon OK since the system prompt has context.
    // Structured fields (list_name, row_count, can_seed, can_retain) drive
    // the user-facing copy in buildRecommendations — kept in plain English
    // separately so we can tune one without breaking the other.
    const roles = ["past-customer exclusion"];
    if (canSeed) roles.push("lookalike seeding (Advantage+ Audience)");
    if (canRetain) roles.push("dedicated retention ad set");
    const rowsLabel = aud.row_count != null ? ` · ${aud.row_count.toLocaleString()} rows` : "";
    gaps.push({
      field: `audience_capabilities:${aud.id}`,
      tier: "INFO",
      reason: `"${aud.name || "(unnamed list)"}"${rowsLabel}: usable for ${roles.join(", ")}.`,
      list_name: aud.name || null,
      row_count: aud.row_count ?? null,
      can_seed: canSeed,
      can_retain: canRetain,
    });
  }

  const result = {
    hard: gaps.filter((g) => g.tier === "HARD"),
    soft: gaps.filter((g) => g.tier === "SOFT"),
    info: gaps.filter((g) => g.tier === "INFO"),
    all: gaps,
  };
  console.log("[strategist:gaps]");
  console.dir({
    hard: result.hard.map((g) => g.field),
    soft: result.soft.map((g) => g.field),
    info: result.info.map((g) => g.field),
  }, { depth: null, colors: true });
  return result;
}

/** True when any HARD gap remains — strategist must keep gathering. */
export function hasHardGaps(draft, contextSnapshot) {
  return classifyGaps(draft, contextSnapshot).hard.length > 0;
}
