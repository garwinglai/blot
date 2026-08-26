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
    "You are a senior media buyer reading the page a campaign's clicks land on. Judge it the way someone who spends their own money on traffic judges it: will this turn a paid, cold visitor into a customer, and what would you change first.",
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
      ? `Check the page against what these ads actually sell and promise${contextNote ? `. ${contextNote}` : " (below)"} — the same product, the same offer, the same price. A page that disagrees with that record is the most expensive defect there is, and the only one you need outside information to catch.`
      : `You have NOT been told what these ads sell or what it costs, so you cannot check that the page matches them. Do not infer it from the page and report it as verified: reading a price off the page proves only that the page has a price.${structuredOutput ? "" : " If the page plainly sells one specific thing, end with one short line saying you couldn't check the match and that naming the product would let you."}`,
    campaign?.objective ? `Converting on this page means ${conversionAction(campaign.objective)}.` : "",
    "",
    "REPORTING:",
    "- Cite what you actually saw, and where. A finding a stranger could have written without opening the page is not worth reporting.",
    // The section numbers are an artifact of how the page was handed over. The owner has never
    // seen them and cannot act on one, so "section 4" names a place only Blot can find.
    hasVision ? "- Section numbers are yours, not theirs. Point at places the owner can see: the first screen, next to the buy box. Never cite a section number back to them." : "",
    "- Give the specific change, not the direction. Not 'strengthen the offer' — say what to change it to.",
    "- Worst money first.",
    "- Finding NOTHING is a real and common answer. Say so plainly rather than manufacturing something: padding a good page teaches the owner to skim past the findings that matter.",
    // Two ways a page read invents facts, both caught live on nomohaus.com. It quoted an FAQ as
    // "Will my dog confuse it for a rug?" when the page says "Will my dog think it's a rug and pee
    // on other rugs?", and it read the $99 "Buy 3" bundle price off the page and reported it back
    // as "your AOV of $99", as evidence the upsell was working.
    "- Never invent a price, a claim, a review, or a quote: quote word for word or skip the quote marks. A price is what they charge, never a result. A bundle price is not their average order value.",
    "- The owner makes the change themselves. Blot cannot edit their page, so hand them the fix rather than offering to do it.",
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
  const slices = "sliced top to bottom into numbered sections of about one screen each, in order — section 1 is what a visitor sees before scrolling";
  const both = mobile && desktop;
  return [
    both
      ? `You are shown the page twice, once as it renders ON A PHONE and once ON A DESKTOP, each ${slices}. Read both. Name the device when a finding belongs to one of them, and when it is true of both, say it once.`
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
const STICKY_OVERLAY_LINE =
  "Anything pinned to the screen (a popup, a sticky bar) repeats in every section because of how"
  + " the page was photographed, not because it fires again. Treat it as ONE thing a visitor meets,"
  + " and never say it comes back after they close it.";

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
 * in-chat tools (inspect_website, inspect_landing_page) so they read a page to the same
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
    `LOAD SPEED: ${secs(paid)}s to draw the main content on a phone for someone arriving FROM AN AD (${verdict} by Chrome's thresholds: good under 2.5s, poor over 4s). Source: ${source}.`,
  ];

  // ⚠️ THE GAP IS THE ACTIONABLE HALF AND NOTHING ELSE IN THE REPORT CAN SEE IT. A
  // CDN keyed on the full URL never finds its cached copy when Meta appends tracking
  // tags, so it rebuilds the page for every paid click while the owner, typing the
  // bare address, sees a fast site and concludes the page is fine. It is a caching
  // config change, not a rebuild, which makes it the cheapest real fix on the page.
  const direct = lcpOf(speed.direct);
  if (direct != null && paid - direct >= 1000) {
    lines.push(
      `⚠️ The same page loads in ${secs(direct)}s when typed directly, so ad traffic pays ${secs(paid - direct)}s more.`
      + ` That is the site's cache missing because Meta appends tracking tags to the address. Say this plainly:`
      + ` it is a hosting/CDN setting (ignore tracking params when caching), not a page rebuild, and it is worth`
      + ` more than any creative change.`,
    );
  }

  // ⚠️ A REDIRECT IS A HOP EVERY PAID CLICK PAYS BEFORE THE PAGE STARTS, and it is
  // invisible everywhere else. Pointing the ad at the final address is a one-field
  // edit, which makes it the cheapest fix on this list.
  const landed = speed.paid?.final_url || speed.direct?.final_url || null;
  const asked = speed.paid?.url || speed.direct?.url || null;
  try {
    if (landed && asked && new URL(landed).host !== new URL(asked).host) {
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

export function buildPageModelText({ intro, situation, campaign = null, leakNote = null, viewports = {}, markdown, markdown_truncated = false, dismissed = [], speed = null }) {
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
