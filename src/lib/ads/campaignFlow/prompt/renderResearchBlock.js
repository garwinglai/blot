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
 * product is, who the buyer is, what the page says, what they shared. It does NOT carry
 * the pricing options, the ad account, the pixel, past costs, or the page AUDIT (its
 * findings, its speed, its verdict) — that is media-buying evidence, and it belongs to the
 * build and the handoff, which is where the owner is finally told all of it.
 */
import { formatMoney } from "@/lib/utils/money";
import { factLines } from "./factLines";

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
 * `summary_price_note` stays: it is the rule that stops a hook quoting a price the
 * product does not charge, which is a copy-safety check, not a page critique.
 */
function creativePage(page) {
  if (!page) return null;
  const { read, url, page_type: pageType, summary, summary_price_note: priceNote, promotion, site_copy: siteCopy, reason } = page;
  return { read, url, page_type: pageType, summary, summary_price_note: priceNote, promotion, site_copy: siteCopy, reason };
}

/** What the owner said that shapes the WORDS. Their budget is not one of those things. */
function creativeIntakeLine(intake = {}) {
  return [
    intake.goal ? `wants "${intake.goal}"` : intake.goal_deferred ? "goal left to Blot" : null,
    intake.objective ? `asked for a ${intake.objective} campaign` : null,
  ].filter(Boolean).join(", ");
}

export const RESEARCH_SCOPES = Object.freeze({ FULL: "full", CREATIVE: "creative" });

export function renderResearchBlock(research, { productTitle = null, sharedImages = [], scope = RESEARCH_SCOPES.FULL } = {}) {
  if (!research?.sections) return "";
  const s = research.sections;
  const creativeOnly = scope === RESEARCH_SCOPES.CREATIVE;
  const urls = new Map((sharedImages || []).map((i) => [i?.asset_id, i?.url]));
  const creatives = {
    ...s.creatives,
    shared: (s.creatives?.shared || []).map((c) => ({ asset_id: c.asset_id, ...c, thumbnail_url: urls.get(c.asset_id) || null })),
  };

  const parts = [
    `[RESEARCH] Read for ${productTitle || s.product?.title || "this product"} at ${research.gathered_at}.${
      creativeOnly ? " This is the half the ads are written from: what the product is, who buys it, what the page says, what they shared. The costs, the account and the page's own problems are not here and are not this step's to raise." : ""}`,
    `What the owner told you: ${(creativeOnly ? creativeIntakeLine(research.intake) : intakeLine(research.intake)) || "nothing yet"}.`,
    section("PRODUCT", s.product),
    section("BRAND KIT (their own record; check the buyer against the product and page before leaning on it)", s.brand),
    section("LANDING PAGE", creativeOnly ? creativePage(s.page) : s.page),
    creativeOnly ? null : section("META ACCOUNT", s.account),
    creativeOnly ? null : section("PRICING, one option per campaign type this product could run", { options: s.economics?.options }),
    creativeOnly ? null : section("THIS PRODUCT'S PAST CAMPAIGNS IN BLOT", s.history),
    section("CREATIVES THEY SHARED", creatives),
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
