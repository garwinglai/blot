/**
 * Shot-type menus per BUSINESS TYPE — what a good ad actually looks like for
 * what this company sells.
 *
 * Why this exists: the single REGISTERS list every ad was steered toward is
 * ecommerce-only. Every entry assumes a physical object you can photograph, down
 * to the examples ("going into the wash", "absorbing", "folding down"). Handed
 * that menu, a SaaS ad has nowhere to go, so the model resolves it the only way
 * it can — a person looking stressed at a laptop — and produces the same shot
 * every time regardless of the angle. Hooks like "Launch in 60 seconds" then read
 * as meaningless, because the picture is not showing the thing being claimed.
 *
 * Software advertising is a different craft, not a worse-lit version of the same
 * one. The convention is a claim in the top third with the actual interface
 * filling the lower half, often tilted or in a minimal device frame; annotation
 * in ONE accent colour and at most three callouts; a before/after when the
 * category itself is unfamiliar. Designed compositions, vector marks, and chat
 * or notification fragments do work that a photograph cannot.
 *
 * Research: grafit.agency B2B SaaS ad design formats; screenhance.com on device
 * frames and feature screenshots ("minimal frames, attention on the UI inside");
 * adlibrary.com 2026 SaaS teardowns; brandbird.app on annotation limits.
 *
 * These are a MENU and a starting point, never a lock — the same contract the
 * ecommerce registers already have. Forcing a register is how every ad became a
 * studio packshot.
 */

/** Physical goods you can photograph. The original list, unchanged. */
export const ECOMMERCE_REGISTERS = [
  "problem moment - the situation the buyer is stuck in, with the product solving it in frame",
  "before / after - the old way on one side, this on the other, same room and same light "
  + "so only the outcome differs",
  "payoff in use - someone actually using it where they would really use it, mid-moment",
  "demo / proof - the product doing the thing it claims (going into the wash, absorbing, "
  + "folding down, being carried one-handed)",
  "in-situ - the product living in a real room it belongs in, styled but honest",
  "UGC - handheld phone-camera feel, imperfect light, looks shot by a customer",
  "studio packshot - product alone on a seamless coloured sweep. ONLY when the product's own "
  + "LOOK is the entire argument. It shows nothing and proves nothing, so it is the exception, "
  + "never the default",
];

/**
 * SaaS / B2B software. The product is a SCREEN, so the interface is the hero and
 * most of these are DESIGNED compositions rather than photographs. A stock photo
 * of someone at a laptop is the failure mode, not a register.
 */
export const SAAS_REGISTERS = [
  "interface hero - the claim set large in the top third, ONE panel of the real product filling "
  + "the lower half, cropped close in a minimal device frame. Crop IN until the words on the "
  + "screen are readable on a phone; a full desktop shrunk to fit proves nothing. The default, "
  + "and the one that actually shows the thing being claimed",
  "one card, close up - a single piece of real product chrome — a suggestion card, a result "
  + "panel, an approval prompt — filling most of the frame with its real text legible and one "
  + "accent button. The strongest and most under-used shot in software advertising: it shows the "
  + "product doing the exact thing the headline claims, and nothing competes with it",
  "annotated screen - one region of the interface called out with a single accent colour and a "
  + "short label or arrow. At most THREE callouts, ideally one. Use when the value is a specific "
  + "feature the eye would otherwise miss",
  "before / after workflow - the messy old way against the product's way, side by side: a "
  + "spreadsheet mess vs a clean dashboard, twelve tabs vs one screen. Use when the category "
  + "itself is unfamiliar and a bare screenshot would not land",
  "conversation - a chat thread, message bubbles, a prompt being typed, a notification arriving. "
  + "Vector-clean, not a photo of a phone. Strong when the product IS a conversation or an "
  + "assistant, and it shows the product working in the reader's own language",
  "the output - what the product produced rather than the product itself: the finished report, "
  + "the campaign that shipped, the invoice that got paid, the chart that moved. Use when the "
  + "outcome is more legible than the interface",
  "big type on brand colour - the claim alone, set large on a flat brand field, with at most a "
  + "small mark or fragment of UI. Use when the sentence is the whole argument (a number, a "
  + "guarantee, a price) and any picture would only decorate it",
  "diagram / vector - a simple designed schematic of the before-and-after or the flow, in brand "
  + "colours with clean geometry. Never a photorealistic scene",
  "founder / talking head - a real person addressing the camera, handheld feel. ONLY with a real "
  + "person to depict; never invent a founder",
];

/**
 * Consumer mobile apps. Closer to SaaS but the phone IS the product surface, and
 * app ads live or die on showing the screen at a size where it can be read.
 */
export const APP_REGISTERS = [
  "phone in frame - the app's real screen inside a clean phone frame, large enough to read, "
  + "claim above or beside it",
  "screen sequence - two or three consecutive app screens showing a task getting done, left to "
  + "right, so the flow is the argument",
  "in-the-moment - a hand holding the phone where the app is actually used (in the gym, on the "
  + "train, at the till), the screen still legible",
  "conversation - notifications, chat bubbles, a streak or a reminder arriving. Vector-clean",
  "the result - what using the app produced: the run completed, the streak, the money saved, "
  + "the booking confirmed",
  "big type on brand colour - the claim alone with a small app mark, when the sentence carries it",
];

/**
 * Local and in-person services. There is a real place, real people and real
 * work — so this is the one non-ecommerce type where PHOTOGRAPHY is the default,
 * and trust signals matter more than product beauty.
 */
