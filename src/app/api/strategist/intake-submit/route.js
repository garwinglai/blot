/**
 * Strategist intake-card submit handler.
 *
 * Single endpoint, dispatches by `card_type`. Each handler:
 *   1. Validates the payload
 *   2. Writes to per-card DB destinations (products / brand_kit / etc.) when
 *      that card has cross-plan persistence semantics
 *   3. Patches working_draft.user_inputs with the per-plan choice
 *   4. Returns trigger_message — a synthetic chat the frontend posts to
 *      /api/chat/stream so the strategist's next turn sees the gap closed
 *
 * Keep handlers small and explicit. NO save_as_default branches that conflate
 * per-product vs per-account economics — that was the bug we're fixing.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

export async function POST(request) {
  try {
    const { user, error, supabase } = await getAuthUser();
    if (error) return NextResponse.json({ error }, { status: 401 });

    const body = await request.json();
    const { card_type, conversation_id } = body;

    if (!conversation_id) {
      return NextResponse.json({ error: "conversation_id required" }, { status: 400 });
    }

    const ctx = { supabase, user, conversation_id };
    switch (card_type) {
      case "product_pick":     return handleProductPick(ctx, body);
      case "product_pricing":  return handleProductPricing(ctx, body);
      case "budget_schedule":  return handleBudgetSchedule(ctx, body);
      case "budget":           return handleBudgetSchedule(ctx, body); // legacy alias
      case "schedule":         return handleBudgetSchedule(ctx, body); // legacy alias
      case "meta_pixel":       return handleMetaPixel(ctx, body);
      case "geo":              return handleGeo(ctx, body);
      case "customer_list":    return handleCustomerList(ctx, body);
      case "sub_niche":        return handleSubNiche(ctx, body);
      case "catalog":          return handleCatalog(ctx, body);
      case "force_use_past_data": return handleForceUsePastData(ctx, body);
      default:
        return NextResponse.json({ error: `Unsupported card_type: ${card_type}` }, { status: 400 });
    }
  } catch (err) {
    console.error("[strategist/intake-submit] failed:", err);
    return NextResponse.json({ error: err.message || "save_failed" }, { status: 500 });
  }
}

// ── Working draft patch helper ──────────────────────────────────────────────

async function patchWorkingDraft({ supabase, user, conversation_id }, patch) {
  const { data: conv, error: readErr } = await supabase
    .from("conversations").select("metadata")
    .eq("id", conversation_id).eq("user_id", user.id).maybeSingle();
  if (readErr) throw new Error(readErr.message);

  const meta = conv?.metadata || {};
  const draft = meta.working_draft || {};
  const userInputs = draft.user_inputs || {};
  const nextDraft = {
    ...draft,
    user_inputs: { ...userInputs, ...patch },
    updated_at: new Date().toISOString(),
  };
  const { error: writeErr } = await supabase
    .from("conversations")
    .update({ metadata: { ...meta, working_draft: nextDraft } })
    .eq("id", conversation_id).eq("user_id", user.id);
  if (writeErr) throw new Error(writeErr.message);
  return nextDraft;
}

/**
 * Mirror an account-level campaign default into business_profiles.campaign_defaults.
 *
 * Geo and pixel are genuinely per-ACCOUNT preferences (you'd want all your
 * campaigns to default to the same geo/pixel). This is distinct from the
 * per-product economics rule called out at the top of the file — here we
 * never write product-specific values into account-level defaults, only
 * dimensions that legitimately belong to the account.
 *
 * The defaults JSONB shape:
 *   { geo: { intent, behavior }, pixel: { id, behavior }, ... }
 * "behavior" is "use_default" when the user opted in via the checkbox.
 */
