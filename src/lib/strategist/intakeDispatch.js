/**
 * Shared strategist intake dispatch used by /api/strategist/intake-submit.
 *
 * Each `handle*` returns a plain object:
 *   { ok: true, trigger_message: string }
 *   { ok: false, error: string, status: number }
 *
 * The route file wraps the result in NextResponse; all Supabase / DB side
 * effects live here so the route stays thin.
 */

import { untagPrefilledFields } from "@/lib/ai/agents/blot/stateHelpers";
import { VALID_PRODUCT_TYPES } from "@/lib/ai/agents/strategist/resolvers";

/**
 * Card-type → schema field key(s) the submission confirms. Used to remove
 * fields from working_draft.prefilled_fields when the user actually picks a
 * value via the card — defaults shift into the [USER CONFIRMED] block on
 * the next intake-conversation turn instead of staying as background.
 */
const CARD_TO_FIELDS = {
  product_pick: ["product_id_choice"],
  product_pricing: ["product_id_choice"],
  budget_schedule: ["budget_intent"],
  budget: ["budget_intent"],
  schedule: ["budget_intent"],
  meta_pixel: ["pixel_id_choice"],
  geo: ["geo_intent"],
  customer_list: ["customer_list_choice"],
  sub_niche: ["sub_niche"],
  catalog: ["catalog"],
};

export async function dispatchCard(ctx, body) {
  const { card_type } = body;
  let result;
  switch (card_type) {
    case "product_pick":     result = await handleProductPick(ctx, body); break;
    case "product_pricing":  result = await handleProductPricing(ctx, body); break;
    case "budget_schedule":  result = await handleBudgetSchedule(ctx, body); break;
    case "budget":           result = await handleBudgetSchedule(ctx, body); break; // legacy alias
    case "schedule":         result = await handleBudgetSchedule(ctx, body); break; // legacy alias
    case "meta_pixel":       result = await handleMetaPixel(ctx, body); break;
    case "geo":              result = await handleGeo(ctx, body); break;
    case "customer_list":    result = await handleCustomerList(ctx, body); break;
    case "sub_niche":        result = await handleSubNiche(ctx, body); break;
    case "catalog":          result = await handleCatalog(ctx, body); break;
    case "force_use_past_data": result = await handleForceUsePastData(ctx, body); break;
    case "acknowledge_recommendations": result = await handleAcknowledgeRecommendations(ctx, body); break;
    default:
      return { ok: false, error: `Unsupported card_type: ${card_type}`, status: 400 };
  }

  // On successful submission, clear the prefilled flag for the field(s) this
  // card confirms so the intake-conversation prompt treats the value as
  // user-confirmed on the next turn. Best-effort — a failure here only
  // affects prompt provenance, not correctness.
  if (result?.ok) {
    const fields = CARD_TO_FIELDS[card_type];
    if (fields && fields.length > 0) {
      try {
        await clearPrefilledFlag(ctx, fields);
      } catch (err) {
        console.warn("[intake-submit] clearPrefilledFlag failed:", err?.message || err);
      }
    }
  }
  return result;
}

async function clearPrefilledFlag({ supabase, user, conversation_id }, fields) {
  const { data: conv } = await supabase
    .from("conversations")
    .select("metadata")
    .eq("id", conversation_id)
    .eq("user_id", user.id)
    .maybeSingle();
  const meta = conv?.metadata || {};
  const draft = meta.working_draft;
  if (!draft) return;
  const nextDraft = untagPrefilledFields(draft, fields);
  if (nextDraft === draft) return;
  await supabase
    .from("conversations")
    .update({ metadata: { ...meta, working_draft: nextDraft } })
    .eq("id", conversation_id)
    .eq("user_id", user.id);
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
  await bustCache(ctx, ["business_location"]);
}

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