export const LOCAL_SERVICE_REGISTERS = [
  "the work being done - the actual service mid-job, hands and tools visible, real premises",
  "before / after - the genuine result of the work, same framing and light on both sides",
  "the person - the owner or practitioner, real and recognisable, in their own space. This is "
  + "who the customer is actually hiring",
  "the place - the shop, studio, van or clinic as it really looks, so a local recognises it",
  "the customer's moment - the relief or pleasure at the point the job is finished",
  "big type with a local proof - the claim plus something concrete and checkable (years in "
  + "business, the neighbourhood served, a real rating). Never invent the proof",
];

/**
 * Resolve a business type from whatever the brand kit knows. Deliberately
 * conservative: ECOMMERCE is the fallback because it is the existing behavior,
 * so an unrecognised business is no worse off than before this file existed.
 *
 * @param {Object} args
 * @param {string} [args.industry] — brand kit industry / category text
 * @param {boolean} [args.hasProductPhoto] — a real product photo is in hand
 * @returns {"saas"|"app"|"local_service"|"ecommerce"}
 */
export function resolveBusinessType({ industry, hasProductPhoto = true } = {}) {
  const t = String(industry || "").toLowerCase();

  if (/\b(saas|b2b|software|platform|dashboard|api|crm|analytics|automation|tool)\b/.test(t)) return "saas";
  if (/\b(app|mobile app|ios|android|game)\b/.test(t)) return "app";
  if (/\b(salon|barber|dentist|clinic|plumb|electric|hvac|landscap|cleaning|repair|restaurant|cafe|gym|studio|local|contractor|roofing|auto)\b/.test(t)) {
    return "local_service";
  }
  if (/\b(ecommerce|e-commerce|retail|apparel|clothing|beauty|skincare|supplement|furniture|jewel|food|beverage|pet)\b/.test(t)) {
    return "ecommerce";
  }

  // No usable industry text. A business with no product photo is far more likely
  // to be selling something intangible than to be an ecommerce brand that simply
  // hasn't uploaded a picture — and the ecommerce menu is actively wrong there,
  // since every entry asks for an object that does not exist.
  return hasProductPhoto ? "ecommerce" : "saas";
}

const BY_TYPE = {
  ecommerce: ECOMMERCE_REGISTERS,
  saas: SAAS_REGISTERS,
  app: APP_REGISTERS,
  local_service: LOCAL_SERVICE_REGISTERS,
};

/** The register menu for a business type. Falls back to ecommerce. */
export function registersForBusinessType(type) {
  return BY_TYPE[type] || ECOMMERCE_REGISTERS;
}

/**
 * Just the register NAMES for a business type — the vocabulary used to assign each
 * ad in a set its starting shot, and to offer a user shot kinds on a redraw.
 *
 * ⚠️ This exists because the rotation used to be hardcoded to the ECOMMERCE names
 * while the MENU was business-typed. A SaaS ad was handed the software menu
 * ("interface hero", "one card close up", "the output") and then told 'your slot in
 * the set is "problem moment", so start there' — a register that appears nowhere on
 * the menu it was given. So every SaaS set resolved to the ecommerce rotation
 * anyway: ad 0 "problem moment" came back as a person overwhelmed at a desk, ad 1
 * "before / after" as a split-screen comparison, regardless of the angle. The
 * software menu was live and unreachable at the same time.
 *
 * The packshot is dropped for the same reason it sits last in the ecommerce menu:
 * it is the deliberate exception, never something to assign or suggest.
 */
export function registerNamesForBusinessType(type) {
  return registersForBusinessType(type)
    .map((r) => r.split(" - ")[0].trim())
    .filter((n) => !n.startsWith("studio packshot"));
}

/**
 * One line of craft guidance that goes with the menu. Photography is the right
 * default for physical goods and for local services; it is the WRONG default for
 * software, where the convention is a designed composition and a photorealistic
 * "person at a laptop" is the thing to avoid.
 */
// ⚠️ POSITIVE PHRASING ONLY. Both Google's own image-generation guidance and Fal's
// nano-banana guide say the same thing: describe what the frame contains, because a
// named exclusion is still a named thing and diffusion models draw it. The SaaS
// entry here used to end with "no generic person at a laptop, no smiling team, no
// anonymous office" — and the ad it produced was a person at a laptop.
//
// It also used to carry a legibility rule ("THE INTERFACE MUST BE READABLE") that
// directly contradicted two other blocks in the same prompt: the productless
// opening said not to show an interface at all, and the frame exclusions said to
// throw any busy screen out of focus. Three orders about the single most important
// element of a software ad, so the model committed to none of them and drew
// something vaguely screen-shaped. There is now exactly ONE screen rule and it
// lives here, stated as what to show.
export const CRAFT_BY_TYPE = {
  ecommerce: "Photorealistic and professionally lit.",
  local_service: "Photorealistic and honest — real premises and real people.",
  // The middle of two failure modes: "photorealistic and professionally lit" gave a
  // stock person at a laptop; correcting it to "designed, vector marks" swung to
  // cartoon illustration. What works is real photographic hardware carrying a real,
  // readable interface, with designed type over it.
  saas: "Real photographic hardware — an actual screen, laptop or phone, shot cleanly — with "
    + "sharp designed type and brand-coloured chrome laid over it. Show ONE area of the "
    + "interface: a single panel, card or message thread, cropped close and large enough to "
    + "read on a phone, holding only a few real words.",
  app: "The app's real screen in a clean device frame, cropped large enough to read on a phone, "
    + "with crisp type and flat brand colour.",
};