async function updateCampaignDefault(ctx, key, value) {
  const { supabase, user } = ctx;
  const { data: bp, error: readErr } = await supabase
    .from("business_profiles")
    .select("campaign_defaults")
    .eq("user_id", user.id)
    .maybeSingle();
  if (readErr) {
    console.warn("[intake-submit/updateCampaignDefault] read failed:", readErr.message);
    return;
  }
  const existing = (bp?.campaign_defaults && typeof bp.campaign_defaults === "object")
    ? bp.campaign_defaults : {};
  const merged = { ...existing, [key]: value };
  const { error: writeErr } = await supabase
    .from("business_profiles")
    .update({ campaign_defaults: merged })
    .eq("user_id", user.id);
  if (writeErr) {
    console.warn("[intake-submit/updateCampaignDefault] write failed:", writeErr.message);
    return;
  }
  // Bust the business_location cache so this same conversation's next turn
  // doesn't serve the stale defaults blob (fresh-load → new conversation
  // seed picks up the change for OTHER conversations too on next strategist
  // run, since their cache is conversation-scoped).
  await bustCache(ctx, ["business_location"]);
}

/**
 * Bust one or more sections of the strategist_cache. Use after writes that
 * change DB rows the strategist context loaders read — without this the
 * 1h TTL on products/etc means the next strategist turn serves stale data
 * even though the underlying DB has the user's edit.
 */
async function bustCache({ supabase, user, conversation_id }, sections) {
  if (!Array.isArray(sections) || sections.length === 0) return;
  try {
    const { data: conv } = await supabase
      .from("conversations").select("metadata")
      .eq("id", conversation_id).eq("user_id", user.id).maybeSingle();
    const meta = conv?.metadata || {};
    const cache = { ...(meta.strategist_cache || {}) };
    let dirty = false;
    for (const s of sections) {
      if (s in cache) { delete cache[s]; dirty = true; }
    }
    if (!dirty) return;
    await supabase.from("conversations")
      .update({ metadata: { ...meta, strategist_cache: cache } })
      .eq("id", conversation_id).eq("user_id", user.id);
    console.log("[strategist/intake-submit] busted cache sections:", sections);
  } catch (e) {
    console.warn("[strategist/intake-submit] cache bust failed:", e.message);
  }
}

/**
 * Resolve a product reference (DB UUID OR shopify_product_id) to the canonical
 * DB UUID. The card / LLM may send either form — the products row update needs
 * UUID to match. Falls back to working_draft.product_id_choice when the
 * payload doesn't carry an id at all.
 *
 * Returns `{ id, shopify_product_id }` of the matched row, or null when no
 * row matches the candidate id (so callers can fail loudly instead of doing
 * a 0-row UPDATE).
 */
async function resolveProductRef({ supabase, user, conversation_id }, payloadId) {
  let candidate = payloadId;
  if (!candidate) {
    const { data: conv } = await supabase
      .from("conversations").select("metadata")
      .eq("id", conversation_id).eq("user_id", user.id).maybeSingle();
    candidate = conv?.metadata?.working_draft?.user_inputs?.product_id_choice || null;
  }
  if (!candidate) return null;

  // Match by either id or shopify_product_id — the LLM occasionally passes
  // the Shopify gid/string (e.g. "gid://shopify/Product/12345") instead of
  // the row UUID. Two queries instead of one .or() because Postgres rejects
  // non-UUID candidates against the UUID column with a type error.
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (UUID_RE.test(candidate)) {
    const { data: byId } = await supabase
      .from("products")
      .select("id, shopify_product_id")
      .eq("user_id", user.id).eq("id", candidate).maybeSingle();
    if (byId) return byId;
  }
  const { data: byShopify } = await supabase
    .from("products")
    .select("id, shopify_product_id")
    .eq("user_id", user.id).eq("shopify_product_id", candidate).maybeSingle();
  return byShopify || null;
}

// ── Per-card handlers ───────────────────────────────────────────────────────

