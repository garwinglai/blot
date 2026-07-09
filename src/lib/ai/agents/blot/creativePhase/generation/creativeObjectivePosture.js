/**
 * creativeObjectivePosture — the objective's stance for CREATIVE generation.
 *
 * The ad's JOB differs by objective: a sales ad drives a purchase, a leads ad
 * drives a signup, a traffic ad earns a click to a destination, an awareness ad
 * builds recall, an engagement ad invites interaction. Without this, the copy +
 * image prompts assume a purchase funnel for every objective — a reach campaign
 * gets SHOP_NOW ads written to "kill purchase fear," which fights its own goal.
 *
 * This is the creative counterpart to the analyzer's objectiveProfiles.js: a
 * small, deterministic map of what the ad is trying to make happen, so the
 * copy/image prompts can steer to it. It does NOT fork the copy frameworks
 * (HPPA's slots stay) — it reframes the ASK, the CTA set, and the visual goal
 * for the objective. Accepts Blot short ("TRAFFIC") or Meta ("OUTCOME_TRAFFIC").
 *
 * Default is SALES: unknown/absent objective preserves the legacy purchase-funnel
 * behavior byte-for-byte, so existing sales plans are unaffected.
 */

const POSTURES = {
  SALES: {
    label: "Sales",
    drives: "a purchase on the site",
    cta_guidance:
      "SHOP_NOW / ORDER_NOW for a product-aware audience; LEARN_MORE / SEE_MORE for a colder problem-aware one; GET_OFFER only when a real promotion exists.",
    ask_framing:
      "The ASK drives the purchase — carry a guarantee or risk-reversal when the brand offers one, it kills buying fear.",
    visual_emphasis:
      "Show the reason to BUY: the product in use, the after-state it delivers, or the problem it ends.",
  },
  LEADS: {
    label: "Leads",
    drives: "a form fill or signup (the lead), not a sale",
    cta_guidance:
      "SIGN_UP / SUBSCRIBE / GET_QUOTE / APPLY_NOW / GET_STARTED. Never SHOP_NOW or ORDER_NOW — there is no purchase step here.",
    ask_framing:
      "The ASK drives the signup, not a sale — lower the friction of handing over info: what they get for signing up, how little it takes.",
    visual_emphasis:
      "Show the VALUE of signing up — the outcome or offer they unlock — not a checkout moment.",
  },
  TRAFFIC: {
    label: "Traffic",
    drives: "a click through to the destination",
    cta_guidance:
      "LEARN_MORE / SEE_MORE (WATCH_MORE for video). Never SHOP_NOW or ORDER_NOW — the goal is the click, not a purchase.",
    ask_framing:
      "The ASK earns the CLICK — make the destination worth the tap (tease what they'll find). Do NOT push a purchase; there is no buy step in this ad.",
    visual_emphasis:
      "Spark curiosity — make the viewer want to see what's on the other side. Tease, don't hard-sell.",
  },
  AWARENESS: {
    label: "Awareness",
    drives: "reach and recall — being remembered",
    cta_guidance:
      "LEARN_MORE at most. No conversion CTA — the ad's job is memory, not a click or a sale.",
    ask_framing:
      "There is NO hard ASK — the ad's job is to be distinctive and memorable, not to convert. Don't push an action.",
    visual_emphasis:
      "Be DISTINCTIVE and brand-linked — a bold image that sticks in memory, not a conversion scene.",
  },
  ENGAGEMENT: {
    label: "Engagement",
    drives: "a reaction, comment, share, or video view",
    cta_guidance:
      "LEARN_MORE / WATCH_MORE. The goal is interaction with the content, not a purchase.",
    ask_framing:
      "The ASK invites INTERACTION — a reaction, a comment, watching the video — not a purchase.",
    visual_emphasis:
      "Be engaging and relatable — content people want to react to or watch, not a straight product ad.",
  },
};

export function creativeObjectivePosture(objective) {
  if (!objective) return POSTURES.SALES;
  const key = String(objective).toUpperCase().replace(/^OUTCOME_/, "");
  return POSTURES[key] || POSTURES.SALES;
}

/** True for the upper-funnel objectives (no purchase/lead) — convenience. */
export function isUpperFunnelPosture(objective) {
  const key = String(objective || "").toUpperCase().replace(/^OUTCOME_/, "");
  return key === "TRAFFIC" || key === "AWARENESS" || key === "ENGAGEMENT";
}
