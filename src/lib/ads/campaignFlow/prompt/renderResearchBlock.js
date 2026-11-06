/**
 * [RESEARCH]: what was read for this campaign, as facts Blot argues from.
 *
 * Rendered from the saved record every turn, because the tool results it came from are
 * gone by the next one. Blind spots are said in plain words so Blot can name what it
 * could not see instead of implying it looked. Pure.
 *
 * ## ⚠️ SCOPED, BECAUSE A STEP CANNOT VOLUNTEER WHAT IT CANNOT SEE
 *
 * Live 2026-09-19: the ads step put the angles up wrapped in page load times and budget
 * maths, which buries the one decision being asked for. The first fix was a line in the
 * brief telling Blot not to mention any of it — an instruction competing with every other
 * instruction, and with a pricing table sitting right there in its context.
 *
 * So the step is handed the half it works from. `creative` is what writes an ad: what the
 * product is, who the buyer is, what the page says, what they shared, which ARGUMENTS this
 * product's own campaigns have already won and lost on, and HOW MANY ADS THE BUDGET CAN
 * READ. It does NOT carry the pricing options, the ad account, the pixel, past costs, or
 * the page AUDIT (its findings, its speed, its verdict) — that is media-buying evidence,
 * and it belongs to the build and the handoff, which is where the owner is finally told
 * all of it.
 *
 * ⚠️ THE AD CEILING IS THE ONE THING THE MONEY IS ALLOWED TO DECIDE HERE, and it arrives
 * as a COUNT, never as the budget figure to reason from — see `capacitySection`. Handing
 * the step the daily budget would put the maths back; handing it no size at all let a
 * $50/day set ship with six ads in it.
 *
 * ⚠️ THE ANGLE HISTORY IS THE ONE PART OF `history` THIS SCOPE KEEPS, and it was missing
 * for the whole first run of this step. Scoping the step to the creative half took the
 * costs out, correctly, and took the record of which angles had already won or lost out
 * with them — so the one step that picks angles was the one step that could not see how
 * the last ones did. `creativeHistory` splits that record: the arguments stay, the
 * economics band and the budget/duration config go with the build.
 */
import { renderClientBlock } from "./renderClientBlock";
import { formatMoney } from "@/lib/utils/money";
import { factLines } from "./factLines";
import { deriveAdCapacity } from "../angles/adCapacity";

const BLIND = {
  landing_page_unreadable: "the landing page would not load",
  no_campaign_history: "this ad account has no past campaigns",
  past_campaigns_unreadable: "past campaigns could not be read",
  no_pixel_assigned: "no pixel is assigned to this ad account",
  pixel_unreadable: "the pixel could not be read",
  pixel_records_no_conversions: "the pixel recorded no purchases or leads in the last 28 days",
};

function intakeLine(intake = {}) {
  const money = (c) => formatMoney(c, intake.currency || "USD");
  return [
    intake.daily_budget_cents ? `daily budget ${money(intake.daily_budget_cents)}` : intake.budget_deferred ? "budget left to Blot" : null,
    intake.goal ? `wants "${intake.goal}"` : intake.goal_deferred ? "goal left to Blot" : null,
    intake.objective ? `asked for a ${intake.objective} campaign` : null,
    intake.close_rate_pct ? `${intake.close_rate_pct}% of leads close` : null,
    intake.lead_value_cents ? `a lead is worth ${money(intake.lead_value_cents)}` : null,
    intake.stated_cost_per_result_cents ? `a result costs them ${money(intake.stated_cost_per_result_cents)} today` : null,
    intake.lead_destination ? `chose ${intake.lead_destination === "WEBSITE" ? "their website" : "an Instant Form"} for where leads go` : null,
  ].filter(Boolean).join(", ");
}

function section(title, value) {
  const lines = factLines(value, "  ");
  return lines.length ? [title, ...lines].join("\n") : null;
}

/**
 * The page as the ads need it: what it says and what it promises. The audit half —
 * findings, speed, verdict, what is working — is a list of things to fix, which is a
 * different conversation and a later one.
 *
 * ⚠️ NOT THE AUDIT'S SUMMARY EITHER. It is the audit's verdict in prose ("the two things to
 * fix first are the load time…"), so the ads were written beside a page critique. The owner's
 * own words are in site_copy; the price the ads may quote is in PRODUCT.
 */
/**
 * ⚠️ AN EARLIER READ SAYS ITS DATE IN ITS OWN WORDS (dogfood 2026-11-01). The date sat in a field of
 * its own and Blot still wrote "your page loads in 4.4s" as today's fact. Now the speed and the
 * findings carry it, so they cannot be quoted without it. Pure.
 */
