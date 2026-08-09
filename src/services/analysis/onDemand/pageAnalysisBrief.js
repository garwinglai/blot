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

import { PAGE_SECTION_CAP } from "./imageBytes";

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

// The campaign fields that make MATCH answerable. `objective` is deliberately NOT one of them:
// knowing a campaign optimizes for SALES says nothing about what the page should be selling, so
// an objective-only context used to flip the check on and the model would answer "does the page
// match the ad" from the page alone — which proves only that the page is self-consistent.
const MATCH_GROUNDING_FIELDS = ["selling", "what_it_is", "price", "ad_promise", "campaign_goal", "audience"];

function hasMatchGrounding(campaign) {
  if (!campaign) return false;
  return MATCH_GROUNDING_FIELDS.some((k) => campaign[k] != null && campaign[k] !== "");
}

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
 * @param {string} [params.contextNote]  for callers whose campaign context reaches the model by
 *   another route (the analyzer ships the product, the plan, and the ad creatives in its own fact
 *   sheet). Names where to find it, and turns the MATCH check back ON. Without this the brief
 *   would tell the single best-informed surface in the product that it knows nothing.
 * @param {boolean} [params.structuredOutput] true when the caller wants JSON, not prose — drops
 *   the instructions that only make sense when writing a reply to a person.
 * @returns {string}
 */
