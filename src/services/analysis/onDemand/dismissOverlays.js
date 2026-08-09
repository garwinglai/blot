/**
 * Get the cookie wall out of the way before Blot photographs the page.
 *
 * The problem this solves is bigger than it sounds. A consent banner is `position: fixed`, so a
 * full-page screenshot stitches it in at EVERY scroll position — it doesn't cover one section, it
 * covers a band of every section down the whole page. Measured on a real store: the banner ate the
 * headline and the "Shop now" button in section 1, then reappeared over the product grid, the
 * reviews, and the footer. Blot was being asked to judge whether a page converts while looking at
 * a privacy policy.
 *
 * It also LOCKS BODY SCROLL, so the page Blot captured was 5139px when the real page is 5808px.
 * Dismissing the banner is what makes the last 12% of the page exist at all.
 *
 * Runs as a Firecrawl `executeJavascript` action, in the page, before the screenshot is taken.
 *
 * Order matters, cheapest-and-truest first:
 *   1. CLICK the dismiss button, the way a visitor would. This leaves the page in a state real
 *      visitors actually reach, which is the state worth reviewing.
 *   2. Remove whatever survives. Belt and braces for banners with no clickable escape.
 *
 * The reason a naive "remove anything fixed with a high z-index" sweep does NOT work — and the
 * first version of this failed exactly this way — is the Popover API. A modern consent element
 * (`<csm-cookie-consent popover="manual">`, OneTrust, and friends) renders in the browser's TOP
 * LAYER: it paints above everything while reporting `position: static` and `z-index: auto`. No
 * amount of computed-style filtering finds it. You have to go at `[popover]` directly.
 */

// What counts as an overlay worth removing. Newsletter and email-capture popups are in here too:
// they cover the page just as thoroughly, and Blot is told separately that they were dismissed so
// it can still raise one as a finding rather than pretending it never saw it.
const OVERLAY_PATTERN = "cookie|consent|gdpr|ccpa|privacy|newsletter|subscribe|sign up for|discount code|10% off|15% off";

// Buttons that mean "let me see the page". Both accept and reject are fine: Blot is not agreeing
// to anything on the owner's behalf, it is getting a banner out of a screenshot.
const DISMISS_PATTERN = "^(accept|accept all|accept cookies|allow|allow all|agree|i agree|got it|ok|okay|continue|close|no thanks|reject|reject all|decline|dismiss)\\\\b";

/**
 * The script Firecrawl runs in the page. Returns a JSON array of what it dismissed, so the caller
 * can tell the model what was in the way — a page reviewed with its email popup removed is not the
 * page a visitor lands on, and Blot should be able to say so.
 */
export const DISMISS_OVERLAYS_SCRIPT = `
  const CONSENT = /${OVERLAY_PATTERN}/i;
  const DISMISS = /${DISMISS_PATTERN}/i;
  const done = [];

  // 1. Click it, like a person would. Shadow roots included: consent tools hide in them, and
  //    querySelectorAll does not cross that boundary on its own.
  const roots = [document];
  for (const el of document.querySelectorAll('*')) if (el.shadowRoot) roots.push(el.shadowRoot);
  for (const root of roots) {
    for (const b of root.querySelectorAll('button, a[role="button"], [role="button"], input[type="button"]')) {
      const label = (b.innerText || b.textContent || b.value || '').trim();
      if (!label || label.length > 24 || !DISMISS.test(label)) continue;
      const host = b.closest('[popover], [class*="cookie" i], [class*="consent" i], [class*="cmp" i], [id*="cookie" i], [id*="consent" i], [class*="modal" i], [class*="popup" i]');
      if (!host && !CONSENT.test(root.host ? root.host.tagName : '')) continue;
      try { b.click(); done.push('clicked:' + label); } catch (e) { /* keep going */ }
    }
  }

  // 2. Remove what is left. [popover] first — see the TOP LAYER note above.
  for (const el of document.querySelectorAll('[popover]')) {
    const open = el.matches(':popover-open');
    if (!open && !CONSENT.test(el.textContent || '')) continue;
    try { el.hidePopover(); } catch (e) { /* not open, or unsupported */ }
    if (CONSENT.test(el.textContent || '')) { el.remove(); done.push('removed:' + el.tagName.toLowerCase()); }
  }
  // Vendor roots, by the ids and classes the big consent platforms all set.
  for (const el of document.querySelectorAll('[id*="onetrust" i],[id*="cookiebot" i],[id*="usercentrics" i],[id*="cookie" i],[id*="consent" i],[class*="cookie-banner" i],[class*="cookie-consent" i],[class*="cmp-root" i],[id*="privy" i],[class*="klaviyo-form" i]')) {
    if (CONSENT.test(el.textContent || '')) { el.remove(); done.push('removed:' + (el.id || el.tagName).toString().slice(0, 40)); }
  }
  // Custom elements named for what they are (<csm-cookie-consent>, <cookie-banner>).
  for (const el of document.querySelectorAll('*')) {
    if (el.tagName.includes('-') && CONSENT.test(el.tagName)) { el.remove(); done.push('removed:' + el.tagName.toLowerCase()); }
  }

  // 3. Give the page its scroll back. A consent wall pins the body, and a pinned body screenshots
  //    as one screen no matter how long the page really is.
  for (const el of [document.documentElement, document.body]) {
    el.style.setProperty('overflow', 'auto', 'important');
    el.style.setProperty('position', 'static', 'important');
  }

  JSON.stringify(done);
`;

/**
 * The Firecrawl `actions` sequence: settle, dismiss, let the page reflow, then it screenshots.
 *
 * The waits are real work, not padding. Consent banners are injected by a third-party script that
 * has not run at first paint, so dismissing at 0ms dismisses nothing, and removing an element
 * takes a moment to reflow before the capture is honest.
 */
export const DISMISS_ACTIONS = [
  { type: "wait", milliseconds: 2500 },
  { type: "executeJavascript", script: DISMISS_OVERLAYS_SCRIPT },
  { type: "wait", milliseconds: 1200 },
];

/**
 * What the dismisser reported, pulled out of Firecrawl's response shape.
 * Always an array; never throws on a shape that moved.
 */
export function parseDismissed(doc) {
  try {
    const raw = doc?.actions?.javascriptReturns?.[0]?.value;
    const list = typeof raw === "string" ? JSON.parse(raw) : raw;
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}
