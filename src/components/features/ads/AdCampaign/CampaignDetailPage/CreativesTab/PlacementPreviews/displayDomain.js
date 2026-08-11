/**
 * The domain Meta shows in an ad's link row, derived from where the ad actually
 * goes.
 *
 * ⚠️ NO FALLBACK ON PURPOSE. This used to read the brand's domain and fall back
 * to the literal string "yourbrand.com", which broke twice over: the preview
 * showed a plausible-looking domain that was not the ad's destination, and an
 * unset destination was indistinguishable from a real one. A NomoHaus ad whose
 * Destination read nomohaus.com previewed as YOURBRAND.COM, so the preview could
 * not help catch a wrong destination — the exact thing it exists to show.
 *
 * An empty result is the honest answer and callers must render it as something
 * the owner has to fix, never as a domain.
 *
 * @param {string|null|undefined} destinationUrl — the ad's landing url
 * @returns {string} the bare host, uppercase-free, or "" when there is none
 */
export function displayDomain(destinationUrl) {
  const raw = typeof destinationUrl === "string" ? destinationUrl.trim() : "";
  if (!raw) return "";
  // Accept what people paste: "nomohaus.com", "www.nomohaus.com/leo-bed",
  // "https://nomohaus.com?utm=x". URL needs a protocol, so add one when absent.
  const withProtocol = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`;
  let host;
  try {
    host = new URL(withProtocol).hostname;
  } catch {
    // Not parseable as a url. Returning "" would claim there is no destination
    // when there is one, so hand back the raw text and let the row show it.
    return raw.replace(/^www\./i, "").toLowerCase();
  }
  return host.replace(/^www\./i, "").toLowerCase();
}