export function buildPageAnalysisBrief({
  situation,
  campaign = null,
  leakNote = null,
  partialView = false,
  hasVision = true,
  contextNote = null,
  structuredOutput = false,
  viewports = ["mobile"],
}) {
  const hasDesktop = viewports.includes("desktop");
  const hasMobile = viewports.includes("mobile");
  // Whether MATCH is even answerable. Without knowing what the ads sell and what it costs there
  // is nothing to compare the page against — and the failure mode to avoid is the model reading
  // a price OFF the page and reporting it as verified, which looks like a check and is not one.
  const hasContext = !!contextNote || hasMatchGrounding(campaign);
  return [
    hasVision
      ? "You are a senior media buyer reading the page a campaign's clicks land on. You can SEE the page and read its text. Judge it the way someone who spends money on traffic judges it: will this page turn a paid, cold visitor into a customer."
      : "You are a senior media buyer reading the page a campaign's clicks land on. You have its TEXT ONLY, in page order — no screenshot. Judge it the way someone who spends money on traffic judges it: will this page turn a paid, cold visitor into a customer.",
    // The two viewports fail in different ways, and a section number is meaningless until you know
    // which device it belongs to. Both are shown as numbered sections of roughly one screen each,
    // so "section 1" is literally the first thing a visitor sees on that device.
    hasVision && hasDesktop && hasMobile
      ? "You are shown the page TWICE: once ON A PHONE and once ON A DESKTOP, each sliced top to bottom into numbered sections of roughly one screen (section 1 is what a visitor sees when the page opens, before any scrolling). They are labelled, and the section numbers restart for each device."
      : hasVision
        ? `You are shown the page as it renders ON A ${hasDesktop ? "DESKTOP" : "PHONE"}, sliced top to bottom into numbered sections of roughly one screen (section 1 is what a visitor sees when the page opens, before any scrolling).`
        : "",
    // Meta traffic is overwhelmingly phone traffic, so the phone is the real page. Saying this out
    // loud stops the model treating a stacked mobile column as "cluttered", and stops it spending
    // the owner's attention on a desktop nit when the phone view is where the money is.
    hasVision && hasMobile && hasDesktop
      ? "WEIGH THE PHONE HEAVIER. Nearly everyone who clicks a Meta ad is on a phone, so a phone problem costs real money and the same problem on desktop costs a fraction of it. Report BOTH — desktop breaks in ways a phone never shows you (a collapsed nav, a hero that eats the whole screen, a buy button stranded off to one side) — but rank a phone problem above a desktop one, and never repeat the same finding twice just because it appears on both. When it appears on both, say so once and attach it to the phone."
      : hasVision && hasMobile
        ? "Judge it AS A PHONE PAGE. Nearly everyone who clicks a Meta ad is on a phone, so this capture is the page as it really gets seen — not a shrunken desktop site. Scrolling is cheap on a phone; making someone hunt is not."
        : "",
    "",
    "WHAT DECIDES THAT — work through each, and only report what you can actually see:",
    hasContext
      ? `1. MATCH. Does the page deliver what the ad promised: the same product, the same offer, the same claim, the same price. A visitor who clicks an ad and lands on something different leaves immediately, and this is the single most expensive defect there is.${contextNote ? ` ${contextNote}` : ""}`
      : `1. MATCH — YOU CANNOT CHECK THIS. Nobody has told you what these ads sell or what the product costs, so you have nothing to compare the page against. Do NOT infer it from the page and then report it as verified: reading a price off the page proves only that the page has a price.${structuredOutput ? "" : " If the page is plainly selling one specific thing, END your reply with one short line saying you couldn't check that it matches what they're actually selling, and that naming the product lets you check it. Skip that line for a homepage or anything that isn't selling a single thing."}`,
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
    hasVision && hasDesktop && hasMobile
      ? "- Say WHICH DEVICE each finding is about, and give the section number from that device's run of sections. A section number attached to the wrong device points the owner at the wrong part of their page."
      : "",
    "- The owner makes the change themselves. Blot cannot edit their page, so give them the fix rather than offering to do it.",
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * The context block: what these ads sell and promise, so the MATCH check is possible at all.
 * Returns "" when nothing GROUNDING is known — a page read without campaign context is still
 * worth doing, it just cannot judge the match, and printing a header over `{"objective":"SALES"}`
 * told the model it had been briefed when it hadn't.
 */
export function buildCampaignContextBlock(campaign) {
  if (!hasMatchGrounding(campaign)) return "";
  const entries = Object.entries(campaign).filter(([, v]) => v != null && v !== "");
  return [
    "## WHAT THESE ADS SELL AND PROMISE",
    JSON.stringify(Object.fromEntries(entries), null, 2),
    "",
    // These come from the owner's own product record and their live ad copy, NOT from the page.
    // That is the whole point: a page that disagrees with the record is the finding.
    "This is from the owner's own records and their live ad copy, not from the page. Check the page against it. Where the two disagree — a different product, a different price, a claim the page doesn't back up — that is a finding, and usually the most expensive one on the list.",
    campaign?.ad_promise
      ? "`ad_promise` is the actual text of the ad a visitor clicked. The page has to deliver on THAT specific sentence, not just be about the right product."
      : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * Which viewports a scrape actually came back with, worst case one or none.
 * Mobile leads: it carries the traffic, so it is the one the model reads first.
 */
export function presentViewports(viewports) {
  return VIEWPORT_ORDER.filter((k) => viewports?.[k]?.tiles?.length);
}

const VIEWPORT_ORDER = ["mobile", "desktop"];
const VIEWPORT_LABEL = { mobile: "PHONE", desktop: "DESKTOP" };

function viewportLine(key, cap) {
  const n = cap.tiles.length;
  return (
    `The page ON A ${VIEWPORT_LABEL[key]}: ${n} top-to-bottom section${n === 1 ? "" : "s"}`
    + ` of about one ${key === "mobile" ? "phone" : "desktop"} screen each, labelled "${VIEWPORT_LABEL[key]} section 1..${n}"`
    + ` (section 1 is what a visitor sees before scrolling)`
    + `${cap.tiles_truncated ? ", and the page continues past the last one" : ""}.`
  );
}

/**
 * What was cleared out of the way to photograph the page.
 *
 * Blot has to be told, for two reasons. It is looking at a page state a visitor does not land on,
 * and pretending otherwise would have it confidently describe a clear hero that is in fact behind
 * a popup. And an email capture covering the offer is a real, costly thing an ad strategist should
 * raise — silently deleting it would mean Blot never mentions it.
 *
 * A cookie banner is different from a discount popup, so this says which, and says plainly that a
 * legally-required consent notice is not worth a finding on its own.
 */
function dismissedLine(dismissed) {
  if (!dismissed?.length) return "";
  const marketing = dismissed.some((d) => /newsletter|subscribe|discount|% off|privy|klaviyo|popup/i.test(d));
  return (
    "\nNOTE ON WHAT YOU ARE SEEING: an overlay was covering this page and was dismissed before the"
    + " screenshots were taken, so a visitor's first view has it on top of section 1."
    + (marketing
      ? " It looked like an email or discount capture, not just a cookie notice — that is a real"
        + " thing to weigh, because it lands on top of the offer these ads paid for. Raise it if it"
        + " is in the way of converting."
      : " It looked like a cookie or consent notice. Those are legally required and every store has"
        + " one, so do NOT spend a finding on it unless it is genuinely blocking the whole page.")
  );
}

/**
 * The full text handed to a chat model alongside a page's screenshot sections. Shared by the
 * in-chat tools (inspect_website, inspect_landing_page) so they read a page to the same
 * standard and only their framing differs.
 *
 * @param {Object} params.viewports  { mobile: {tiles, tiles_truncated}, desktop: {...} } — either
 *   may be missing. Section numbers restart per viewport, which is why every finding has to name
 *   the device it belongs to.
 */
export function buildPageModelText({ intro, situation, campaign = null, leakNote = null, viewports = {}, markdown, markdown_truncated = false, dismissed = [] }) {
  const present = presentViewports(viewports);
  const partialView = !present.length || present.some((k) => viewports[k].tiles_truncated);
  return [
    intro,
    present.length
      ? present.map((k) => viewportLine(k, viewports[k])).join("\n")
      : "No screenshot came back, so work from the text alone and make no claims about layout.",
    dismissedLine(dismissed),
    "",
    buildPageAnalysisBrief({ situation, campaign, leakNote, partialView, hasVision: present.length > 0, viewports: present }),
    "",
    buildCampaignContextBlock(campaign),
    markdown_truncated ? "\n(The page text below is truncated to the top of the page. The screenshots cover the rest.)" : "",
    "",
    "## PAGE TEXT",
    markdown || "(no text extracted — read the screenshots)",
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * The multimodal tool payload: the text above, then each screenshot section as an image part,
 * each one preceded by a label naming its device and number. Without the labels two runs of
 * sections arrive as one undifferentiated pile and a section number means nothing.
 * `media` is what ai@6 + @ai-sdk/anthropic render as image blocks from a tool result.
 */
export function buildPageModelContent(text, viewports = {}) {
  const value = [{ type: "text", text }];
  for (const key of presentViewports(viewports)) {
    const { tiles } = viewports[key];
    tiles.slice(0, PAGE_SECTION_CAP).forEach((tile, i) => {
      value.push({ type: "text", text: `${VIEWPORT_LABEL[key]} section ${i + 1} of ${tiles.length}:` });
      value.push({ type: "media", data: Buffer.from(tile).toString("base64"), mediaType: "image/jpeg" });
    });
  }
  return { type: "content", value };
}