async function handleProductPick(ctx, body) {
  const { product_url } = body;
  if (!body.product_id) return NextResponse.json({ error: "product_id required" }, { status: 400 });

  const ref = await resolveProductRef(ctx, body.product_id);
  if (!ref) {
    return NextResponse.json({
      error: `product not found or not owned by user (id=${body.product_id})`,
    }, { status: 404 });
  }

  // Optional: persist product_url back to products row when the user edited it.
  if (product_url) {
    await ctx.supabase
      .from("products")
      .update({ product_url })
      .eq("id", ref.id).eq("user_id", ctx.user.id);
    // Bust both cache keys so the gap classifier sees the new URL next turn.
    // Same pattern as handleProductPricing — the chosen-product cache key is
    // products_one_v2_<id>; busting only "products" would leave stale data.
    await bustCache(ctx, ["products", `products_one_v2_${ref.id}`]);
  }
  // Working_draft always stores the canonical DB UUID — never the
  // shopify_product_id form — so resolvers and gap classifiers can rely on
  // a single id shape downstream.
  await patchWorkingDraft(ctx, { product_id_choice: ref.id });
  console.log("[strategist/intake-submit] product_pick", ref.id);
  // Action-tone trigger so the per-turn intent classifier routes this
  // continuation as plan_action (not plan_question — "what's next?" used to
  // classify as a question and gate out request_intake_card).
  return NextResponse.json({ ok: true, trigger_message: "Locked in this product. Continue planning." });
}

