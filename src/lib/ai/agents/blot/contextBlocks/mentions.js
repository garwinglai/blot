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

export function renderMentionsBlock(mentions, mentionHistory = null) {
  if (!mentions || typeof mentions !== "object") {
    console.info("[blot:diag] mentions_block: skipped (no mentions arg)");
    // Still emit the history block when present — the @-education suppression
    // signal applies even on turns where the user didn't mention anything.
    return renderMentionHistoryBlock(mentionHistory);
  }

  const sections = [
    formatMentionLine("product", mentions.products),
    formatMentionLine("asset", mentions.assets),
    formatMentionLine("campaign", mentions.campaigns),
  ].filter(Boolean);

  console.info("[blot:diag] mentions_block:", {
    products: (mentions.products || []).map(normalizeMentionItem).filter(Boolean),
    assets: (mentions.assets || []).map(normalizeMentionItem).filter(Boolean),
    campaigns: (mentions.campaigns || []).map(normalizeMentionItem).filter(Boolean),
    rendered_sections: sections.length,
    history_products: !!mentionHistory?.hasUsedProductMentions,
    history_assets: !!mentionHistory?.hasUsedAssetMentions,
  });

  const historyBlock = renderMentionHistoryBlock(mentionHistory);

  if (sections.length === 0) return historyBlock;

  return [
    "",
    "",
    "[MENTIONS — user @-referenced specific items this turn]",
    "Use these exact IDs when calling tools. Do NOT fuzzy-match the title — substring matches return the wrong row when titles share prefixes (e.g. multiple products named 'The X Snowboard').",
    "",
    ...sections,
    "",
    "When calling consult_product_catalog, pass product_id (NOT product_name) for any product listed above. One tool call per mentioned item.",
    historyBlock,
  ].filter(Boolean).join("\n");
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
