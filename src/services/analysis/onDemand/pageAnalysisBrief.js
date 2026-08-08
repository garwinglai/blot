/**
 * One definition of what it means to read a landing page professionally.
 *
 * Blot opens pages in four places: before a campaign launches, when the owner pastes a URL in
 * chat, inside the analysis of a live campaign, and on demand while discussing one. Each had
 * grown its own idea of what a page defect is, so the same URL could come back "fine" from one
 * surface and carry five problems from another. That reads as guessing.
 *
 * So the STANDARD lives here, once, and every surface reads against it. What varies is only:
 *   - the SITUATION (nothing spent yet / a measured leak / the owner just asked)
 *   - the CONTEXT available (what the campaign sells, what its ads promised, where it leaks)
 *
 * Depth does not vary. A page is judged the same way whether Blot is about to spend money on
 * it or explaining why money was already lost.
 */

export const PAGE_SITUATIONS = {
  // About to spend. Nothing is lost yet and every fix is still free.
  PRE_LAUNCH: "pre_launch",
  // Money already spent and the funnel is leaking at or past this page.
  DIAGNOSING: "diagnosing",
  // The owner pointed at a page and asked for a read.
  OWNER_ASKED: "owner_asked",
};

// What the page has to offer as a next step, per objective. A leads page with no form is as
// fatal as a sales page with no price, and a check written only in sales language misses it.
function conversionAction(objective) {
  const o = String(objective || "").toUpperCase().replace(/^OUTCOME_/, "");
  if (o === "LEADS") return "a form, or an obvious way to enquire or book";
  if (o === "SALES") return "a price and an obvious way to buy";
  if (o === "TRAFFIC") return "the thing the ad promised, reachable without hunting for it";
  if (o === "APP_PROMOTION") return "an obvious way to get the app";
  return "one obvious next step";
}

const SITUATION_FRAMING = {
  [PAGE_SITUATIONS.PRE_LAUNCH]:
    "Nothing has been spent yet. You are the last check before this campaign starts paying for clicks, so lead with anything that would waste the budget outright (the page sells something else, there is no way to convert, the page is broken). Every fix is free right now, which will not be true tomorrow.",
  [PAGE_SITUATIONS.DIAGNOSING]:
    "This campaign has already spent money and is leaking at or past this page. Your job is to explain THIS leak from what you can actually see on the page, not to review the page in general. Tie what you find to the stage that is losing people.",
  [PAGE_SITUATIONS.OWNER_ASKED]:
    "The owner asked for your read. Give them the professional review: what is working, what is costing them, and what you would change first. Be direct and specific rather than exhaustive.",
};

/**
 * The shared instruction block for reading a page. Callers append their own OUTPUT rules
 * (structured findings, advisory routing, chat prose) — this covers only how to READ.
 *
 * @param {Object} params
 * @param {string} params.situation      one of PAGE_SITUATIONS
 * @param {Object} [params.campaign]     what the ads sell + promise, when known
 * @param {string} [params.campaign.objective]
 * @param {string} [params.leakNote]     the funnel stage that is leaking, when known
 * @param {boolean} [params.partialView] true when only part of the page was captured
 * @returns {string}
 */