async function handleProductPricing(ctx, body) {
  // Three economic fields per product:
  //   price_cents   — list price for one unit (existing column)
  //   aov_cents     — average order value when this product converts (new
  //                   column; captures bundle / cross-sell behavior — pee
  //                   pads $37 list, $77 typical basket because of upsells)
  //   margin_percent — gross margin (existing column)
  //
  // aov_cents is the value the strategist's break-even math should use.
  // price_cents is conservative fallback when AOV is unknown.
  const { price_cents, aov_cents, margin_percent, product_type, product_url } = body;

  if (!Number.isFinite(price_cents) || price_cents <= 0) {
    return NextResponse.json({ error: "invalid price_cents" }, { status: 400 });
  }
  if (!Number.isFinite(margin_percent) || margin_percent <= 0 || margin_percent > 100) {
    return NextResponse.json({ error: "invalid margin_percent" }, { status: 400 });
  }
  // aov_cents optional — when not supplied, we fall back to price_cents in math.
  const aovCleaned = Number.isFinite(aov_cents) && aov_cents > 0 ? aov_cents : null;

  // Validate product_type against the enum. Accept null/blank (the card
  // makes it required, but legacy callers may not send it).
  const VALID_TYPES = ["physical_product", "digital_product", "service", "subscription"];
  const productTypeCleaned = product_type && VALID_TYPES.includes(product_type) ? product_type : null;
  if (product_type !== undefined && product_type !== null && !productTypeCleaned) {
    return NextResponse.json({ error: "invalid product_type" }, { status: 400 });
  }

  // Validate product_url — required by the strategist card. Reject obvious
  // non-URLs but accept anything URL.constructor accepts; deeper validation
  // happens at the click-attribute layer when the campaign goes live.
  let productUrlCleaned = null;
  if (product_url !== undefined && product_url !== null && product_url !== "") {
    try {
      const u = new URL(String(product_url));
      if (!u.hostname.includes(".")) throw new Error("hostname missing dot");
      productUrlCleaned = u.toString();
    } catch {
      return NextResponse.json({ error: "invalid product_url" }, { status: 400 });
    }
  }

  // Resolve to canonical DB UUID. Tolerates LLM passing shopify_product_id
  // and falls back to working_draft.product_id_choice when payload omits it.
  // 404 if no matching row — better than silently doing a 0-row update and
  // confusing the user with "saved" UI on a state that never persisted.
  const ref = await resolveProductRef(ctx, body.product_id);
  console.log("[strategist/intake-submit] product_pricing payload:");
  console.dir({
    ref, payload_product_id: body.product_id, price_cents, aov_cents, margin_percent, product_type, user_id: ctx.user.id,
  }, { depth: null, colors: true });
  if (!ref) {
    return NextResponse.json({
      error: `product not found or not owned by user (id=${body.product_id || "(none in payload)"})`,
    }, { status: 404 });
  }

  const update = { price_cents, margin_percent };
  // AOV is OPTIONAL. Only persist aov_cents when the user actually typed
  // a value — never write price as AOV. Conflating "user accepted the
  // price as a conservative floor" with "this product's basket AOV is X"
  // pollutes the products row; future readers can't tell the difference.
  //
  // aov_last_computed_at is stamped on EVERY submit. It's the
  // "user has been shown the card and submitted" ack signal. The gap
  // classifier closes the AOV gate when aov_cents > 0 OR
  // aov_last_computed_at is set, so blank submits don't loop.
  //
  // Math at read time still falls back to price_cents via the resolver
  // cascade — break-even uses price as the floor without it being
  // persisted as AOV.
  if (aovCleaned != null) {
    update.aov_cents = aovCleaned;
    update.aov_source = "user_manual";
  }
  update.aov_last_computed_at = new Date().toISOString();
  if (productTypeCleaned) update.product_type = productTypeCleaned;
  if (productUrlCleaned) update.product_url = productUrlCleaned;
  const { data: updated, error: prodErr } = await ctx.supabase
    .from("products")
    .update(update)
    .eq("id", ref.id).eq("user_id", ctx.user.id)
    .select("id, price_cents, margin_percent, aov_cents, product_type, product_url");
  if (prodErr) {
    console.error("[strategist/intake-submit] product update failed:", prodErr);
    return NextResponse.json({
      error: `product save failed: ${prodErr.message || prodErr.code || "unknown"}`,
    }, { status: 500 });
  }
  if (!updated?.length) {
    // Defensive: resolveProductRef matched a row but UPDATE didn't —
    // shouldn't happen unless RLS denies the write. Log + report.
    console.error("[strategist/intake-submit] product update matched 0 rows after resolve",
      { ref, user_id: ctx.user.id });
    return NextResponse.json({
      error: `product save failed (write denied for id=${ref.id})`,
    }, { status: 500 });
  }
  console.log("[strategist/intake-submit] saved to product");
  console.dir(updated[0], { depth: null, colors: true });

  // Bust BOTH product cache keys:
  //   - "products"                       — the full-catalog list, used when
  //                                         no product is chosen yet
  //   - "products_one_v2_<id>"           — the chosen-product hint variant
  //                                         loadContext uses once
  //                                         product_id_choice is set
  // Earlier this only busted "products", which left a stale per-product
  // cache serving the old row (no product_type) → gap classifier still
  // saw product_type as missing → strategist re-surfaced the same
  // product_pricing card on the next turn. Loop.
  await bustCache(ctx, ["products", `products_one_v2_${ref.id}`, "cohort"]);

  // Commit product_id_choice + per-plan overrides in one patch.
  //
  // Why product_id_choice here too: the LLM may surface product_pricing card
  // by passing product_id in the tool args WITHOUT first calling
  // update_product_choice. If we don't commit it on submit, the next
  // strategist turn sees product_id_choice=null in working_draft and
  // surfaces a redundant "Pick a product" card — even though the user
  // already filled economics for THIS product. Self-healing.
  const draftPatch = {
    product_id_choice: ref.id,
    aov_override_cents: aovCleaned,  // null when user blanked AOV
    margin_override_pct: margin_percent,
  };
  await patchWorkingDraft(ctx, draftPatch);

  // Trigger message reflects the actual cascade the resolver will use.
  // OLD message said "Blot will use store-wide AOV if set, else price" — that
  // was the old cascade. After dropping business_economics from the resolver,
  // the actual cascade for this product is product.aov_cents → product.price.
  // Account-level (store-wide) AOV is no longer a fallback. The LLM treats
  // trigger_messages as instructions, so misleading text here makes Blot
  // hallucinate "$1,588 AOV" in chat even when the budget card correctly
  // shows price-based break-even.
  const aovHint = aovCleaned != null
    ? `AOV $${(aovCleaned / 100).toFixed(2)}`
    : `price $${(price_cents / 100).toFixed(2)} (AOV blank — Blot uses price $${(price_cents / 100).toFixed(2)} as the conservative AOV floor for break-even math)`;
  return NextResponse.json({
    ok: true,
    trigger_message: `Set product economics: ${aovHint}, margin ${margin_percent}%.`,
  });
}

