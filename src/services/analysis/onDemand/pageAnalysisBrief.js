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
import { thirdPartyLine } from "./thirdPartyScripts";

/**
 * Generous, because this is a backstop against a runaway paragraph breaking a card layout, not the
 * style rule. The style rule lives in each caller's schema descriptions, where overshooting costs
 * nothing — a LENGTH LIMIT IN A SCHEMA COSTS THE WHOLE READ, because Zod rejects an over-long
 * string rather than trimming it. Cuts at a sentence end when there is one nearby, so a trimmed
 * finding still reads as something Blot wrote rather than something that ran out of room.
 *
 * Lives here because every surface that turns a page read into findings needs it, and it was
 * previously stranded in the pre-launch check — the one caller that is not shared.
 */
export const FINDING_CHARS = 320;

export function clampSentence(text, limit = FINDING_CHARS) {
  const s = String(text || "").trim();
  if (s.length <= limit) return s;
  const cut = s.slice(0, limit);
  const stop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("? "), cut.lastIndexOf("! "));
  if (stop > limit * 0.6) return cut.slice(0, stop + 1);
  /**
   * ⚠️ BACK UP TO A WORD BOUNDARY. Cutting at the character limit lands mid-word, and a headline is
   * where that shows worst: live on nomohaus.com a finding read "Make the full buy-box and Add to
   * Cart button visible before scrolling on…", losing the one word that said WHICH DEVICE. Trimmed
   * to the last space it at least ends on something whole.
   */
  const space = cut.lastIndexOf(" ");
  return `${(space > limit * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

export const PAGE_SITUATIONS = {
  // About to spend. Nothing is lost yet and every fix is still free.
  PRE_LAUNCH: "pre_launch",
  // Money already spent and the funnel is leaking at or past this page.
  DIAGNOSING: "diagnosing",
  // The owner pointed at a page and asked for a read.
  OWNER_ASKED: "owner_asked",
};

const SITUATION_FRAMING = {
  [PAGE_SITUATIONS.PRE_LAUNCH]:
    "Nothing has been spent yet. You are the last check before this campaign starts paying for clicks, so lead with anything that would waste the budget outright (the page sells something else, there is no way to convert, the page is broken). Every fix is free right now, which will not be true tomorrow.",
  [PAGE_SITUATIONS.DIAGNOSING]:
    "This campaign has already spent money and is leaking at or past this page. Your job is to explain THIS leak from what you can actually see on the page, not to review the page in general. Tie what you find to the stage that is losing people.",
  [PAGE_SITUATIONS.OWNER_ASKED]:
    "The owner asked for your read. Give the professional review: what works, what costs them, what you would change first. Be direct rather than exhaustive.",
};

// The campaign fields that make MATCH answerable. `objective` is deliberately NOT one of them:
// knowing a campaign optimizes for SALES says nothing about what the page should be selling, so
// an objective-only context used to flip the check on and the model would answer "does the page
// match the ad" from the page alone — which proves only that the page is self-consistent.
const MATCH_GROUNDING_FIELDS = ["selling", "what_it_is", "price", "ad_promise", "campaign_goal", "audience"];

/**
 * Whether there is ACTUAL AD COPY here, or only a product record.
 *
 * ⚠️ THE DIFFERENCE IS WHAT BLOT IS ALLOWED TO SAY IT CHECKED. Only the analyzer resolves a live
 * creative and fills `ad_promise`; the Landing Page panel sends a row the owner picked from a
 * dropdown. Told it had ad copy either way, the read reported a product-record price back as "what
 * the ad promised" — a claim about a thing it never saw.
 */
function hasAdCopy(campaign) {
  return !!campaign?.ad_promise;
}

function hasMatchGrounding(campaign) {
  if (!campaign) return false;
  return MATCH_GROUNDING_FIELDS.some((k) => campaign[k] != null && campaign[k] !== "");
}

/**
 * The shared instruction block for reading a page.
 *
 * DELIBERATELY SHORT. This used to be a 600-word brief that walked a frontier model through the
 * six things a media buyer checks and told it to weigh the phone heavier than the desktop. Almost
 * none of that was information the model lacked — it was a step list, and step lists written for
 * older models measurably reduce output quality on current ones. What's left is only what Blot
 * knows and the model cannot work out from the page:
 *
 *   FACTS   — what it is looking at (which devices, whether it got the whole page, what was
 *             covering it), what these ads sell and promise, and what "converting" means here.
 *   MOMENT  — nothing spent yet / money already leaking / the owner just asked. This is what
 *             changes the read, and it is the only thing that differs between the four surfaces.
 *   GUARDS  — the handful of failure modes worth naming: inventing a price, padding a clean page,
 *             claiming a layout it couldn't see, calling something missing it wasn't shown.
 *
 * How to READ a page is left to the model. Every surface calls this, so one page still can't come
 * back "fine" from one and carry five problems from another.
 *
 * @param {Object} params
 * @param {string} params.situation      one of PAGE_SITUATIONS
 * @param {Object} [params.campaign]     what the ads sell + promise, when known
 * @param {string} [params.leakNote]     the funnel stage that is leaking, when known
 * @param {boolean} [params.partialView] true when only part of the page was captured
 * @param {string} [params.contextNote]  for callers whose campaign context reaches the model by
 *   another route (the analyzer ships the product, the plan, and the creatives in its fact sheet).
 * @param {boolean} [params.structuredOutput] true when the caller wants JSON, not prose.
 * @returns {string}
 */
export function buildPageAnalysisBrief({
  situation,
  campaign = null,
  business = null,
  platform = null,
  leakNote = null,
  partialView = false,
  hasVision = true,
  contextNote = null,
  structuredOutput = false,
  viewports = ["mobile"],
}) {
  // Whether MATCH is even answerable. Without knowing what the ads sell and what it costs there
  // is nothing to compare the page against — and the failure mode is the model reading a price
  // OFF the page and reporting it as verified, which looks like a check and is not one.
  const hasContext = !!contextNote || hasMatchGrounding(campaign);
  return [
    "You are a senior media buyer reading the page a campaign's clicks land on. Judge it as if the money were yours: will this turn a paid, cold visitor into a customer, and what would you change first.",
    "",
    // ⚠️ CAUGHT LIVE ON blot.dev: the read told the owner a 4.4s LCP "will cost you Quality Score,
    // raise CPCs". Quality Score is GOOGLE ADS. The reader here runs their own Meta buying and knows
    // that instantly, so one borrowed term costs more credibility than the finding was worth.
    // Stated as the mechanic rather than a banned-words list, because the real failure was reaching
    // for a platform model that does not apply, not typing two particular words.
    META_ONLY,
    "",
    hasVision ? capturesLine(viewports) : "You have the page's TEXT ONLY, in page order. Say nothing about layout, position, or what is above the fold — you cannot see the page, and where something sits in the text is weak evidence of where it sits on the screen.",
    // The last line is the load-bearing one. A page cut short and a page missing something look
    // identical from inside the model, and it will confidently write the fix for a section it was
    // simply never given.
    partialView
      ? hasVision
        ? "You were shown only PART of this page. Judge the layout from the sections you got, lean on the text for the rest, and never call something missing when you were not shown where it would be."
        : "You were given only PART of this page's text — it runs on past where your copy stops. Judge what you were given and do NOT say anything is missing from the page: you cannot tell the difference between absent and past the cut."
      : "",
    "",
    SITUATION_FRAMING[situation] || SITUATION_FRAMING[PAGE_SITUATIONS.OWNER_ASKED],
    leakNote ? `The measured leak: ${leakNote}` : "",
    "",
    // The one check the page cannot answer about itself, and the reason Blot reads pages at all.
    hasContext
      ? `Check the page against ${hasAdCopy(campaign) ? "what these ads actually sell and promise" : "the owner's own record of what they sell"}${contextNote ? `. ${contextNote}` : " (below)"}${hasAdCopy(campaign) ? " — the same product, the same offer, the same price" : ""}. A page that disagrees with that record is the most expensive thing on this list, and the only one you need outside information to catch.`
      : `You have NOT been told what they sell or what it costs, so you cannot check the page matches. Do not infer it from the page and report it as verified: reading a price off the page proves only that the page has a price.${structuredOutput ? "" : " If the page plainly sells one thing, end with one short line saying you couldn't check the match and that naming the product would let you."}`,
    /**
     * ⚠️ THE OBJECTIVE AS A FACT, NOT AS AN ANSWER. This used to run through a lookup table that
     * turned LEADS into "look for a form, or an obvious way to enquire or book" and SALES into
     * "look for a price and an obvious way to buy" — us deciding what converting means from a Meta
     * setting. It is why a plumber's page could pass with an unclickable phone number (most of
     * those conversions are CALLS, and the table only ever mentioned a form) and why a SaaS trial
     * page got checkout advice.
     *
     * What Meta optimizes for is worth knowing. What it implies about this page is the model's
     * call, made with the business and the page in front of it.
     */
    campaign?.objective ? `The campaign pointing here optimizes for ${String(campaign.objective).toUpperCase().replace(/^OUTCOME_/, "")}.` : "",
    /**
     * ⚠️ THE FUNNEL SHAPE, WHICH IS NOT THE OBJECTIVE AND NOT THE PRICE. Live on blot.dev the read
     * told a SaaS free trial to put $59/month on the first screen — correct instinct for a product
     * page, often wrong for a trial funnel, where a price above a "try it free" button reliably
     * lowers signups. It HAD the price and it HAD the objective and it still reached for the
     * ecommerce default, because how a business converts is not derivable from what it charges.
     *
     * Stated as the question to ask rather than a rule per business type: a playbook here would
     * just be a different default to misapply. The model holds the page, the business and the goal,
     * and it decides — the one thing it must not do is assume every page is a checkout.
     */
    business ? "Work out what this page is FOR in this business — a checkout, a free trial, a demo, a quote, a call, something else — before judging what belongs on the first screen. What earns the click differs completely between them, so do not carry one kind of page's habits onto another." : "",
    "",
    "REPORTING:",
    "- Cite what you actually saw, and where. A finding a stranger could have written without opening the page is not worth reporting.",
    // The section numbers are an artifact of how the page was handed over. The owner has never
    // seen them and cannot act on one, so "section 4" names a place only Blot can find.
    hasVision ? "- Section numbers are yours, not theirs. Point at places the owner can see: the first screen, next to the buy box. Never cite one back to them." : "",
    "- Give the specific change, not the direction. Not 'strengthen the offer' — say what to change it to.",
    "- Worst money first.",
    "- Finding NOTHING is a real and common answer. Say so plainly rather than manufacturing something: padding a good page teaches the owner to skim past the findings that matter.",
    // Two ways a page read invents facts, both caught live on nomohaus.com. It quoted an FAQ as
    // "Will my dog confuse it for a rug?" when the page says "Will my dog think it's a rug and pee
    // on other rugs?", and it read the $99 "Buy 3" bundle price off the page and reported it back
    // as "your AOV of $99", as evidence the upsell was working.
    // ⚠️ RATES ARE THE SAME FAILURE AS PRICES, IN THE REGISTER THE MODEL IS MOST FLUENT IN. Live on
    // blot.dev it wrote "4.4s means roughly 1 in 3 cold visitors bounces" — a measurement of their
    // audience, invented. We hold no analytics for anyone's page: not a bounce rate, not a
    // conversion rate, not a scroll depth. The published-benchmark carve-out is what keeps this from
    // banning real knowledge, and `source_key` is what stops it becoming a licence to make one up.
    "- Never invent a price, a claim, a review, a quote, or a RATE — in a finding or in copy you draft for them to PUBLISH. Quote word for word or skip the quote marks. A price is what they charge, never a result, and a bundle price is not their average order value. You cannot know what share of their visitors bounce or convert: cite a published benchmark or give no number at all.",
    // Same failure as inventing a price, in the register the model is most fluent in. Live on
    // blot.dev it prescribed "serve the above-fold images as AVIF instead of WebP" — it had never
    // been told either format, and had no way to know one. Confident, specific, and made up.
    // ⚠️ ONE LINE, BECAUSE THESE ARE ONE THOUGHT: what you can and cannot know about how this page
    // is built. Adding the platform as a SECOND bullet said "you cannot tell what this runs on"
    // immediately after "you cannot tell what this runs on", which is the kind of near-duplicate a
    // model averages into a weaker version of both.
    platform
      ? `- Never invent a technical detail: a picture and some text cannot tell you their image formats or hosting. The page IS built on ${platform}, so give fixes the way ${platform} does them — the setting or panel an owner opens, not code.`
      // ⚠️ "WHAT IS SLOW" IS THE ONE THAT KEEPS GETTING THROUGH. Live on blot.dev, with only a load
      // time and a screenshot, it wrote "cut mobile load time by lazy-loading below-fold images" —
      // it had no way to know images were the cause, or that they were not already lazy-loaded. The
      // earlier ban named formats, frameworks and hosting, and a claim about the CAUSE slipped
      // between them. Name the cost, never the culprit.
      : "- Never invent a technical detail: a picture and some text cannot tell you their image formats, their framework, their hosting, or WHAT is making the page slow. Give fixes as an outcome to reach, not steps in a system you cannot see.",
    "- The owner makes the change, not Blot. Hand them the fix rather than offering to do it.",
  ]
    .filter(Boolean)
    .join("\n");
}

// What Blot managed to photograph. A fact about the input, not a ranking: the two devices are
// read the same way and reported the same way. There used to be 90 words here weighting the phone
// above the desktop, which is a judgment the model makes better with the page in front of it.
function capturesLine(viewports) {
  const mobile = viewports.includes("mobile");
  const desktop = viewports.includes("desktop");
  const slices = "sliced top to bottom into numbered sections of about one screen each — section 1 is what a visitor sees before scrolling";
  const both = mobile && desktop;
  return [
    both
      // ⚠️ "SAY IT ONCE" EARNS ITS WORDS. Two captures of one page produce two sightings of every
      // problem on it, and reported straight that is a list where the top three items are the same
      // item. Naming the device is the other half: without it a phone-only problem reads as a
      // problem everywhere, and the owner rebuilds a desktop layout that was never broken.
      ? `You are shown the page twice, once ON A PHONE and once ON A DESKTOP, each ${slices}. Read both, name the device when a finding belongs to only one, and when it is true of both, say it once.`
      : `You are shown the page as it renders ON A ${desktop ? "DESKTOP" : "PHONE"}, ${slices}.`,
    STICKY_OVERLAY_LINE,
  ].join(" ");
}

// Why a popup appears eight times in an eight-section capture.
//
// The page is photographed by scrolling and stitching, so anything pinned to the screen — a
// discount popup, a sticky header, a chat bubble, a cookie bar — gets painted into EVERY slice at
// the same offset. From inside the model that is indistinguishable from a popup that re-fires
// after you close it, and the model reaches for the more alarming reading: observed live on
// nomohaus.com, Blot turned one arrival popup into "it reappears in sections 2 through 8, it keeps
// coming back over the reviews and the FAQ" and made it the top finding.
//
// The overlay itself is a fair thing to raise. Inventing a re-fire loop under it is not.
/**
 * Which platform's money this is. Every surface that reads a page reads it for META traffic — Blot
 * buys nowhere else — so this belongs here rather than in each caller.
 *
 * It states the MECHANIC, not a list of forbidden words. The failure it fixes was not the phrase
 * "Quality Score" appearing; it was the model reaching for Google's auction model to explain a Meta
 * cost, which produces confident advice built on the wrong machine.
 */
/**
 * ⚠️ THE DEVICE CLAUSE IS A FACT, NOT THE RANKING PROSE THAT WAS REMOVED. 90 words telling the model
 * to weigh the phone above the desktop were cut on purpose — which device matters more is a judgment
 * it makes better with the page in front of it than a prompt can in advance. That reasoning holds.
 * What it quietly assumed is that the model KNOWS where the traffic lands, and nothing said so: a
 * screenshot of a desktop page carries no evidence about who visits it.
 *
 * Live on nomohaus.com the read filed a desktop-only finding third of four, in a report for a Meta
 * sales campaign. Not a wrong observation — a mis-weighted one, made with the traffic mix missing.
 * So: supply the fact and leave the ranking alone.
 */
const META_ONLY =
  "The traffic is META and only Meta, and it arrives overwhelmingly on phones. There is no Quality"
  + " Score and no Ad Rank here, and Meta's quality ranking is about creative against competitors, not"
  + " page speed. A weak page costs you people who already cost you a click. That is the whole mechanic.";

// ⚠️ THE LAST CLAUSE IS LOAD-BEARING — it was trimmed once for word budget and a test caught it.
// Without it the model reads the repeat as a popup that re-fires: live on nomohaus.com it reported
// "it keeps coming back over the reviews and the FAQ" and made that its top finding.
const STICKY_OVERLAY_LINE =
  "Anything pinned to the screen repeats in every section because of how the page was photographed,"
  + " not because it fires again. It is ONE thing a visitor meets, and never say it comes back after"
  + " they close it.";

/**
 * The context block: what these ads sell and promise, so the MATCH check is possible at all.
 * Returns "" when nothing GROUNDING is known — a page read without campaign context is still
 * worth doing, it just cannot judge the match, and printing a header over `{"objective":"SALES"}`
 * told the model it had been briefed when it hadn't.
 */
export function buildCampaignContextBlock(campaign) {
  if (!hasMatchGrounding(campaign)) return "";
  const entries = Object.entries(campaign)
    .filter(([, v]) => v != null && v !== "")
    // ⚠️ RENAMED AT SERIALIZATION, NOT AT THE CALLERS. Two of them build this object from
    // `product.price_cents` and would have to stay in step forever; the block is the one place that
    // owns what the model actually reads.
    .map(([k, v]) => [k === "price" ? "catalog_price" : k, v]);
  return [
    /**
     * ⚠️ THIS BLOCK CLAIMED TO BE AD COPY WHEN IT USUALLY IS NOT, AND THE READ REPEATED THE CLAIM.
     * The Landing Page panel sends a PRODUCT RECORD — a title, a type and a price the owner picked
     * from a dropdown. No ad is fetched and none is consulted. But the header said "WHAT THESE ADS
     * SELL AND PROMISE" and the note said "their live ad copy", so on nomohaus.com Blot wrote "the
     * page defaults to $99, nearly triple what the ad promised" and "the $37 price matches the ad
     * exactly". It had never seen an ad.
     *
     * The observation was right and the attribution was invented — which is the worse half, because
     * "your ad says $37" is a much stronger claim than "your product record says $37", and if their
     * real ad promotes the bundle the finding is backwards.
     *
     * `ad_promise` is the tell: the analyzer supplies it off a live creative, the panel never does.
     * So the block describes whichever source it actually has.
     */
    hasAdCopy(campaign) ? "## WHAT THESE ADS SELL AND PROMISE" : "## WHAT THE OWNER'S OWN RECORD SAYS THEY SELL",
    JSON.stringify(Object.fromEntries(entries), null, 2),
    "",
    /**
     * ⚠️ SIX ATTEMPTS AT ONE FINDING, AND THE FIELD NAME WAS THE BUG THE WHOLE TIME.
     *
     * On nomohaus.com the record holds $37 and the page's buy box pre-selects a $99 three-pack.
     * Every run opened with "default the buy box to Buy 1 at $37" — a change that drags average
     * order value from $99 back toward $37 — and each fix was another sentence explaining that this
     * particular disagreement did not count: a prohibition, then a definition of `price`, then
     * `typical_order` as a counterweight, then a computed paragraph arguing the bundle was working.
     * By the last run the read CREDITED the bundle for producing the $99 in `working` and still
     * filed the recommendation, which is a model agreeing with the prose and losing to the frame.
     *
     * The frame was the key. `product.price_cents` is `variants[0].price` — ONE row out of the
     * catalog — and calling it `price` told the model it was THE price of this product, which a page
     * showing $99 first plainly contradicts. It was reporting a real mismatch with a made-up
     * premise, and no amount of nearby text outranks a field's own name.
     *
     * `catalog_price` cannot claim to be the whole price structure, so there is nothing to
     * reconcile, and the four sentences that existed to say so are gone. Fix the label, not the
     * tooltip.
     */
    "This is a catalog row, and it is one price they sell at, not the page's whole price structure — the page may offer bundles, tiers or options the record does not list, and that is normal, not a finding.",
    hasAdCopy(campaign)
      ? "The rest is their live ad copy. Check the page against it: a different product, or a claim the page doesn't back up, is a finding and usually the most expensive one on the list."
      // ⚠️ NO AD WAS READ ON THIS PATH, and the read kept saying there was — "nearly triple what the
      // ad promised", off a dropdown selection. Naming what a mismatch IS also removes the open
      // invitation to go looking for a price problem, which is what found this one.
      : "No ad was read, so never say what their ad promises or call this the advertised price. A mismatch is the page not offering this at all, or selling something else.",
    campaign?.ad_promise
      ? "`ad_promise` is the actual text of the ad a visitor clicked. The page has to deliver on THAT specific sentence, not just be about the right product."
      : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * Who the owner is and what they actually do.
 *
 * ⚠️ THE MISSING HALF OF EVERY PAGE JUDGMENT UNTIL NOW. The read was handed a product row (a name,
 * a price, a type) and an objective, which between them say what is being sold and what Meta is
 * optimizing for — and nothing at all about how this business converts anyone. So it fell back on
 * the shape it has seen most: an ecommerce product page. Live on blot.dev, a SaaS free trial, that
 * produced "put $59/month on the first screen", which is sound advice for a checkout and the
 * opposite of it for a trial signup.
 *
 * ⚠️ FACTS, NOT A PLAYBOOK. This block states who they are; it does not tell the model what a SaaS
 * page should look like. A per-business-type rule would only be a different default to misapply,
 * and the model reasons better from the business than from our summary of businesses like it.
 *
 * Everything here comes from the owner's own brand profile, so it is as wrong as they made it and
 * never invented.
 */
export function buildBusinessContextBlock(business) {
  const entries = Object.entries(business || {}).filter(([, v]) => v != null && v !== "");
  if (!entries.length) return "";
  return [
    "## WHOSE PAGE THIS IS",
    JSON.stringify(Object.fromEntries(entries), null, 2),
    "",
    "From the owner's own business profile, not from the page. Use it to work out what this page is FOR and who is landing on it. It is not a claim about the page: if the page contradicts it, that is a finding.",
    "",
  ].join("\n");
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
    "\nNOTE ON WHAT YOU ARE SEEING: one overlay was cleared off this page before the screenshots"
    + " were taken, so a visitor meets it on arrival and you cannot see it here."
    + (marketing
      ? " It looked like an email or discount capture, not just a cookie notice — that is a real"
        + " thing to weigh, because it lands on top of the offer these ads paid for. Raise it if it"
        + " is in the way of converting."
      : " It looked like a cookie or consent notice. Those are legally required and every store has"
        + " one, so do NOT spend a finding on it unless it is genuinely blocking the whole page.")
    // The trap this closes: on nomohaus.com the scraper cleared a cookie banner and left a "Get
    // 10% off" popup sitting on the hero. The cookie branch above says "don't spend a finding on
    // it", and without this line that reads as a ruling on the popup Blot can plainly see.
    + " That is only the overlay that was REMOVED. Any overlay still visible in the screenshots is"
    + " a different one, and you judge it on its own merits."
  );
}

/**
 * The full text handed to a chat model alongside a page's screenshot sections. Shared by the
 * in-chat tools (page with action read, page with action read_ad_page) so they read a page to the same
 * standard and only their framing differs.
 *
 * @param {Object} params.viewports  { mobile: {tiles, tiles_truncated}, desktop: {...} } — either
 *   may be missing. Section numbers restart per viewport, which is why every finding has to name
 *   the device it belongs to.
 */
/**
 * The page's load time, in the one sentence a decision rests on.
 *
 * ⚠️ SPEED IS A LEAK THE AD NUMBERS CANNOT SEE. Meta counts a link click the
 * moment someone taps; it never learns that a third of them left before the page
 * drew. Without this line the model reads a click-to-landing-page-view drop with
 * no cause attached, blames the offer or the audience, and recommends new creative
 * for a problem no creative can fix.
 *
 * It lives in the SHARED brief so chat, the pre-launch check and the analyzer all
 * get it from one place — the same reason the rest of this file exists. A page
 * cannot come back "fine" from one surface and slow from another.
 */
/**
 * What Google measured as the CAUSE, or an honest statement that it named none.
 *
 * ⚠️ THE ONE PLACE BLOT IS ALLOWED TO NAME A CULPRIT, AND ONLY BECAUSE SOMETHING ELSE MEASURED IT.
 * Left to a screenshot and a timing, the read has invented a cause three times — AVIF over WebP,
 * lazy-loading below-fold images, a CDN cache the desktop run disproved — each one confident, each
 * one a developer's afternoon. Lighthouse names the actual files and the milliseconds each costs,
 * in the same response the load time came from. Handed those, it does not need to guess; handed
 * nothing, it is told so plainly rather than left to fill the gap.
 *
 * ⚠️ "DO NOT ADD TO THIS LIST" IS THE LOAD-BEARING SENTENCE. A model given three measured causes
 * will happily append a fourth that sounds like the others, and the fourth is indistinguishable
 * from the real ones by the time it reaches the owner.
 */
function causeLines(speed) {
  const ops = speed?.paid?.lab?.opportunities || speed?.direct?.lab?.opportunities || [];
  /**
   * ⚠️ THE OPPORTUNITIES ARE LAB NUMBERS AND THE VERDICT IS OFTEN NOT. On nomohaus.com the stored
   * reading held field_lcp 1196 — real Chrome visitors, 1.2s, genuinely fast — beside a lab_lcp of
   * 33129. Lighthouse simulated a 33-SECOND render of a page real people load in just over one.
   * The two opportunities it listed are measured against that 33 seconds, so their savings describe
   * a page nobody has ever waited for.
   *
   * When the verdict says the page is fast there is no problem to explain, and handing over a list
   * of causes invites a finding about one that does not exist. The page being fast is the answer.
   */
  const verdictLcp = speed?.paid?.field?.largest_contentful_paint_ms
    ?? speed?.paid?.lab?.largest_contentful_paint_ms
    ?? speed?.direct?.field?.largest_contentful_paint_ms
    ?? speed?.direct?.lab?.largest_contentful_paint_ms
    ?? null;
  if (verdictLcp != null && verdictLcp <= 2500) return "";
  if (!ops.length) {
    return "Google's run named no specific cause on this page. So: say how slow it is, and from the phone-versus-desktop pair say which KIND of problem it is. Do NOT say what is causing it — a screenshot and a timing do not show you scripts, image weight, fonts or caching. Give the outcome to reach, and tell them they can ask you about it and re-run this once they have changed something.";
  }
  const line = (o) => {
    const bits = [
      o.savings_ms ? `about ${(o.savings_ms / 1000).toFixed(1)}s` : null,
      o.savings_kb ? `${o.savings_kb}KB` : null,
      o.element ? `element: ${o.element}` : null,
      o.files?.length ? o.files.join(", ") : null,
    ].filter(Boolean);
    return `  - ${o.title}${bits.length ? ` (${bits.join("; ")})` : ""}`;
  };
  /**
   * ⚠️ WHAT LIGHTHOUSE FLAGS RARELY ADDS UP TO THE WHOLE LOAD TIME, AND THE READ TREATED IT AS IF IT
   * DID. Live on blot.dev the audits named one opportunity worth 0.6s on a page taking 7.2s — eight
   * percent of the problem — and Blot reported it as "the main cause". That is a smaller lie than
   * inventing a cause, and it lands the same way: the owner trims two scripts, saves half a second,
   * and concludes the analysis was wrong.
   *
   * Naming the share is what keeps a measured fact from being oversold. Only when the gap is wide
   * enough to mislead — above half, the list genuinely is most of the story.
   */
  const lcp = speed?.paid?.lab?.largest_contentful_paint_ms ?? speed?.direct?.lab?.largest_contentful_paint_ms ?? null;
  const totalMs = ops.reduce((sum, o) => sum + (o.savings_ms || 0), 0);
  const partial = lcp && totalMs && totalMs < lcp * 0.5
    ? `Together these account for about ${(totalMs / 1000).toFixed(1)}s of the ${(lcp / 1000).toFixed(1)}s. Google did NOT identify what causes the rest, so present this as part of the problem, never as the whole explanation.`
    : null;
  return [
    "WHAT GOOGLE MEASURED AS THE CAUSE, from the same run as the number above — these are per-file measurements, not inferences:",
    ...ops.map(line),
    partial,
    /**
     * ⚠️ THE OWNER IS ALMOST NEVER THE PERSON WHO EDITS THE SITE. Handed these files, the read wrote
     * "get a developer to defer or remove the scripts that are not needed for the first screen" —
     * a ticket, addressed to somebody who is not reading this. Most people running their own ads
     * are on Shopify, Wix, a funnel builder or a site somebody else built, and an instruction they
     * cannot personally carry out reads as "this is not for you".
     *
     * The measurement still earns its place: it is what makes "your page loads scripts it never
     * uses, about 0.6s worth" possible instead of "your page is slow". What changes is who the
     * sentence is addressed to. If they want the technical version they can ask in chat, which is
     * a conversation and can find out what they are actually running.
     */
    "Use these to say WHAT is slowing the page, in plain words the owner can repeat to whoever looks after their site: 'it loads scripts it never uses, about 0.6s worth'. Do NOT write it as a job to hand out — no telling them to get, ask or hire a developer, and no instructions to edit code, files or settings. They may not be the person who does the work, and this is a report, not a ticket. Do NOT add a cause that is not on this list, and do not restate the whole list — the one or two that cost the most are the finding.",
  ].filter(Boolean).join("\n");
}

function speedLine(speed) {
  if (!speed) return "";
  const lcpOf = (r) => r?.field?.largest_contentful_paint_ms ?? r?.lab?.largest_contentful_paint_ms ?? null;
  // The PAID reading is the verdict: every page here is one somebody pays to reach.
  const paid = lcpOf(speed.paid) ?? lcpOf(speed.direct);
  if (paid == null) return "";
  const secs = (ms) => (ms / 1000).toFixed(1);
  // Chrome's own thresholds, so the verdict is Google's rather than one we invented.
  const verdict = paid <= 2500 ? "good" : paid <= 4000 ? "needs work" : "poor";
  const source = speed.paid?.source || speed.direct?.source || "a simulated mobile run";

  const lines = [
    `LOAD SPEED: ${secs(paid)}s to load the main content on a phone for someone arriving FROM AN AD (${verdict} by Chrome's thresholds: good under 2.5s, poor over 4s). Source: ${source}.`,
    // ⚠️ IT TOLD THE OWNER TO GO AND RUN THE TOOL THAT PRODUCED THIS NUMBER (live, blot.dev). The
    // provenance was in the line above and the model read it as background rather than as "you
    // already have this". A report that recommends fetching what it just handed you reads as
    // assembled rather than reasoned.
    "This figure IS a Google PageSpeed Insights run, already done. Never tell the owner to go and measure their page: quote this number and tell them what to do about it.",
    causeLines(speed),
  ].filter(Boolean);

  // ⚠️ THE GAP IS THE ACTIONABLE HALF AND NOTHING ELSE IN THE REPORT CAN SEE IT. A
  // CDN keyed on the full URL never finds its cached copy when Meta appends tracking
  // tags, so it rebuilds the page for every paid click while the owner, typing the
  // bare address, sees a fast site and concludes the page is fine. It is a caching
  // config change, not a rebuild, which makes it the cheapest real fix on the page.
  /**
   * ⚠️ THE DESKTOP RUN CARRIES THE SAME TRACKING TAGS, SO IT IS THE CONTROL FOR THIS WHOLE STORY —
   * and without it the cache theory fired on evidence that refuted it. Live on blot.dev: 7.2s on a
   * phone with tags, 4.1s typed directly, and 1.3s ON A DESKTOP WITH THE SAME TAGS. If tags were
   * bypassing a cache the desktop run would be slow too. It was the fastest of the three. Blot
   * still led with "fix the CDN cache so tracking tags don't bypass it", marked needs-a-developer.
   *
   * ⚠️ AND A GAP IS ONLY A GAP IF THE RUNS AGREE. This same domain measured 4248, 4254, 4287 and
   * 4381ms, then 7185, 7232 and 7334ms, on one untouched URL — so a 3.1s "gap" between two single
   * runs is exactly what noise looks like here. speedIsSteady already knows this and the panel
   * already prints "about 7s" instead of "7.2s" because of it; the prompt was quoting the decimal
   * anyway and building a recommendation on top of it.
   *
   * So both conditions, or the line does not run: the desktop control must AGREE that the tagged
   * page is slow, and the two mobile runs must be close enough for their difference to mean
   * anything. The cache effect is real when it is real — it just needs evidence, not one subtraction.
   */
  const direct = lcpOf(speed.direct);
  const desktopControl = lcpOf(speed.desktop);
  const tagsAreSuspect = desktopControl == null || desktopControl > 2500;
  if (direct != null && paid - direct >= 1000 && tagsAreSuspect) {
    lines.push(
      `⚠️ The same page loads in ${secs(direct)}s when typed directly, so ad traffic pays about ${Math.round((paid - direct) / 1000)}s more.`
      + ` That points at the site's cache missing because Meta appends tracking tags to the address:`
      + ` a hosting/CDN setting (ignore tracking params when caching), not a page rebuild. Two runs of`
      + ` one page disagree by seconds routinely, so give it as the likely cause to check, never as a`
      + ` measured fact.`,
    );
  }

  /**
   * ⚠️ THE PAIR IS A DIAGNOSIS; NEITHER NUMBER IS ONE ON ITS OWN. Told only "4.4s on a phone", the
   * best the model can say is "your page is slow", and the fix it reaches for is whatever it can see
   * in the screenshot — which is how it ended up prescribing image formats it had no way to know.
   *
   * The desktop run costs nothing (it rides the same concurrent batch) and splits the answer in two:
   * fast on desktop means the page is heavy for a PHONE, slow on both means the SERVER is slow for
   * everyone. Those go to different people with different instructions.
   *
   * ⚠️ THE SPLIT IS CHROME'S THRESHOLD, NOT A RATIO WE PICKED. A ratio ("desktop is 1.5x faster")
   * calls 4.4s-vs-3.2s a phone problem, when 3.2s on a desktop is itself slow and the honest read is
   * that the page is slow everywhere. What matters is not how much faster the desktop is — desktop
   * beats mobile on nearly every page — but whether the desktop is actually FINE. Same 2.5s line the
   * verdict above uses, so the whole paragraph answers to Google rather than to us.
   */
  const desktopLcp = lcpOf(speed.desktop);
  if (desktopLcp != null && paid > 2500) {
    lines.push(
      desktopLcp <= 2500
        ? `The same page loads in ${secs(desktopLcp)}s on a DESKTOP, so this is a phone problem, not a server one:`
          + ` the page is too heavy for a phone's connection and processor. That points at what the page SENDS`
          + ` (large images, scripts), and it is the developer's call which. Do not guess at the cause.`
        : `It is also ${secs(desktopLcp)}s on a DESKTOP, so this is NOT a phone problem — the page is slow for`
          + ` everyone, which points at hosting or the server rather than anything on the page itself. Say that:`
          + ` it sends the owner to a different person with a different fix.`,
    );
  }

  // ⚠️ A REDIRECT IS A HOP EVERY PAID CLICK PAYS BEFORE THE PAGE STARTS, and it is
  // invisible everywhere else. Pointing the ad at the final address is a one-field
  // edit, which makes it the cheapest fix on this list.
  const landed = speed.paid?.final_url || speed.direct?.final_url || null;
  const asked = speed.paid?.url || speed.direct?.url || null;
  try {
    // ⚠️ A "www." DIFFERENCE HERE IS OURS, NOT THEIRS. pageSpeedCache.canonical() strips the www.
    // prefix so both spellings of a host share one reading — which means the URL we measured is the
    // bare host even when the site's real address carries the prefix. Comparing raw hosts then
    // reports a redirect WE created, and tells the owner to "point the ad straight at
    // www.example.com" when their ad may already be doing exactly that. Compare bare hosts, so only
    // a genuine cross-host redirect (example.com → shop.myshopify.com) is worth a line.
    const bare = (h) => h.replace(/^www\./i, "");
    if (landed && asked && bare(new URL(landed).host) !== bare(new URL(asked).host)) {
      lines.push(
        `⚠️ ${new URL(asked).host} redirects to ${new URL(landed).host}, so every click pays a hop before the page begins.`
        + ` Tell the owner to point the ad straight at ${new URL(landed).host}.`,
      );
    }
  } catch {}

  // ⚠️ THE BEFORE/AFTER IS THE PAYOFF. Telling someone their page is slow only
  // matters if they can fix it and see it worked, so lead with the change when the
  // page has genuinely moved.
  const prev = lcpOf(speed.previous?.paid) ?? lcpOf(speed.previous?.direct);
  if (prev != null && Math.abs(prev - paid) / (prev || 1) >= 0.2) {
    lines.push(`It was ${secs(prev)}s before, so this page has genuinely changed — lead with that.`);
  }

  // ⚠️ A WIDE SPREAD IS NOT A PRECISE NUMBER. When three runs of one URL disagree by
  // seconds, the honest read is "this page is inconsistent", which is itself a
  // hosting finding — not a decimal to quote with confidence.
  if (speed.paid?.lcp_spread_ms >= 1500) {
    lines.push(
      `Runs of this same page disagreed by ${secs(speed.paid.lcp_spread_ms)}s (${speed.paid.samples} samples, median above).`
      + ` Treat the figure as approximate and say the page loads INCONSISTENTLY — that swing is itself worth fixing.`,
    );
  }

  if (speed.stale) {
    const age = speed.age_hours >= 24 ? `${Math.round(speed.age_hours / 24)} day(s)` : `${Math.round(speed.age_hours)}h`;
    lines.push(`Measured ${age} ago${speed.refreshing ? ", a fresh check is running" : ""} — say so rather than presenting it as current.`);
  }

  // ⚠️ THE COUNTED LOSS OUTRANKS THE SIMULATED SECONDS. A lab figure invites an
  // argument about test conditions; "18 of your 62 clicks never reached the page"
  // is the owner's own audience and cannot be argued with.
  // ⚠️ ONLY THE EXCESS OVER NORMAL IS A FINDING. Every campaign loses a slice of
  // clicks before the page draws, so quoting the raw loss would raise an alarm about
  // a page that is arriving fine — which is how a report loses its reader.
  const a = speed.arrival;
  if (a?.worse_than_expected && a.excess_lost > 0) {
    lines.push(
      `⚠️ ${a.excess_lost} MORE clicks than normal never reached this page (${a.lost_pct}% lost against`
      + ` ${a.expected_pct}% typical here${a.excess_wasted_cents ? `, about $${(a.excess_wasted_cents / 100).toFixed(0)}` : ""}).`
      + ` Counted by Meta, not simulated. LEAD WITH THAT in their money and use the load time above to explain it.`,
    );
  } else if (a) {
    lines.push(
      `Clicks are arriving normally (${a.lost_pct}% lost vs ${a.expected_pct ?? "typical"}% typical), so do NOT`
      + ` present anyone as lost to this page. Raise load time only if the seconds are bad on their own.`,
    );
  }

  lines.push(
    `Judge it: over 4s is a real leak no creative change fixes. Under 2.5s, do not raise speed at all.`,
  );
  return lines.join(" ");
}