async function resolveProductRef({ supabase, user, conversation_id }, payloadId) {
  let candidate = payloadId;
  if (!candidate) {
    const { data: conv } = await supabase
      .from("conversations").select("metadata")
      .eq("id", conversation_id).eq("user_id", user.id).maybeSingle();
    candidate = conv?.metadata?.working_draft?.user_inputs?.product_id_choice || null;
  }
  if (!candidate) return null;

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

/**
 * True when the product row has every economics field filled. Mirrors
 * productEconomicsIncomplete in src/lib/ai/agents/strategist/resolvers.js,
 * but operates on raw DB column names (margin_percent / product_url) since
 * the loader normalization (→ margin_pct / landing_page_url) hasn't run here.
 *
 * When this returns true on product-pick, we auto-stamp the AOV ack so
 * the pricing card doesn't surface and the PlanningPill's "Product
 * economics" row shows as filled without making the user re-submit data
 * we already have. The user can still edit anything via the pricing
 * card by tapping the product row in the setup card.
 *
 * Exported for unit tests.
 */
export function productEconomicsCompleteOnRow(row) {
  if (!row) return false;
  if (!(row.price_cents != null && row.price_cents > 0)) return false;
  if (!(row.aov_cents != null && row.aov_cents > 0)) return false;
  if (!(row.margin_percent != null && row.margin_percent > 0)) return false;
  if (!(typeof row.product_url === "string" && row.product_url.trim().length > 0)) return false;
  if (!(typeof row.product_type === "string" && VALID_PRODUCT_TYPES.has(row.product_type))) return false;
  return true;
}

/**
 * Single source of truth for the product-pricing auto-ack stamp. Called from
 * every code path that sets product_id_choice (intake card submit, LLM tool,
 * any future entry point) so the PlanningPill's "Product economics" row stays
 * in sync with the card-skip gate in resolvers.productEconomicsIncomplete.
 *
 * Reads the product row + existing ack map directly from the DB so callers
 * don't have to plumb them through. Returns the ack-stamp patch to merge into
 * a working_draft update (empty object if economics aren't complete — caller
 * spreads it unconditionally). Never throws; on DB read failure returns {}
 * and logs a warning (worst case: pill ticks one turn late).
 *
 * Accepts either ctx shape used in this codebase:
 *   - intake-submit:  { supabase, user: { id }, conversation_id }
 *   - strategist tools: { supabase, userId, conversationId }
 *
 * @returns {Promise<{ aov_acked_for_product?: Object }>}
 */
export async function maybeAutoAckPricing(ctx, productId) {
  if (!productId) return {};
  const userId = ctx?.user?.id ?? ctx?.userId;
  const conversationId = ctx?.conversation_id ?? ctx?.conversationId;
  if (!userId || !conversationId) return {};
  try {
    const { data: productRow } = await ctx.supabase
      .from("products")
      .select("id, price_cents, aov_cents, margin_percent, product_type, product_url")
      .eq("id", productId).eq("user_id", userId)
      .maybeSingle();
    if (!productEconomicsCompleteOnRow(productRow)) return {};

    const { data: convForAck } = await ctx.supabase
      .from("conversations").select("metadata")
      .eq("id", conversationId).eq("user_id", userId).maybeSingle();
    const existingAcks =
      convForAck?.metadata?.working_draft?.user_inputs?.aov_acked_for_product || {};

    console.log("[strategist/intake-submit] auto-acked pricing — economics already complete", productId);
    return {
      aov_acked_for_product: {
        ...existingAcks,
        [String(productId)]: new Date().toISOString(),
      },
    };
  } catch (err) {
    console.warn("[strategist/intake-submit] maybeAutoAckPricing failed:", err?.message || err);
    return {};
  }
}

async function handleProductPick(ctx, body) {
  const { product_url } = body;
  if (!body.product_id) return { ok: false, error: "product_id required", status: 400 };

  const ref = await resolveProductRef(ctx, body.product_id);
  if (!ref) {
    return {
      ok: false,
      error: `product not found or not owned by user (id=${body.product_id})`,
      status: 404,
    };
  }

  if (product_url) {
    await ctx.supabase
      .from("products")
      .update({ product_url })
      .eq("id", ref.id).eq("user_id", ctx.user.id);
    await bustCache(ctx, ["products", `products_one_v2_${ref.id}`]);
  }

  // Auto-ack the pricing card when the product's economics are already
  // complete. Without this, the PlanningPill shows "Product economics" as
  // unfilled even when the server-side virtual gate skips the pricing card.
  // The helper reads the row fresh (so a just-written product_url counts) and
  // returns the ack patch — same code path the LLM's update_product_choice
  // tool calls, so the pill ticks regardless of which surface picks the
  // product.
  const ackPatch = await maybeAutoAckPricing(ctx, ref.id);
  const draftPatch = { product_id_choice: ref.id, ...ackPatch };
  await patchWorkingDraft(ctx, draftPatch);
  console.log("[strategist/intake-submit] product_pick", ref.id);
  return { ok: true, trigger_message: "Locked in this product. Continue planning." };
}

async function handleProductPricing(ctx, body) {
  const { price_cents, aov_cents, margin_percent, product_type, product_url } = body;

  if (!Number.isFinite(price_cents) || price_cents <= 0) {
    return { ok: false, error: "invalid price_cents", status: 400 };
  }
  if (!Number.isFinite(margin_percent) || margin_percent <= 0 || margin_percent > 100) {
    return { ok: false, error: "invalid margin_percent", status: 400 };
  }
  const aovCleaned = Number.isFinite(aov_cents) && aov_cents > 0 ? aov_cents : null;

  const VALID_TYPES = ["physical_product", "digital_product", "service", "subscription"];
  const productTypeCleaned = product_type && VALID_TYPES.includes(product_type) ? product_type : null;
  if (product_type !== undefined && product_type !== null && !productTypeCleaned) {
    return { ok: false, error: "invalid product_type", status: 400 };
  }

  let productUrlCleaned = null;
  if (product_url !== undefined && product_url !== null && product_url !== "") {
    try {
      const u = new URL(String(product_url));
      if (!u.hostname.includes(".")) throw new Error("hostname missing dot");
      productUrlCleaned = u.toString();
    } catch {
      return { ok: false, error: "invalid product_url", status: 400 };
    }
  }

  const ref = await resolveProductRef(ctx, body.product_id);
  console.log("[strategist/intake-submit] product_pricing payload:");
  console.dir({
    ref, payload_product_id: body.product_id, price_cents, aov_cents, margin_percent, product_type, user_id: ctx.user.id,
  }, { depth: null, colors: true });
  if (!ref) {
    return {
      ok: false,
      error: `product not found or not owned by user (id=${body.product_id || "(none in payload)"})`,
      status: 404,
    };
  }

  const update = { price_cents, margin_percent };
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
    return {
      ok: false,
      error: `product save failed: ${prodErr.message || prodErr.code || "unknown"}`,
      status: 500,
    };
  }
  if (!updated?.length) {
    console.error("[strategist/intake-submit] product update matched 0 rows after resolve",
      { ref, user_id: ctx.user.id });
    return {
      ok: false,
      error: `product save failed (write denied for id=${ref.id})`,
      status: 500,
    };
  }
  console.log("[strategist/intake-submit] saved to product");
  console.dir(updated[0], { depth: null, colors: true });

  await bustCache(ctx, ["products", `products_one_v2_${ref.id}`, "cohort"]);

  // Per-conversation AOV ack: prevents the pricing card from re-surfacing
  // for this product in this conversation, while letting fresh conversations
  // re-prompt (real AOV vs price-fallback materially changes break-even).
  const { data: convForAck } = await ctx.supabase
    .from("conversations").select("metadata")
    .eq("id", ctx.conversation_id).eq("user_id", ctx.user.id).maybeSingle();
  const existingAcks =
    convForAck?.metadata?.working_draft?.user_inputs?.aov_acked_for_product || {};

  const draftPatch = {
    product_id_choice: ref.id,
    aov_override_cents: aovCleaned,
    margin_override_pct: margin_percent,
    aov_acked_for_product: {
      ...existingAcks,
      [String(ref.id)]: new Date().toISOString(),
    },
  };
  await patchWorkingDraft(ctx, draftPatch);

  const aovHint = aovCleaned != null
    ? `AOV $${(aovCleaned / 100).toFixed(2)}`
    : `price $${(price_cents / 100).toFixed(2)} (AOV blank — Blot uses price $${(price_cents / 100).toFixed(2)} as the conservative AOV floor for break-even math)`;
  return {
    ok: true,
    trigger_message: `Set product economics: ${aovHint}, margin ${margin_percent}%.`,
  };
}

