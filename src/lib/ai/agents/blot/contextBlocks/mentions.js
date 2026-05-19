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

function formatMentionLine(kind, items) {
  if (!Array.isArray(items) || items.length === 0) return null;
  const lines = items
    .filter((m) => m && m.id)
    .map((m) => `  - "${m.title || "(untitled)"}" → ${kind}_id: ${m.id}`);
  if (lines.length === 0) return null;
  return [`${items.length} ${kind}${items.length === 1 ? "" : "s"}:`, ...lines].join("\n");
}

export function renderMentionsBlock(mentions) {
  if (!mentions || typeof mentions !== "object") return "";

  const sections = [
    formatMentionLine("product", mentions.products),
    formatMentionLine("asset", mentions.assets),
    formatMentionLine("campaign", mentions.campaigns),
  ].filter(Boolean);

  if (sections.length === 0) return "";

  return [
    "",
    "",
    "[MENTIONS — user @-referenced specific items this turn]",
    "Use these exact IDs when calling tools. Do NOT fuzzy-match the title — substring matches return the wrong row when titles share prefixes (e.g. multiple products named 'The X Snowboard').",
    "",
    ...sections,
    "",
    "When calling consult_product_catalog, pass product_id (NOT product_name) for any product listed above. One tool call per mentioned item.",
  ].join("\n");
}
