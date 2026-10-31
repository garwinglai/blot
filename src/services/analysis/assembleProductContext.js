/**
 * Build catalog-level product context for chat system prompt injection.
 * Fires when the products panel is open. Gives the AI awareness of the
 * user's entire catalog so it can match products by name when the user
 * references them conversationally.
 *
 * Read-only. Never crashes chat — returns "" on any error.
 *
 * Design note: catalog-level, not per-product. No productId param.
 * Product "focus" is inferred by the AI from the user's mention.
 * If ambiguous, the AI is instructed to ask which product.
 */

const CATALOG_CAP = 30;

// Strip newlines/control chars/prompt-injection sequences from user-controlled
// fields (product titles) before interpolating into the system prompt.
function sanitize(val) {
  if (val == null) return val;
  return String(val)
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\[(SYSTEM|USER|ASSISTANT|TOOL)/gi, "(\u200B$1")
    .replace(/[\x00-\x1F\x7F]/g, "")
    .slice(0, 200)
    .trim();
}

const dollars = (cents) => (cents == null ? null : `$${Math.round(cents / 100)}`);

export async function assembleProductContext(supabase, userId) {
  try {
    const { data: products, error: prodErr } = await supabase
      .from("products")
      .select("id, title, price_cents, margin_percent, product_type")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(CATALOG_CAP);

    if (prodErr) {
      console.error("[assembleProductContext] products query failed:", prodErr.message);
      return "";
    }

    if (!products?.length) {
      return [
        "",
        "",
        "[PAGE CONTEXT — PRODUCTS PANEL OPEN]",
        "The user has the products panel open, but has no products in their catalog yet. If they ask about a product, suggest they add one first — either manually or by connecting Shopify.",
      ].join("\n");
    }

    const productIds = products.map((p) => p.id);

    // Parallel fetch: campaign history + learnings, scoped to the fetched products
    const [campaignsResult, learningsResult] = await Promise.all([
      supabase
        .from("campaigns")
        .select("id, name, status, product_id, created_at")
        .eq("user_id", userId)
        .in("product_id", productIds)
        .order("created_at", { ascending: false }),
      supabase
        .from("product_learnings")
        .select("product_id, winning_angles, losing_angles, actual_metrics, projected_metrics, variance, blot_assessment, created_at")
        .eq("user_id", userId)
        .in("product_id", productIds)
        .order("created_at", { ascending: false }),
    ]);

    const campaigns = campaignsResult?.data || [];
    const learnings = learningsResult?.data || [];

    // Group by product_id. For campaigns: count + latest. For learnings: latest.
    const campaignsByProduct = new Map();
    for (const c of campaigns) {
      if (!campaignsByProduct.has(c.product_id)) campaignsByProduct.set(c.product_id, []);
      campaignsByProduct.get(c.product_id).push(c);
    }
    const learningsByProduct = new Map();
    for (const l of learnings) {
      if (!learningsByProduct.has(l.product_id)) learningsByProduct.set(l.product_id, l); // first = newest (ordered desc)
    }

    const catalogLines = products.map((p) => {
      const title = sanitize(p.title) || "Untitled product";
      const price = dollars(p.price_cents) || "price not set";
      const margin = p.margin_percent != null ? `${p.margin_percent}% margin` : "margin not set";
      const camps = campaignsByProduct.get(p.id) || [];
      const campSuffix = camps.length === 0 ? "0 campaigns run" : `${camps.length} campaign${camps.length === 1 ? "" : "s"} run${camps[0] ? ` | latest: ${sanitize(camps[0].name)} (${camps[0].status})` : ""}`;
      return `- ${title} — ${price} | ${margin} | ${campSuffix}`;
    });

    const learningLines = [];
    for (const p of products) {
      const l = learningsByProduct.get(p.id);
      if (!l) continue;
      const title = sanitize(p.title) || "Untitled product";
      const win = l.winning_angles?.length ? `winners = ${l.winning_angles.map(sanitize).join(", ")}` : null;
      const lose = l.losing_angles?.length ? `losers = ${l.losing_angles.map(sanitize).join(", ")}` : null;
      const am = l.actual_metrics || {};
      const pm = l.projected_metrics || {};
      let varianceStr = null;
      if (am.cpa_cents && pm.cpa_cents) {
        const diff = Math.round(((am.cpa_cents - pm.cpa_cents) / pm.cpa_cents) * 100);
        varianceStr = `actual CPA ${dollars(am.cpa_cents)} vs projected ${dollars(pm.cpa_cents)} (${diff > 0 ? "+" : ""}${diff}%)`;
      } else if (am.roas && pm.roas) {
        const diff = Math.round(((am.roas - pm.roas) / pm.roas) * 100);
        varianceStr = `actual ROAS ${am.roas}x vs projected ${pm.roas}x (${diff > 0 ? "+" : ""}${diff}%)`;
      }
      const parts = [win, lose, varianceStr, l.blot_assessment ? `assessment: ${sanitize(l.blot_assessment)}` : null].filter(Boolean);
      if (parts.length) learningLines.push(`- ${title}: ${parts.join(". ")}.`);
    }

    const lines = [
      "",
      "",
      "[PAGE CONTEXT — PRODUCTS PANEL OPEN]",
      "The user has the products panel open. They may reference any product below by name. Ground every answer in the catalog data below.",
      "",
      `PRODUCT CATALOG (${products.length} product${products.length === 1 ? "" : "s"}${products.length === CATALOG_CAP ? ", showing most recent" : ""}):`,
      ...catalogLines,
      learningLines.length ? "" : null,
      learningLines.length ? "PRODUCT LEARNINGS (from completed tests):" : null,
      ...learningLines,
      "",
      "RULES WHEN PRODUCTS PANEL IS OPEN:",
      "1. If the user names a product, match it by title (case-insensitive, allow partial matches) and cite its exact price, margin, and past-campaign outcomes from the catalog above.",
      '2. If the user says "this product", "it", or asks something ambiguous with no specific product named and no prior product focus in this conversation, ASK which product they mean. Do not guess.',
      "3. If multiple products match a partial mention (e.g. user says \"the wallet\" and two products contain \"wallet\"), list them and ask the user to clarify.",
      "4. Do NOT call read_campaign with action list or analyze_ad_performance — catalog data is already injected above.",
      "5. Never invent product attributes. If a field is missing, say \"not tracked yet\" rather than guess.",
    ];

    return lines.filter((l) => l !== null).join("\n");
  } catch (err) {
    console.error("[assembleProductContext] Failed:", err.message);
    return "";
  }
}