async function handleBudgetSchedule(ctx, body) {
  const { amount_cents, period, duration_days, is_ongoing, start_date, stated_shape } = body;

  const existing = await readBudgetIntent(ctx);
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
    return { ok: false, error: "invalid amount_cents", status: 400 };
  }
  if (!merged.period) {
    return { ok: false, error: "invalid period", status: 400 };
  }
  if (!ongoingFlag && !(Number.isFinite(merged.duration_days) && merged.duration_days > 0)) {
    return { ok: false, error: "invalid duration_days", status: 400 };
  }

  // Stamp warnings_acknowledged_at unconditionally on budget submit. The user
  // saw the budget recommendation prose (which already names projected cost
  // per customer, break-even, and any per-sale gap when unprofitable) before
  // clicking Continue. Submitting the card IS the acknowledgement — making it
  // conditional on priorRec.profitable === false meant a budget that was too
  // low for learning-phase viability (a separate soft-warning source) still
  // bounced the user back into warnings_review and re-rendered the same card.
  const patch = {
    budget_intent: merged,
    warnings_acknowledged_at: new Date().toISOString(),
  };
  await patchWorkingDraft(ctx, patch);

  await bustCache(ctx, ["benchmarks"]);

  const dollar = (merged.amount_cents / 100).toFixed(2);
  const dur = ongoingFlag
    ? ", ongoing (no end date)"
    : (Number.isFinite(merged.duration_days) ? `, ${merged.duration_days}-day max review` : "");
  const startStr = merged.start_date ? `, starting ${merged.start_date}` : "";
  return {
    ok: true,
    trigger_message: `Set budget to $${dollar}/${merged.period}${dur}${startStr}.`,
  };
}