/**
 * Merged budget+schedule handler. Writes user-confirmed plan choices to
 * `budget_intent` and stamps `confirmed_at`.
 *
 * Risk rules (kill_cpa, refresh_at, scale_*) are NOT accepted from the card.
 * They live on `blot_decisions.budget_strategy` where they're recomputed
 * every turn from current state — round-tripping derived values through the
 * client is a security smell (tampering surface) and a staleness trap (if
 * projected CPA shifted while the card sat in chat history, we'd persist
 * old thresholds). The client may DISPLAY them via prefill, but the server
 * is the source of truth.
 *
 * Stamps `confirmed_at` so the strategy classifier knows when speculative
 * extraction signals (`budget_extraction`) are stale — anything older than
 * confirmed_at gets ignored by the classifier (see runStrategist.pickExtraction).
 *
 * Legacy `card_type: "budget"` and `card_type: "schedule"` are aliased to
 * this for in-flight conversations.
 */
async function handleBudgetSchedule(ctx, body) {
  const { amount_cents, period, duration_days, is_ongoing, start_date, stated_shape } = body;

  // Pull existing budget_intent so partial writes preserve fields that
  // weren't part of THIS submit.
  const existing = await readBudgetIntent(ctx);

  // Ongoing campaigns have no end date. We persist is_ongoing as the source
  // of truth and explicitly null-out duration_days so a prior finite value
  // doesn't ghost-survive across submits. When is_ongoing flips back to
  // false, the next submit re-supplies a finite duration.
  const ongoingFlag = is_ongoing === true;

  const merged = {
    ...existing,
    ...(Number.isFinite(amount_cents) && amount_cents > 0 ? { amount_cents } : {}),
    ...(period && ["daily", "lifetime", "weekly", "monthly"].includes(period) ? { period } : {}),
    ...(ongoingFlag
      ? { duration_days: null }
      : (Number.isFinite(duration_days) && duration_days > 0 ? { duration_days } : {})
    ),
    is_ongoing: ongoingFlag,
    ...(start_date !== undefined ? { start_date: start_date || null } : {}),
    ...(stated_shape !== undefined ? { stated_shape } : {}),
    confirmed_at: new Date().toISOString(),
  };

  if (!Number.isFinite(merged.amount_cents) || merged.amount_cents <= 0) {
    return NextResponse.json({ error: "invalid amount_cents" }, { status: 400 });
  }
  if (!merged.period) {
    return NextResponse.json({ error: "invalid period" }, { status: 400 });
  }
  // Duration is required UNLESS the user explicitly marked the campaign
  // as ongoing. Without this gate a stray submit could land amount_cents
  // alone and the strategist would project against a missing duration.
  if (!ongoingFlag && !(Number.isFinite(merged.duration_days) && merged.duration_days > 0)) {
    return NextResponse.json({ error: "invalid duration_days" }, { status: 400 });
  }

  // When the user submits a budget against an unprofitable projection,
  // they've already seen the heads-up flag + considerations in the budget
  // card's chat reasoning ("Want to push through, or fix one of these
  // first?"). Submitting IS the acknowledgment — auto-stamp it so the
  // strategist doesn't loop them into a redundant warnings_review phase
  // restating the same considerations.
  const patch = { budget_intent: merged };
  try {
    const { data: conv } = await ctx.supabase
      .from("conversations").select("metadata")
      .eq("id", ctx.conversation_id).eq("user_id", ctx.user.id).maybeSingle();
    const priorRec = conv?.metadata?.working_draft?.blot_decisions?.budget_recommendation;
    if (priorRec && priorRec.profitable === false) {
      patch.warnings_acknowledged_at = new Date().toISOString();
      console.log("[intake-submit:budget_schedule] auto-acked warnings (unprofitable projection)");
    }
  } catch (e) {
    console.warn("[intake-submit:budget_schedule] warnings-ack lookup failed:", e.message);
  }
  await patchWorkingDraft(ctx, patch);

  // Daily budget feeds the budgetBracket benchmark dimension. Bust so the
  // next turn re-runs the L3/L4 query against the right bracket — otherwise
  // a $5/day → $50/day jump would still see the cached benchmarks for the
  // earlier (or null) bracket.
  await bustCache(ctx, ["benchmarks"]);

  const dollar = (merged.amount_cents / 100).toFixed(2);
  const dur = ongoingFlag
    ? ", ongoing (no end date)"
    : (Number.isFinite(merged.duration_days) ? `, ${merged.duration_days}-day max review` : "");
  const startStr = merged.start_date ? `, starting ${merged.start_date}` : "";
  return NextResponse.json({
    ok: true,
    trigger_message: `Set budget to $${dollar}/${merged.period}${dur}${startStr}.`,
  });
}