export function buildPageAnalysisBrief({ situation, campaign = null, leakNote = null, partialView = false, hasVision = true }) {
  // Whether MATCH is even answerable. Without knowing what the ads sell and what it costs there
  // is nothing to compare the page against — and the failure mode to avoid is the model reading
  // a price OFF the page and reporting it as verified, which looks like a check and is not one.
  const hasContext = !!campaign && Object.values(campaign).some((v) => v != null && v !== "");
  return [
    hasVision
      ? "You are a senior media buyer reading the page a campaign's clicks land on. You can SEE the page (a full-page screenshot, top to bottom, section 1 = above the fold) and read its text. Judge it the way someone who spends money on traffic judges it: will this page turn a paid, cold visitor into a customer."
      : "You are a senior media buyer reading the page a campaign's clicks land on. You have its TEXT ONLY, in page order — no screenshot. Judge it the way someone who spends money on traffic judges it: will this page turn a paid, cold visitor into a customer.",
    "",
    "WHAT DECIDES THAT — work through each, and only report what you can actually see:",
    hasContext
      ? "1. MATCH. Does the page deliver what the ad promised: the same product, the same offer, the same claim, the same price. A visitor who clicks an ad and lands on something different leaves immediately, and this is the single most expensive defect there is."
      : "1. MATCH — YOU CANNOT CHECK THIS. Nobody has told you what these ads sell or what the product costs, so you have nothing to compare the page against. Do NOT infer it from the page and then report it as verified: reading a price off the page proves only that the page has a price. If the page is plainly selling one specific thing, END your reply with one short line saying you couldn't check that it matches what they're actually selling, and that naming the product lets you check it. Skip that line for a homepage or anything that isn't selling a single thing.",
    `2. THE OFFER. Is it obvious what this is, what it costs, and why it is worth it, without scrolling or hunting.`,
    `3. THE ACTION. Is there ${conversionAction(campaign?.objective)}, and is it obvious. One clear action beats several competing ones.`,
    "4. TRUST. Reviews, guarantees, returns, real photos, anything that answers 'why should I believe you' — present at the point where a visitor decides, not buried at the bottom.",
    "5. FRICTION. Anything that makes a visitor work, wait, or hesitate: a wall of text before the point, a form asking more than it needs, an interstitial, unclear shipping or pricing, a slow-looking page.",
    "6. BLOCKERS. An error page, a holding page, a login wall, an empty page, or a page that plainly is not the one these ads should point at.",
    "",
    SITUATION_FRAMING[situation] || SITUATION_FRAMING[PAGE_SITUATIONS.OWNER_ASKED],
    leakNote ? `The measured leak: ${leakNote}` : "",
    "",
    "HOW TO REPORT IT:",
    "- Cite what you actually saw, and where ('the price and Add to Cart sit three screens down, under the brand story'). A finding a stranger could have written without opening the page is not worth reporting.",
    "- Every finding needs the concrete fix. Not 'strengthen the offer' — say what to change it to.",
    "- Finding NOTHING is a real and common answer. Say so plainly rather than manufacturing something. Padding a good page with filler teaches the owner to skim past the findings that matter.",
    "- Rank by money: what costs the most goes first.",
    "- Never invent a price, a claim, a review, or anything else that is not on the page.",
    !hasVision
      ? "- You CANNOT see the layout. Never claim anything is 'above the fold', 'buried', or 'below the fold', and make no visual or design judgment. Position in the text is weak evidence of position on the page, so do not lean on it."
      : partialView
        ? "- You were shown only PART of this page. Judge the layout only from the sections you actually got, lean on the text for the rest, and never call something missing when you were not shown where it would be."
        : "",
    "- The owner makes the change themselves. Blot cannot edit their page, so give them the fix rather than offering to do it.",
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * The context block: what these ads sell and promise, so the MATCH check is possible at all.
 * Returns "" when nothing is known — a page read without campaign context is still worth doing,
 * it just cannot judge the match.
 */
export function buildCampaignContextBlock(campaign) {
  if (!campaign) return "";
  const entries = Object.entries(campaign).filter(([, v]) => v != null && v !== "");
  if (!entries.length) return "";
  return [
    "## WHAT THESE ADS SELL AND PROMISE",
    JSON.stringify(Object.fromEntries(entries), null, 2),
    "",
    "Check the page against this. A mismatch between it and the page is a finding, and usually the most expensive one.",
  ].join("\n");
}

const MODEL_TILE_CAP = 6;

/**
 * The full text handed to a chat model alongside a page's screenshot sections. Shared by the
 * in-chat tools (inspect_website, inspect_landing_page) so they read a page to the same
 * standard and only their framing differs.
 */
export function buildPageModelText({ intro, situation, campaign = null, leakNote = null, tiles = [], markdown, markdown_truncated = false, tiles_truncated = false }) {
  const partialView = tiles_truncated || !tiles.length;
  return [
    intro,
    tiles.length
      ? `A full-page screenshot is attached in ${tiles.length} top-to-bottom section${tiles.length === 1 ? "" : "s"} (section 1 = above the fold)${tiles_truncated ? ", and the page continues past the last one" : ""}.`
      : "No screenshot came back, so work from the text alone and make no claims about layout.",
    "",
    buildPageAnalysisBrief({ situation, campaign, leakNote, partialView, hasVision: tiles.length > 0 }),
    "",
    buildCampaignContextBlock(campaign),
    markdown_truncated ? "\n(The page text below is truncated to the top of the page. The screenshot covers the rest.)" : "",
    "",
    "## PAGE TEXT",
    markdown || "(no text extracted — read the screenshot)",
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * The multimodal tool payload: the text above, then each screenshot section as an image part.
 * `media` is what ai@6 + @ai-sdk/anthropic render as image blocks from a tool result.
 */
export function buildPageModelContent(text, tiles = []) {
  return {
    type: "content",
    value: [
      { type: "text", text },
      ...tiles.slice(0, MODEL_TILE_CAP).map((tile) => ({
        type: "media",
        data: Buffer.from(tile).toString("base64"),
        mediaType: "image/jpeg",
      })),
    ],
  };
}