/**
 * "Proceed to plan" button on StrategistRecommendationsCard.
 *
 * Deterministically advances past recommendations_review by stamping
 * recommendations_acknowledged_at. Replaces the prior "send a chat message
 * that says 'Looks good, let's see the plan'" pattern, which routed through
 * intent classification — the classifier often labeled the string as
 * plan_question / educational, and the LLM in that intent only gets
 * read-only tools (no acknowledge_recommendations exposed), so it ran
 * consultation tools until multi-step fallback, never advanced the phase,
 * and no plan was generated.
 *
 * After this stamp, the strategist's phase derivation
 * (src/lib/ai/agents/strategist/phaseDerivation.js) routes to plan_review,
 * the runSyntheticTrigger pipeline generates the plan this turn, and the
 * plan review card surfaces — same as if the LLM had successfully called
 * acknowledge_recommendations.
 */
async function handleAcknowledgeRecommendations(ctx, body) {
  await patchWorkingDraft(ctx, { recommendations_acknowledged_at: new Date().toISOString() });
  console.log("[strategist/intake-submit] recommendations_acked");
  return { ok: true, trigger_message: "Looks good, let's see the plan." };
}

async function handleForceUsePastData(ctx, body) {
  const enabled = body?.enabled !== false;
  const existing = await readBudgetIntent(ctx);
  const merged = {
    ...existing,
    force_use_past_data: enabled,
  };
  await patchWorkingDraft(ctx, { budget_intent: merged });
  return {
    ok: true,
    trigger_message: enabled
      ? "Use my past Meta data for the budget projection — even if the sample is thin."
      : "Stop using past Meta data; fall back to industry estimates.",
  };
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
    return { ok: true, trigger_message: "Skipped pixel — Blot will pick the default." };
  }
  if (!pixel_id) return { ok: false, error: "pixel_id required", status: 400 };
  await patchWorkingDraft(ctx, { pixel_id_choice: pixel_id });
  if (save_as_default === true) {
    await updateCampaignDefault(ctx, "pixel", { id: pixel_id, behavior: "use_default" });
  }
  return { ok: true, trigger_message: `Locked in pixel ${pixel_id}.` };
}

async function handleGeo(ctx, body) {
  const { countries, regions, geo_label, save_as_default } = body;
  if (!Array.isArray(countries) || countries.length === 0) {
    return { ok: false, error: "countries required", status: 400 };
  }
  const geoIntent = { countries, regions: regions || [] };
  await patchWorkingDraft(ctx, { geo_intent: geoIntent });
  if (save_as_default === true) {
    await updateCampaignDefault(ctx, "geo", {
      intent: { ...geoIntent, label: geo_label || null },
      behavior: "use_default",
    });
  }
  await bustCache(ctx, ["benchmarks"]);
  return {
    ok: true,
    trigger_message: `Targeting ${geo_label || countries.join(", ")}.`,
  };
}

async function handleCustomerList(ctx, body) {
  const { customer_list_id, skipped, save_as_default } = body;
  if (skipped) {
    await patchWorkingDraft(ctx, { customer_list_choice: "cold_prospecting" });
    if (save_as_default === true) {
      await updateCampaignDefault(ctx, "audience", {
        customer_list_id: "cold_prospecting",
        behavior: "use_default",
      });
    }
    return { ok: true, trigger_message: "Cold prospecting confirmed — proceeding without past-buyer exclusion." };
  }
  if (!customer_list_id) return { ok: false, error: "customer_list_id required", status: 400 };
  await patchWorkingDraft(ctx, { customer_list_choice: customer_list_id });
  if (save_as_default === true) {
    await updateCampaignDefault(ctx, "audience", {
      customer_list_id,
      behavior: "use_default",
    });
  }
  return { ok: true, trigger_message: "Customer list locked in." };
}

async function handleSubNiche(ctx, body) {
  const { sub_niche_id } = body;
  if (!sub_niche_id) return { ok: false, error: "sub_niche_id required", status: 400 };
  await patchWorkingDraft(ctx, { sub_niche_choice: sub_niche_id });
  return { ok: true, trigger_message: `Sub-niche set: ${sub_niche_id}.` };
}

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
  return { ok: true, trigger_message: trigger };
}
