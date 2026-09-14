/**
 * The domain Meta shows in an ad's link row, derived from where the ad actually
 * goes.
 *
 * ⚠️ NO FALLBACK ON PURPOSE. A plausible-looking placeholder domain would be
 * indistinguishable from a real destination, defeating the one surface that
 * exists to show where an ad actually goes. An empty result is the honest
 * answer and callers must render it as something the owner has to fix, never
 * as a domain.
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
