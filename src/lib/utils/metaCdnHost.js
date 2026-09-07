/**
 * The only hosts we will fetch competitor creative from.
 *
 * ⚠️ ONE LIST, BECAUSE TWO ROUTES FETCH ARBITRARY URLS ON THE CALLER'S SAY-SO.
 * The research proxy streams a url back to the browser and reference-upload
 * stores one in our bucket — both take the url from the request, so both are an
 * open proxy / SSRF hole the moment their allowlists disagree. They disagreed by
 * construction while each carried its own copy.
 *
 * Matches the apex and any subdomain of Meta's content CDNs.
 */
const ALLOWED_HOST = /(^|\.)(cdninstagram\.com|fbcdn\.net)$/i;

/** True when `url` is a well-formed http(s) url on a Meta content CDN. */
export function isMetaCdnUrl(url) {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    return ALLOWED_HOST.test(parsed.hostname);
  } catch {
    return false;
  }
}