export function datedPage(page) {
  if (!page?.checked_on) return page;
  const asOf = ` (from a check on ${page.checked_on}; read the page again before calling it current)`;
  return {
    ...page,
    speed: page.speed && !page.speed.includes(page.checked_on) ? `${page.speed}${asOf}` : page.speed,
    findings: page.findings?.length ? { checked_on: page.checked_on, items: page.findings } : page.findings,
  };
}

function creativePage(page) {
  if (!page) return null;
  const { read, url, page_type: pageType, promotion, site_copy: siteCopy, reason } = page;
  return { read, url, page_type: pageType, promotion, site_copy: siteCopy, reason };
}

/**
 * What the owner said that shapes the WORDS.
 *
 * ⚠️ STILL NOT THE BUDGET AS A FIGURE TO REASON WITH. The budget reaches this step only
 * through WHAT THIS BUDGET CAN TEST below, which is a COUNT of ads and the sentence that
 * earns it. The difference matters: a daily figure sitting in the intake line is one a
 * model wraps its angles in, which is the thing scoping this step fixed. A ceiling on how
 * many ads the test can carry is the one decision the money actually governs here.
 */
function creativeIntakeLine(intake = {}) {
  return [
    intake.goal ? `wants "${intake.goal}"` : intake.goal_deferred ? "goal left to Blot" : null,
    intake.objective ? `asked for a ${intake.objective} campaign` : null,
  ].filter(Boolean).join(", ");
}

/**
 * The past campaigns as the ADS need them: which arguments won, which only Meta favored,
 * which lost a fair test. Its economics half — what a result cost, what it ran on — is
 * media-buying evidence and stays with the build, same rule as the rest of this scope.
 */
function creativeHistory(history) {
  const c = history?.creative;
  // What KIND of ad won (picture, hook type, offer) counts on its own: a product can have that
  // history before any single angle has a clean read. See creativeTags.js.
  if (!c || !(c.proven?.length || c.meta_favored?.length || c.weak?.length || c.tags)) return null;
  return { campaign_count: history.campaign_count, last_run_date: history.last_run_date, ...c };
}

/**
 * How many ads this budget can carry. The owner is told this number at the angle and concept
 * steps and picks against it, so Blot sees the same figure and its reason, nothing else.
 */
function capacitySection(research) {
  const capacity = deriveAdCapacity(research);
  if (!capacity) return null;
  return [
    "WHAT THIS BUDGET CAN TEST",
    `  ${capacity.sentence}`,
    "  This is a ceiling on ADS, not on angles: three angles with one ad each and two angles where one carries two both fit inside the same number. The owner is shown it and picks against it.",
  ].join("\n");
}

export const RESEARCH_SCOPES = Object.freeze({ FULL: "full", CREATIVE: "creative", OFFER: "offer" });

/**
 * The brand kit with its CONCLUSIONS taken out, for the step that writes the arguments.
 *
 * Today that is only `business.value_props`. The other two conclusion fields, the buyer's
 * `pain_points` and `use_cases`, were retired from the brand kit on 2026-09-29 (after the
 * measurement below) and brandSection no longer reads them, so there is nothing of theirs
 * left to strip. The history stays because it is why value_props is still stripped here.
 *
 * ⚠️ THE INSTRUCTION AND THE MENU WERE TWO LINES APART. The header said "evidence to reason
 * from and never a list of angles to pick off", and directly under it sat six finished
 * problem statements. An instruction competing with its own context loses, and it did:
 * across twelve real runs, `pain_points` items 2 and 4 became the angles in 12 of 12, and
 * `pain` carried 17 of 33 ads while nine of the fourteen motivations were never used once.
 *
 * ⚠️ MEASURED BEFORE SHIPPING, 2026-09-23, four variants and twelve trials on the same
 * record, same brief, same model — only this block changed:
 *
 *     today                                  pain 46% of ads
 *     pain points rewritten as prose         pain 33%
 *     pain points removed                    pain 21%
 *     all three conclusion fields removed    pain  0%, six motivations, evenly spread
 *
 * Rewriting them as prose barely helped, which is the finding that matters: the format was
 * never the problem. A written conclusion is a menu whatever shape it is printed in.
 *
 * What stays is everything the conclusions were drawn FROM — what the business says it
 * is, its industry, who the owner says the buyer is, how they speak, what
 * their page says, what has already been tested. The arguments are Blot's to make from
 * that, which is the whole of what this step is for. Every other scope keeps the full kit:
 * the pricing and the handoff read those fields as facts, not as prompts to invent from.
 */
