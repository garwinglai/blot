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

export async function dispatchCard(ctx, body) {
  const { card_type } = body;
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
      return { ok: false, error: `Unsupported card_type: ${card_type}`, status: 400 };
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
  await patchWorkingDraft(ctx, { product_id_choice: ref.id });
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
