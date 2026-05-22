/**
 * [MENTIONS] context block.
 *
 * Surfaces resolved @-mentions to the LLM with their canonical IDs so it
 * can call consult_product_catalog / consult_campaign_summary / etc. with
 * an exact ID instead of fuzzy-matching the title and picking the wrong
 * row (the dogfood "compare these two products" bug returned by ilike on
 * substring "Snowboard").
 *
 * Rendered only when mentions exist and at least one mention has an id.
 */

// Mentions come through in two shapes — depending on caller:
//   - bare ID strings: ["uuid-1", "uuid-2"]                (resolveMentionsFromText, most common)
//   - hydrated objects: [{id, title}, ...]                 (older annotation-driven callers)
// Normalize to {id, title} so the rendered block always has usable IDs;
// title is optional and falls through to "(untitled)" only when neither
// shape provided one. Without this, bare-string callers produced
// `m.id` = undefined and the [MENTIONS] block rendered no IDs at all,
// forcing the LLM to invent IDs from URL slugs (the bug behind the
// "invalid_product_id" tool rejections in dogfood).
function normalizeMentionItem(m) {
  if (!m) return null;
  if (typeof m === "string") return { id: m, title: null };
  if (typeof m === "object" && m.id) return { id: m.id, title: m.title || null };
  return null;
}

function formatMentionLine(kind, items) {
  if (!Array.isArray(items) || items.length === 0) return null;
  const normalized = items.map(normalizeMentionItem).filter(Boolean);
  if (normalized.length === 0) return null;
  const lines = normalized.map(
    (m) => `  - "${m.title || "(untitled)"}" → ${kind}_id: ${m.id}`,
  );
  return [`${normalized.length} ${kind}${normalized.length === 1 ? "" : "s"}:`, ...lines].join("\n");
}

/**
 * Render the mentions block.
 *
 * Composes three layers:
 *   1. ACTIVE PRODUCT — when conversation has a single anchored focus, the
 *      LLM should resolve "it", "this product", "the snowboard" to that ID.
 *   2. MENTIONS THIS TURN — current-turn @-mentions, the LLM's primary
 *      anchor for the user's explicit pick.
 *   3. IN SCOPE — products @-mentioned earlier in this conversation but not
 *      this turn. Surfaces their UUIDs so the LLM can keep calling tools
 *      against them without re-asking. The "let's run a campaign" → invented
 *      slug bug came from this section being absent.
 *   4. AMBIGUITY — when 2+ products are in scope and the current turn doesn't
 *      pick one. Tells the LLM to ask via @ instead of guessing.
 *   5. MENTION HISTORY flags — tip-suppression (don't re-explain @ usage).
 *
 * Backward-compat: the second arg is now `scope` (the full mentionScope).
 * Legacy callers that passed boolean-only `mentionHistory` still work — we
 * detect that shape and treat it as flags-only.
 */
