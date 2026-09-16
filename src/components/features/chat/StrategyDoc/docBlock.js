/**
 * The fenced blocks a strategy document is drawn with: ```blot-<kind> holding JSON the
 * server worked out (see lib/ads/campaignFlow/prompt/strategyDoc). Pure.
 */

/** The block's kind from a code element's class, or null for any other code block. */
export function docBlockKind(className) {
  const cls = Array.isArray(className) ? className.join(" ") : String(className || "");
  return cls.match(/\blanguage-blot-([a-z]+)\b/)?.[1] || null;
}

/** The block's data, or null while it is still arriving or if it is not a data object. */
export function parseDocBlock(raw) {
  try {
    const data = JSON.parse(String(raw || "").trim());
    return data && typeof data === "object" && !Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
}