/**
 * Toggle the force_use_past_data flag on working_draft.user_inputs.budget_intent.
 *
 * Triggered by the budget+schedule card's "Use my past data anyway" button,
 * shown when relevanceMatcher returned weak/no match AND past data existed.
 * The user is opting in to project from past Meta data despite the
 * stat-power gate. computeBudgetRecommendation honors the flag by:
 *   1. Bypassing relevanceMatcher's pre-call learning-phase filter
 *   2. Widening the projected range high to the worst-performing matched
 *      ad set's CPA (honor uncertainty without hiding it)
 */
async function handleForceUsePastData(ctx, body) {
  const enabled = body?.enabled !== false; // default true on POST
  const existing = await readBudgetIntent(ctx);
  const merged = {
    ...existing,
    force_use_past_data: enabled,
  };
  await patchWorkingDraft(ctx, { budget_intent: merged });
  return NextResponse.json({
    ok: true,
    trigger_message: enabled
      ? "Use my past Meta data for the budget projection — even if the sample is thin."
      : "Stop using past Meta data; fall back to industry estimates.",
  });
}

async function readBudgetIntent({ supabase, user, conversation_id }) {
  try {
    const { data } = await supabase
      .from("conversations")
      .select("metadata")
      .eq("id", conversation_id)
      .eq("user_id", user.id)
      .maybeSingle();
    return data?.metadata?.working_draft?.user_inputs?.budget_intent || {};
  } catch {
    return {};
  }
}

async function handleMetaPixel(ctx, body) {
  const { pixel_id, skipped, save_as_default } = body;
  if (skipped) {
    await patchWorkingDraft(ctx, { pixel_id_choice: null });
    return NextResponse.json({ ok: true, trigger_message: "Skipped pixel — Blot will pick the default." });
  }
  if (!pixel_id) return NextResponse.json({ error: "pixel_id required" }, { status: 400 });
  await patchWorkingDraft(ctx, { pixel_id_choice: pixel_id });
  // When the user checked "save as default", mirror the choice into the
  // account-level campaign_defaults so future conversations skip the pixel
  // card. The existing select-pixel endpoint already updates user_integrations
  // metadata as the user's preferred pixel — campaign_defaults is the
  // SEPARATE flag that says "skip the gap entirely."
  if (save_as_default === true) {
    await updateCampaignDefault(ctx, "pixel", { id: pixel_id, behavior: "use_default" });
  }
  return NextResponse.json({ ok: true, trigger_message: `Locked in pixel ${pixel_id}.` });
}

async function handleGeo(ctx, body) {
  const { countries, regions, geo_label, save_as_default } = body;
  if (!Array.isArray(countries) || countries.length === 0) {
    return NextResponse.json({ error: "countries required" }, { status: 400 });
  }
  const geoIntent = { countries, regions: regions || [] };
  await patchWorkingDraft(ctx, { geo_intent: geoIntent });
  // When the user checked "save as default", mirror the geo intent into
  // account-level campaign_defaults so future conversations auto-fill geo
  // and skip the geo card.
  if (save_as_default === true) {
    await updateCampaignDefault(ctx, "geo", {
      intent: { ...geoIntent, label: geo_label || null },
      behavior: "use_default",
    });
  }
  // Geo is a benchmark dimension — picking it (or changing it) means the
  // L3/L4 platform_benchmarks query needs to re-run with the new geo_region
  // filter. Without busting, the next strategist turn would serve the
  // 90-day-cached "any region" benchmarks even though we now have a real
  // geo to match on.
  await bustCache(ctx, ["benchmarks"]);
  return NextResponse.json({
    ok: true,
    trigger_message: `Targeting ${geo_label || countries.join(", ")}.`,
  });
}

