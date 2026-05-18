/**
 * Parse user-message content into text + mention spans for the home-chat
 * renderer. Label-driven (longest-first) so multi-word product titles like
 * "@The Collection Snowboard: Liquid" highlight in full instead of stopping
 * at "@The".
 *
 * @param {string} content
 * @param {{products?: any[], assets?: any[]}} catalog
 * @returns {Array<{type: string, content: string, mentionType?: string}>}
 */
export function parseContent(content, catalog = {}) {
  if (!content) return [];

  const labels = [];
  for (const p of catalog.products || []) {
    // Be lenient on shape — products data flows through several hooks/routes
    // (useProducts, /api/shopify/products, optimistic state) and field names
    // have drifted historically. Fall back through likely candidates.
    const title = p?.title || p?.name || p?.product_title;
    if (title) labels.push({ char: "@", label: title, kind: "product" });
  }
  for (const a of catalog.assets || []) {
    const name = a?.name || a?.file_name;
    if (name) labels.push({ char: "#", label: name, kind: "asset" });
  }
  labels.sort((x, y) => y.label.length - x.label.length);

  const parts = [];
  let cursor = 0;
  let pos = 0;
  const flushText = (end) => {
    if (end > cursor) parts.push({ type: "text", content: content.slice(cursor, end) });
  };

  while (pos < content.length) {
    const ch = content[pos];
    if (ch !== "@" && ch !== "#") {
      pos += 1;
      continue;
    }
    const prev = pos === 0 ? "" : content[pos - 1];
    if (prev && !/\s/.test(prev)) {
      pos += 1;
      continue;
    }

    let matched = null;
    for (const entry of labels) {
      if (entry.char !== ch) continue;
      const slice = content.slice(pos + 1, pos + 1 + entry.label.length);
      if (slice !== entry.label) continue;
      const after = content[pos + 1 + entry.label.length];
      if (after !== undefined && !/\s/.test(after)) continue;
      matched = entry;
      break;
    }

    if (matched) {
      flushText(pos);
      const end = pos + 1 + matched.label.length;
      parts.push({
        type: "mention",
        mentionType: matched.kind,
        content: content.slice(pos, end),
      });
      cursor = end;
      pos = end;
      continue;
    }

    // Unknown / unresolved token — render as a single "mention" span that
    // the consumer can style differently (or fall back to plain text).
    const wsMatch = content.slice(pos + 1).search(/\s|$/);
    const tokenEnd = wsMatch === -1 ? content.length : pos + 1 + wsMatch;
    if (tokenEnd > pos + 1) {
      flushText(pos);
      parts.push({
        type: "mention",
        mentionType: ch === "@" ? "product" : "asset",
        unresolved: true,
        content: content.slice(pos, tokenEnd),
      });
      cursor = tokenEnd;
      pos = tokenEnd;
    } else {
      pos += 1;
    }
  }

  flushText(content.length);
  return parts;
}