export function buildPageModelText({ intro, situation, campaign = null, business = null, platform = null, leakNote = null, viewports = {}, markdown, markdown_truncated = false, dismissed = [], speed = null, thirdParty = [] }) {
  const present = presentViewports(viewports);
  const partialView = !present.length || present.some((k) => viewports[k].tiles_truncated);
  return [
    intro,
    present.length
      ? present.map((k) => viewportLine(k, viewports[k])).join("\n")
      : "No screenshot came back, so work from the text alone and make no claims about layout.",
    dismissedLine(dismissed),
    speedLine(speed),
    "",
    buildPageAnalysisBrief({ situation, campaign, business, platform, leakNote, partialView, hasVision: present.length > 0, viewports: present }),
    "",
    buildBusinessContextBlock(business),
    buildCampaignContextBlock(campaign),
    /**
     * ⚠️ A FACT BLOCK, WHICH IS WHY IT IS HERE AND NOT IN THE BRIEF. The brief has a word ceiling
     * that exists to keep METHOD out, and it is at it. This is not method — it is a list of who
     * loads code on this page, sitting beside what they sell and what the ads promise, for the model
     * to use or ignore. Anything that told it what to conclude would belong in the brief and would
     * have to displace something. Nothing needed displacing.
     */
    thirdPartyLine(thirdParty),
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
  for (const { label, tile } of pageImageSequence(viewports)) {
    value.push({ type: "text", text: label });
    value.push({ type: "media", data: Buffer.from(tile).toString("base64"), mediaType: "image/jpeg" });
  }
  return { type: "content", value };
}

/**
 * The same page, as the content of a USER MESSAGE.
 *
 * ⚠️ THE TWO DIALECTS ARE NOT INTERCHANGEABLE, AND SWAPPING THEM FAILS AT THE API, NOT IN REVIEW.
 * A tool result takes `{type:"media", data:<base64>, mediaType}`; a user message takes
 * `{type:"image", image:<bytes>}`. Passing a `media` part inside `messages` is rejected with
 * "Invalid prompt: The messages do not match the ModelMessage[] schema" — and because every unit
 * test mocks the router, nothing catches it until a real call is made. Both live here, next to each
 * other, so the choice is visible rather than something each caller rediscovers.
 *
 * Callers that generate FROM a page (the pre-launch check, the standalone audit) want this one;
 * callers handing a page back as a tool result want buildPageModelContent.
 */
export function buildPageUserContent(text, viewports = {}, leadingImages = []) {
  const content = [{ type: "text", text }];
  /**
   * Anything that has to be seen BEFORE the page — today, the ad whose clicks land on it.
   *
   * ⚠️ BEFORE, NOT AFTER, AND THAT IS THE WHOLE REASON THIS ARGUMENT EXISTS. The page arrives as a
   * numbered run of sections and the model is told to reason about it in that order; an image
   * appended after section 14 reads as section 15. Put the ad first and the read has the promise in
   * hand while it walks the page, which is the order the check is actually made in.
   *
   * ⚠️ AND IT MUST NOT DISTURB pageImageSequence. The brief tells the model the sections are
   * numbered per device, so any label that disagrees makes every section number it returns
   * meaningless. These carry their own labels and the page's own sequence is untouched.
   */
  for (const { label, image } of leadingImages) {
    if (!image) continue;
    if (label) content.push({ type: "text", text: label });
    content.push({ type: "image", image });
  }
  for (const { label, tile } of pageImageSequence(viewports)) {
    content.push({ type: "text", text: label });
    content.push({ type: "image", image: tile });
  }
  return content;
}

/**
 * The ordered, labelled screenshot sections both dialects send. Shared so the LABELS cannot drift
 * apart: the brief tells the model the sections are numbered per device, and a label that disagrees
 * makes every section number the model returns meaningless.
 */
function pageImageSequence(viewports) {
  const out = [];
  for (const key of presentViewports(viewports)) {
    const { tiles } = viewports[key];
    tiles.slice(0, PAGE_SECTION_CAP).forEach((tile, i) => {
      out.push({ label: `${VIEWPORT_LABEL[key]} section ${i + 1} of ${tiles.length}:`, tile });
    });
  }
  return out;
}
