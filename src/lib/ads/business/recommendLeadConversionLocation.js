/**
 * recommendLeadConversionLocation — Blot's call on WHERE a lead is captured.
 *
 * Two Meta lead paths, each with a real tradeoff (BLOT-OBJECTIVE-COVERAGE-AUDIT.md):
 *   - WEBSITE: the lead form lives on the advertiser's landing page; Meta
 *     optimizes toward the on-site LEAD pixel event. You OWN the lead data and
 *     build a retargeting pool, and the page can sell harder — but it needs a
 *     real landing page AND an installed pixel, and mobile completion is lower.
 *   - INSTANT_FORM: Meta's native in-ad form. No website needed, highest mobile
 *     completion, fastest to launch — but the lead lives inside Meta (needs a
 *     CRM/CAPI sync to act on) and only needs a connected Facebook page.
 *
 * Deterministic recommendation, not a hard rule: the user can override it in the
 * review tab. Blot recommends WEBSITE only when the advertiser actually has the
 * infrastructure to own the data (landing page + pixel); otherwise Instant Form
 * is the faster, higher-completion default that also works with no website.
 *
 * @param {{ hasPixel?: boolean, hasLandingPage?: boolean }} signals
 * @returns {{ location: "WEBSITE"|"INSTANT_FORM", rationale: string }}
 */
export function recommendLeadConversionLocation({ hasPixel = false, hasLandingPage = false } = {}) {
  if (hasPixel && hasLandingPage) {
    return {
      location: "WEBSITE",
      rationale:
        "You have a landing page and a pixel, so a website lead form lets you own the lead data, retarget non-converters, and let the page sell before the ask.",
    };
  }
  return {
    location: "INSTANT_FORM",
    rationale: hasLandingPage
      ? "No pixel is installed to optimize a website lead form, so a Meta Instant Form launches now with higher mobile completion. Install the pixel later to switch to a website form and own the data."
      : "A Meta Instant Form needs no website and gives the highest mobile completion, so it is the fastest way to start collecting leads. Sync the leads to your CRM to follow up.",
  };
}
