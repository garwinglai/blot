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
} from "./resolvers";
import { getIndustryByLabel } from "@/playbooks/industriesMeta";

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
  // OR aov_last_computed_at is stamped (set on every pricing-card submit,
  // including blank submits). We deliberately don't write price as AOV
  // when the user blanks it — that would pollute the products row. The
  // resolver cascade falls back to price_cents at read time so break-even
  // math works without needing AOV persisted.
  //
  // Skip the product-level check entirely until product_id is picked; that
  // gap fires above and gates everything downstream.
  const productId = effectiveProductId(draft).value;
  if (productId != null) {
    const product = chosenProduct(draft, cs);
    const hasUserOverride = draft?.user_inputs?.aov_override_cents != null;
    const productHasAov = product?.aov_cents != null && product.aov_cents > 0;
    // aov_last_computed_at is stamped on every product_pricing submit —
    // even when the user left AOV blank. It's the "user has been shown
    // the card" ack so the gate closes without forcing us to write
    // price as AOV (which would pollute the row).
    const userAckedAovCard = product?.aov_last_computed_at != null;
    const productHasPrice = product?.price_cents != null && product.price_cents > 0;
    const hasMarginOverride = draft?.user_inputs?.margin_override_pct != null;
    const productHasMargin = product && product.margin_pct != null && product.margin_pct > 0;
    const productHasUrl = typeof product?.landing_page_url === "string"
      && product.landing_page_url.trim().length > 0;
    const productType = product?.product_type;
    const validTypes = new Set(["physical_product", "digital_product", "service", "subscription"]);
    const hasValidType = typeof productType === "string" && validTypes.has(productType);

    // AOV — optional. Card surfaces once to give the user a chance to enter
    // bundle-aware AOV; if they submit blank, aov_last_computed_at on the
    // product closes the gate (we don't write price as AOV — that would
    // pollute the row). Resolver falls back to price_cents at read time.
    if (!hasUserOverride && !productHasAov && !userAckedAovCard) {
      gaps.push({
        field: "aov_cents",
        tier: "HARD",
        reason: "Chosen product has no AOV recorded — surface pricing card once to give the user the chance to add bundle-aware AOV. AOV is optional; submitting blank closes the gate via aov_last_computed_at and break-even math falls back to product price (conservative single-unit floor).",
      });
    }

    // Price — required.
    if (!productHasPrice) {
      gaps.push({
        field: "price_cents",
        tier: "HARD",
        reason: "Chosen product missing price — required for break-even math + as the AOV default. Surface pricing card.",
      });
    }

    // Margin — required.
    if (!hasMarginOverride && !productHasMargin) {
      gaps.push({
        field: "margin_pct",
        tier: "HARD",
        reason: "Chosen product missing margin — need per-product margin; account-level margin is a weighted catalog average, not this product's.",
      });
    }

    // Product URL — required as the ad destination.
    if (!productHasUrl) {
      gaps.push({
        field: "product_url",
        tier: "HARD",
        reason: "Chosen product missing landing-page URL — Meta needs an ad destination. Surface pricing card.",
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
        reason: "Chosen product missing a valid product_type; needed to gate v5 path eligibility.",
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

  // ── Intent-dimension gaps come BEFORE budget/schedule ──
  // Budget recommendation math depends on geo + audience role to project the
  // right CPA. Asking budget first means the recommendation gets re-computed
  // when geo/audience are confirmed, producing a visible number jump for the
  // user. Order: economics → geo → customer_list → pixel → budget → schedule.

  // Geo: HARD until the user explicitly confirms scope. effectiveGeo defaults
  // to US-national so the resolver never returns null — but defaulting to
  // national silently is wrong for local-service businesses (lawyer in
  // Brooklyn, plumber in Phoenix). The geo card lets the user pick:
  // local-radius (5/10/25 mi), regional, US national, or specific countries.
  // We require an explicit confirmation rather than letting the default ride.
  const userPickedGeo = draft?.user_inputs?.geo_intent != null;
  if (!userPickedGeo) {
    gaps.push({
      field: "geo",
      tier: "HARD",
      reason: "Geo scope must be explicitly confirmed (national vs local-radius vs regional vs international)",
    });
  }

  // Customer list / audience role: HARD until the user explicitly picks an
  // audience OR confirms cold prospecting. Sentinel "cold_prospecting" is a
  // non-null value that closes this gap. Budget recommendation gates on this
  // being non-null to avoid firing AI calls with assumed audience role.
  const userPickedAudience = draft?.user_inputs?.customer_list_choice != null;
  if (!userPickedAudience) {
    gaps.push({
      field: "customer_list_choice",
      tier: "HARD",
      reason: "Audience role (cold prospecting vs custom audience) must be confirmed before budget recommendation can use the right intent dimensions",
    });
  }

  // Pixel: HARD when (a) no Meta connected, or (b) Meta connected with 2+
  // pixels and the user hasn't picked one. The latter is the multi-pixel
  // confirm case — auto-default-from-metadata isn't safe because the wrong
  // pixel optimizes against the wrong conversions. SOFT when no choice has
  // been committed but Meta exposed exactly one pixel (auto-default fine).
  const pixel = effectivePixelId(draft, cs);
  const hasMeta = cs?.setup_state?.has_meta;
  const userPickedPixel = draft?.user_inputs?.pixel_id_choice != null;
  const availablePixels = cs?.meta?.pixels || [];
  const multiplePixels = availablePixels.length >= 2;
  if (pixel.value == null) {
    gaps.push({
      field: "pixel_id",
      tier: hasMeta ? "SOFT" : "HARD",
      reason: hasMeta ? "Pixel not committed; user picks from list" : "OUTCOME_SALES requires a connected pixel",
    });
  } else if (multiplePixels && !userPickedPixel) {
    // Pixel resolver returned a value (the default from metadata.pixel_id),
    // but the ad account has multiple pixels and the user hasn't explicitly
    // confirmed which one. Surface the meta_pixel card so they pick.
    gaps.push({
      field: "pixel_id",
      tier: "HARD",
      reason: `Ad account has ${availablePixels.length} pixels; user must confirm which to optimize against`,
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