export function renderMentionsBlock(mentions, scope = null) {
  // Detect legacy flags-only callers (scaffold tests etc.).
  const isLegacyFlags =
    scope &&
    typeof scope === "object" &&
    !("history" in scope) &&
    !("flags" in scope) &&
    ("hasUsedProductMentions" in scope || "hasUsedAssetMentions" in scope);
  const flags = isLegacyFlags ? scope : scope?.flags || null;
  const historyProducts = !isLegacyFlags ? scope?.history?.products || [] : [];
  const historyAssets = !isLegacyFlags ? scope?.history?.assets || [] : [];
  const historyCampaigns = !isLegacyFlags ? scope?.history?.campaigns || [] : [];
  const activeProductId = !isLegacyFlags ? scope?.activeProductId || null : null;

  if (!mentions || typeof mentions !== "object") {
    console.info("[blot:diag] mentions_block: skipped (no mentions arg)");
    return renderMentionHistoryBlock(flags);
  }

  const currentProducts = (mentions.products || []).map(normalizeMentionItem).filter(Boolean);
  const currentAssets = (mentions.assets || []).map(normalizeMentionItem).filter(Boolean);
  const currentCampaigns = (mentions.campaigns || []).map(normalizeMentionItem).filter(Boolean);

  const currentSections = [
    formatMentionLine("product", currentProducts),
    formatMentionLine("asset", currentAssets),
    formatMentionLine("campaign", currentCampaigns),
  ].filter(Boolean);
  const hasCurrent = currentSections.length > 0;

  // Active product wins over everything when set — collapse the scope to one
  // anchored ID per the "user picked, stay locked" pattern from the
  // disambiguation design. Resolved active product is the implicit "it" for
  // the rest of the conversation until the user @-switches.
  const activeFromHistory = activeProductId
    ? historyProducts.find((p) => p.id === activeProductId)
      || currentProducts.find((p) => p.id === activeProductId)
    : null;

  // Ambiguity = no current pick + 2+ distinct products in history + no
  // active focus collapsed. Tells the LLM to ask via @, not guess.
  const ambiguousHistory = !hasCurrent && !activeProductId && historyProducts.length >= 2;

  console.info("[blot:diag] mentions_block:", {
    products: currentProducts,
    assets: currentAssets,
    campaigns: currentCampaigns,
    rendered_sections: currentSections.length,
    history_products: historyProducts.length,
    history_products_ids: historyProducts.map((p) => p.id),
    active_product_id: activeProductId,
    ambiguous_history: ambiguousHistory,
    has_used_product_mentions_flag: !!flags?.hasUsedProductMentions,
    has_used_asset_mentions_flag: !!flags?.hasUsedAssetMentions,
  });

  const lines = [];

  if (activeFromHistory) {
    lines.push(
      "",
      "",
      "[ACTIVE PRODUCT — focus of this conversation]",
      `  - "${activeFromHistory.title || "(untitled)"}" → product_id: ${activeFromHistory.id}`,
      "",
      "Treat this as the implicit subject for 'it', 'this product', 'the X', 'let's run ads', etc. — UNLESS the user @-mentions a different product, in which case switch to that one.",
    );
  }

  if (hasCurrent) {
    lines.push(
      "",
      "",
      "[MENTIONS — user @-referenced specific items this turn]",
      "Use these exact IDs when calling tools. Do NOT fuzzy-match the title — substring matches return the wrong row when titles share prefixes (e.g. multiple products named 'The X Snowboard').",
      "",
      ...currentSections,
      "",
      "When calling consult_product_catalog, pass product_id (NOT product_name) for any product listed above. One tool call per mentioned item.",
    );
  }

  // Render in-scope history when there's no active product anchor (active
  // already collapsed the scope to one). Skip campaigns/assets for now — only
  // products have a name-lookup failure mode bad enough to need this fix.
  if (!activeFromHistory && historyProducts.length > 0) {
    const intro = hasCurrent
      ? "Earlier in this conversation the user also @-referenced (still resolvable for tool calls):"
      : ambiguousHistory
        ? "The user has @-referenced these products in this conversation, but did NOT specify which one this turn:"
        : "The user @-referenced this product earlier in this conversation:";
    const historyLines = historyProducts.map(
      (p) => `  - "${p.title || "(untitled)"}" → product_id: ${p.id}`,
    );
    lines.push("", "", "[IN SCOPE — referenced earlier]", intro, "", ...historyLines);

    if (ambiguousHistory) {
      lines.push(
        "",
        "AMBIGUITY: Multiple products are in scope and the user didn't pick one. Do NOT call propose_campaign_start or consult_product_catalog by guessing. Ask in prose: 'Which one — \"<name A>\" or \"<name B>\"? Type @ to pick.' Pass the real titles. The user @-picks → next turn resolves cleanly.",
      );
    } else if (!hasCurrent) {
      // Single history product, no current — implicit focus is safe.
      lines.push(
        "",
        "When the user says 'it', 'this product', 'the X', or expresses intent without an @-mention, this is the implicit subject. Use its product_id directly — do not invent slugs from the title, do not call consult_product_catalog by name.",
      );
    }
  }

  // No items at all (no active, no current, no history) — fall back to the
  // flags-only block for tip suppression.
  if (lines.length === 0) {
    return renderMentionHistoryBlock(flags);
  }

  lines.push(renderMentionHistoryBlock(flags));
  return lines.filter(Boolean).join("\n");
}

/**
 * Surface deterministic "has the user ever used @ / # in this conversation"
 * flags so the LLM never has to scan history itself to decide whether to
 * append a "Type @ to pick a product" education tip. Without this, the
 * "skip if already learned" soft rule in voice.js gets ignored — the LLM
 * appends the tip even on turns where the user just used @ in their
 * literal message. Pure data, not LLM judgment.
 */
function renderMentionHistoryBlock(history) {
  if (!history) return "";
  const products = !!history.hasUsedProductMentions;
  const assets = !!history.hasUsedAssetMentions;
  if (!products && !assets) return "";
  const lines = ["", "", "[MENTION HISTORY]"];
  if (products) {
    lines.push("- User has used @-mentions for products in this conversation. DO NOT append a 'Type @ to pick a product' tip — they already know the pattern.");
  }
  if (assets) {
    lines.push("- User has used #-mentions for assets in this conversation. DO NOT append a 'Type # to pick an asset' tip — they already know the pattern.");
  }
  return lines.join("\n");
}