/**
 * ⚠️ THE CHAT'S RESEARCH CARRIES THE BUSINESS, NOT ITS LINES (dogfood 2026-11-01). With the brand kit's
 * value props and voice lines and the landing page's own text in view, campaign angles came back as
 * those lines said back ("why is my cost per sale going up?", the 2.5x ROAS review), after plain
 * chat had moved to the short summary. Blot keeps who the business is, who buys, the rules, and what
 * the page offers and what it costs; the ad writer and the claims judge still read every word. Pure.
 */
export function chatBrand(brand) {
  if (!brand || typeof brand !== "object") return brand;
  const { business = {}, buyer, voice = {}, special_ad_categories: special, found, missing } = brand;
  return {
    found, missing,
    business: { name: business.name, website: business.website, industry: business.industry, description: business.description },
    buyer,
    voice: { words_to_avoid: voice.words_to_avoid, off_limits: voice.off_limits },
    special_ad_categories: special,
  };
}

/** The product for the chat: its name, price and economics, never its description (as plain chat). Pure. */
export function chatProduct(product) {
  if (!product || typeof product !== "object") return product;
  const { description: _description, ...rest } = product;
  return rest;
}

/**
 * The page for the chat: its offer, price notes, dated findings and speed. Never its raw copy, nor the
 * check's praise ("working") or prose summary, which quote the page's reviews and lines. Pure.
 */
export function chatPage(page) {
  if (!page) return page;
  const { site_copy: _copy, working: _working, summary: _summary, ...rest } = datedPage(page);
  return rest;
}

function rawBrand(brand, { keepWhatItDoes = false } = {}) {
  if (!brand || typeof brand !== "object") return brand;
  const { business, ...rest } = brand;
  return {
    ...rest,
    // ⚠️ ON THE V2 ROAD WHAT IT DOES STAYS. value_props are what the product does, a fact the
    // concept has to show, and the owner now writes them ("What it does"). With them hidden
    // Blot never once showed the ads it makes (2026-09-30), because only one clause said so.
    ...(business ? { business: keepWhatItDoes ? business : (({ value_props, ...b }) => b)(business) } : {}),
  };
}