async function handleCustomerList(ctx, body) {
  const { customer_list_id, skipped, save_as_default } = body;
  if (skipped) {
    // Explicit "cold prospecting" sentinel — distinguishes "user picked cold"
    // from "user hasn't reached this step yet" (which stays as null). The
    // gap classifier and budget recommendation gate read this distinction;
    // downstream consumers that just check "did they pick a custom audience"
    // should treat "cold_prospecting" the same as null.
    await patchWorkingDraft(ctx, { customer_list_choice: "cold_prospecting" });
    if (save_as_default === true) {
      await updateCampaignDefault(ctx, "audience", {
        customer_list_id: "cold_prospecting",
        behavior: "use_default",
      });
    }
    return NextResponse.json({ ok: true, trigger_message: "Cold prospecting confirmed — proceeding without past-buyer exclusion." });
  }
  if (!customer_list_id) return NextResponse.json({ error: "customer_list_id required" }, { status: 400 });
  await patchWorkingDraft(ctx, { customer_list_choice: customer_list_id });
  if (save_as_default === true) {
    await updateCampaignDefault(ctx, "audience", {
      customer_list_id,
      behavior: "use_default",
    });
  }
  return NextResponse.json({ ok: true, trigger_message: "Customer list locked in." });
}

async function handleSubNiche(ctx, body) {
  const { sub_niche_id } = body;
  if (!sub_niche_id) return NextResponse.json({ error: "sub_niche_id required" }, { status: 400 });
  await patchWorkingDraft(ctx, { sub_niche_choice: sub_niche_id });
  return NextResponse.json({ ok: true, trigger_message: `Sub-niche set: ${sub_niche_id}.` });
}

/**
 * Catalog upgrade card — surfaced when decision_context.recommendation includes
 * the catalog upgrade_path. Two actions:
 *   - "connect": user clicked Connect. Frontend already opened the Meta
 *     Commerce Manager OAuth deeplink in a new tab; here we just record
 *     that the user took the action so the strategist can re-propose with
 *     ASC delivery_type on the next turn (assuming the catalog is now
 *     reachable in contextSnapshot.meta.product_catalog).
 *   - "skip": user declined. Persist `catalog_skipped = true` so we don't
 *     re-surface this card. The plan ships with primary_path (Manual +
 *     Advantage+ Audience).
 *
 * `save_as_default` mirrors into business_profiles.campaign_defaults.catalog
 * so future conversations honor the same preference.
 */
async function handleCatalog(ctx, body) {
  const { action = "skip", save_as_default = false } = body;
  const patch = action === "skip" ? { catalog_skipped: true } : { catalog_connect_initiated_at: new Date().toISOString() };
  await patchWorkingDraft(ctx, patch);

  if (save_as_default) {
    try {
      const { data: profile } = await ctx.supabase
        .from("business_profiles")
        .select("id, campaign_defaults")
        .eq("user_id", ctx.user.id)
        .maybeSingle();
      if (profile) {
        const nextDefaults = {
          ...(profile.campaign_defaults || {}),
          catalog: { preference: action, behavior: "use_default", saved_at: new Date().toISOString() },
        };
        await ctx.supabase
          .from("business_profiles")
          .update({ campaign_defaults: nextDefaults })
          .eq("id", profile.id);
      }
    } catch (err) {
      console.warn("[intake-submit/catalog] save_as_default failed:", err.message);
    }
  }

  const trigger = action === "connect"
    ? "I started connecting the catalog — once it shows up, re-propose with Advantage+ Shopping."
    : "Skipping the catalog for now. Continue with the current plan.";
  return NextResponse.json({ ok: true, trigger_message: trigger });
}
