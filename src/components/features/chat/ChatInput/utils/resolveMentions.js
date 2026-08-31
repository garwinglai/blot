/**
 * Mention scanning + resolution.
 *
 * Two consumers share this logic:
 *   - ChatInputTextOverlay needs ordered segments to render resolved vs
 *     unresolved tokens with different styles (and to correctly highlight
 *     multi-word product names like "@The Collection Snowboard: Liquid").
 *   - useChatInput.handleSubmit + useChatOrchestration.handleSend need id
 *     arrays at send time so the strategist receives DB UUIDs, not raw text.
 *
 * Both go through scanMentions for a single source of truth.
 */

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Build the label list from products + assets, sorted longest-first so
 * "Snowboard Pro" wins over "Snowboard" at the same `@` position.
 */
function buildLabels({ products = [], assets = [] }) {
  const labels = [];
  // ⚠️ `dbId` ONLY, and a product without one is not mentionable. `id` on this shape is the SHOPIFY
  // id, so the old `p.dbId || p.id` fallback would hand the strategist a non-UUID — silently
  // breaking the grounding this function exists to provide (see the header: "DB UUIDs, not raw text").
  for (const p of products) {
    if (p?.title && p.dbId) labels.push({ char: "@", label: p.title, id: p.dbId, kind: "product" });
  }
  for (const a of assets) {
    const name = a?.name || a?.file_name;
    if (name) labels.push({ char: "#", label: name, id: a.id, kind: "asset" });
  }
  labels.sort((x, y) => y.label.length - x.label.length);
  return labels;
}

/**
 * Walk text and return ordered segments:
 *   { kind: "text", start, end }
 *   { kind: "mention", start, end, char, label, resolved: true, id, type }
 *   { kind: "mention", start, end, char, label, resolved: false }
 *
 * A token boundary is whitespace-or-start before the trigger char and
 * whitespace-or-end after the label — so a label that's a prefix of another
 * (e.g. "Snowboard" vs "Snowboard Pro") doesn't false-match.
 *
 * @param {string} text
 * @param {{products?: any[], assets?: any[]}} catalog
 * @param {{skipRange?: [number, number]}} options — skipRange is the active
 *   trigger span (typing in progress); positions inside it are returned as a
 *   single text segment so the caller can render the trigger char itself.
 */
export function scanMentions(text, catalog = {}, options = {}) {
  if (!text) return [];
  const labels = buildLabels(catalog);
  const skipStart = options.skipRange?.[0] ?? -1;
  const skipEnd = options.skipRange?.[1] ?? -1;

  const segments = [];
  let pos = 0;
  let textStart = 0;

  const flushText = (end) => {
    if (end > textStart) segments.push({ kind: "text", start: textStart, end });
  };

  while (pos < text.length) {
    // The active trigger range is rendered verbatim; don't scan inside it.
    if (pos >= skipStart && pos < skipEnd) {
      pos = skipEnd;
      continue;
    }

    const ch = text[pos];
    if (ch !== "@" && ch !== "#") {
      pos += 1;
      continue;
    }

    // Token boundary on the left: start-of-string or whitespace.
    const prev = pos === 0 ? "" : text[pos - 1];
    if (prev && !/\s/.test(prev)) {
      pos += 1;
      continue;
    }

    // Try longest-label-first for this char.
    let matched = null;
    for (const entry of labels) {
      if (entry.char !== ch) continue;
      const slice = text.slice(pos + 1, pos + 1 + entry.label.length);
      if (slice !== entry.label) continue;
      const after = text[pos + 1 + entry.label.length];
      if (after !== undefined && !/\s/.test(after)) continue;
      matched = entry;
      break;
    }

    if (matched) {
      flushText(pos);
      const end = pos + 1 + matched.label.length;
      segments.push({
        kind: "mention",
        start: pos,
        end,
        char: matched.char,
        label: matched.label,
        resolved: true,
        id: matched.id,
        type: matched.kind,
      });
      pos = end;
      textStart = end;
      continue;
    }

    // No known label matched — capture as an unresolved token (trigger char
    // through to next whitespace).
    const wsMatch = text.slice(pos + 1).search(/\s|$/);
    const tokenEnd = wsMatch === -1 ? text.length : pos + 1 + wsMatch;
    if (tokenEnd > pos + 1) {
      flushText(pos);
      segments.push({
        kind: "mention",
        start: pos,
        end: tokenEnd,
        char: ch,
        label: text.slice(pos + 1, tokenEnd),
        resolved: false,
        id: null,
        type: ch === "@" ? "product" : "asset",
      });
      pos = tokenEnd;
      textStart = tokenEnd;
    } else {
      // Bare `@` or `#` with nothing after — treat as text.
      pos += 1;
    }
  }

  flushText(text.length);
  return segments;
}

/**
 * Rebuild mention id-arrays from the final text. Used at submit time.
 */
export function resolveMentionsFromText(text, catalog = {}) {
  const result = { products: [], assets: [] };
  if (!text) return result;
  for (const seg of scanMentions(text, catalog)) {
    if (seg.kind !== "mention" || !seg.resolved) continue;
    if (seg.type === "product") result.products.push(seg.id);
    else if (seg.type === "asset") result.assets.push(seg.id);
  }
  // De-dupe (same `@Snowboard` token cited twice).
  result.products = Array.from(new Set(result.products));
  result.assets = Array.from(new Set(result.assets));
  return result;
}

/**
 * Surface unresolved tokens from the text — used by ChatInput to warn the
 * user inline. Returns an array of `{char, label}` for tokens that look like
 * mentions but don't match anything in the catalog.
 */
export function findUnresolvedMentions(text, catalog = {}) {
  if (!text) return [];
  const out = [];
  for (const seg of scanMentions(text, catalog)) {
    if (seg.kind === "mention" && !seg.resolved && seg.label) {
      out.push({ char: seg.char, label: seg.label });
    }
  }
  return out;
}