export function renderResearchBlock(research, { productTitle = null, sharedImages = [], scope = RESEARCH_SCOPES.FULL, creativeV2 = false } = {}) {
  if (!research?.sections) return "";
  const s = research.sections;
  const creativeOnly = scope === RESEARCH_SCOPES.CREATIVE;

  /**
   * The offer step got NO research block at all until 2026-09-23, and it showed.
   *
   * ⚠️ IT ASKED FOR THE PRICE IT WAS ALREADY HOLDING. Live, the owner typed "i want to
   * offer 20% off" and Blot came back with a budget essay and "what does Blot charge per
   * month, and do signups go into a free trial first or straight to paid?" — while the
   * record said $59, 75% margin, $44.25 break-even, and Blot had used those very figures
   * to price the campaign in the same reply. Asking an owner for a number they can see you
   * already used is the clearest possible signal that nothing is being remembered.
   *
   * It is a one-question step, so it gets one question's worth: what the thing is and what
   * it sells for, and what their page already advertises. The costs, the gaps and the
   * account stay out — a step that cannot see a figure cannot volunteer it, which is the
   * same rule the creative scope was cut on.
   */
  if (scope === RESEARCH_SCOPES.OFFER) {
    return [
      `[RESEARCH] Read for ${productTitle || s.product?.title || "this product"} at ${research.gathered_at}.`
      + " This is only what the offer question needs: what the product is, what it sells for, and what their"
      + " page already advertises. You already know these — do not ask for any of them. The costs, the open"
      + " questions and the account are not here and are not this step's to raise.",
      `What the owner told you: ${creativeIntakeLine(research.intake) || "nothing yet"}.`,
      section("PRODUCT", s.product),
      section("LANDING PAGE", creativePage(s.page)),
    ].filter(Boolean).join("\n\n");
  }
  const urls = new Map((sharedImages || []).map((i) => [i?.asset_id, i?.url]));
  const creatives = {
    ...s.creatives,
    shared: (s.creatives?.shared || []).map((c) => ({ asset_id: c.asset_id, ...c, thumbnail_url: urls.get(c.asset_id) || null })),
  };

  /**
   * ⚠️ THE V2 AD STEP READS A PROFILE, NOT THE RESEARCH (owner call 2026-10-01). What the
   * experiment that beat the pipeline was given: the business in plain facts, the buyer, the
   * voice. The brand kit record and the raw page text are what the ads kept repeating.
   */
  if (creativeOnly && creativeV2) {
    const told = creativeIntakeLine(research.intake);
    return [
      // Only when there is something: "nothing yet" above the angle they chose read as a contradiction.
      told ? `What the owner told you: ${told}.` : null,
      renderClientBlock(s),
      section("HOW THIS PRODUCT'S PAST ADS PERFORMED", creativeHistory(s.history)),
      section("CREATIVES THEY SHARED", creatives),
      capacitySection(research),
    ].filter(Boolean).join("\n\n");
  }

  const parts = [
    `[RESEARCH] Read for ${productTitle || s.product?.title || "this product"} at ${research.gathered_at}.${
      creativeOnly ? " This is the half the ads are written from: what the product is, who buys it, what the page says, what they shared, and which angles it has already been tested on. The costs, the account and the page's own problems are not here and are not this step's to raise." : ""}`,
    `What the owner told you: ${(creativeOnly ? creativeIntakeLine(research.intake) : intakeLine(research.intake)) || "nothing yet"}.`,
    section("PRODUCT", creativeOnly ? s.product : chatProduct(s.product)),
    section(
      creativeOnly
        // ⚠️ NAMED AS EVIDENCE BECAUSE IT RENDERS AS A MENU. `pain points:` followed by
        // eight items, read by a model asked for two or three angles, is an invitation to
        // map item to angle — and that is exactly what six live dogfoods did, leading with
        // the first pain point every time while five others went untouched.
        /**
         * ⚠️ THE BUYER IS THE OWNER'S OWN ANSWER AND IS NOT BLOT'S TO REPLACE. This line
         * used to read "check the buyer against the product and page before leaning on
         * it", which invited exactly what happened live 2026-09-22: the kit said "founders
         * of product and service businesses who run their own Meta ads, want to save time,
         * and are interested in an AI agent to run and manage them", and Blot opened with
         * "founders who already run their own Meta ads and are quietly bleeding money on
         * it" — a different buyer, invented, in the one field the owner had filled in
         * deliberately. Sharpening what moves that buyer is the work; swapping them out is
         * planning a campaign for someone else's customers.
         *
         * The rest of the kit stays evidence: the voice examples are things somebody
         * wrote down once, and an angle copied off them is transcription.
         */
        ? "BRAND KIT (their own record of the business). ⚠️ WHO THE BUYER IS is the owner's own answer and stands: write to THEM, and sharpen what moves them rather than deciding they are somebody else. What hurts them and what this is worth are NOT here — those are yours to work out from what the business says it does, what its page says, and how it speaks"
        : "BRAND KIT (their own record). ⚠️ WHO THE BUYER IS is the owner's own answer and stands; everything else is evidence to weigh against the product and the page",
      creativeOnly ? rawBrand(s.brand, { keepWhatItDoes: creativeV2 }) : chatBrand(s.brand),
    ),
    section("LANDING PAGE", creativeOnly ? creativePage(s.page) : chatPage(s.page)),
    creativeOnly ? null : section("META ACCOUNT", s.account),
    creativeOnly ? null : section("PRICING, one option per campaign type this product could run", { options: s.economics?.options }),
    creativeOnly
      ? section(
        "HOW THIS PRODUCT'S PAST ANGLES PERFORMED",
        creativeHistory(s.history),
      )
      : section("THIS PRODUCT'S PAST CAMPAIGNS IN BLOT", s.history),
    // ⚠️ NOT ON THE V2 ROAD. None of these ever ran, so they are Blot's own untested menus, and
    // handed back as research they came back as the same menu in the same order (2026-09-29).
    creativeOnly && !creativeV2 ? section("CAMPAIGNS BLOT HAS BUILT FOR THIS PRODUCT BEFORE, and the angles each ran", { campaigns: s.past_campaigns }) : null,
    section("CREATIVES THEY SHARED", creatives),
    creativeOnly ? capacitySection(research) : null,
  ];
  if (!creativeOnly && research.blind_to?.length) parts.push(`Could not see: ${research.blind_to.map((b) => BLIND[b] || b).join("; ")}.`);
  // Kept in both scopes: a detail they went ahead without is a fact the copy must not
  // invent, which is as true when writing a hook as when pricing the plan.
  const stillSkipped = (research.product_skipped || []).filter((g) => s.product?.missing?.includes(g.id));
  if (stillSkipped.length) parts.push(`The owner went ahead without these product details: ${stillSkipped.map((g) => g.label.toLowerCase()).join(", ")}.`);
  if (!creativeOnly && research.gaps?.length) {
    const labels = research.gaps.map((g) => g.label.toLowerCase()).join(", ");
    parts.push(!research.continued_without_at ? `Still missing: ${labels}.`
      : research.questions_unasked ? `Never asked, because the owner went ahead before these questions were put to them: ${labels}. Ask each one in your reply and say what it changes.`
        : `The owner chose to go ahead without: ${labels}.`);
  }
  return parts.filter(Boolean).join("\n\n");
}
