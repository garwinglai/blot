/**
 * [RESEARCH]: everything read for this campaign, as facts Blot argues from.
 *
 * Rendered from the saved record every turn, because the tool results it came from are
 * gone by the next one. Blind spots are said in plain words so Blot can name what it
 * could not see instead of implying it looked. Pure.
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

export function renderResearchBlock(research, { productTitle = null, sharedImages = [] } = {}) {
  if (!research?.sections) return "";
  const s = research.sections;
  const urls = new Map((sharedImages || []).map((i) => [i?.asset_id, i?.url]));
  const creatives = {
    ...s.creatives,
    shared: (s.creatives?.shared || []).map((c) => ({ asset_id: c.asset_id, ...c, thumbnail_url: urls.get(c.asset_id) || null })),
  };

  const parts = [
    `[RESEARCH] Read for ${productTitle || s.product?.title || "this product"} at ${research.gathered_at}.`,
    `What the owner told you: ${intakeLine(research.intake) || "nothing yet"}.`,
    section("PRODUCT", s.product),
    section("BRAND KIT (their own record; check the buyer against the product and page before leaning on it)", s.brand),
    section("LANDING PAGE", s.page),
    section("META ACCOUNT", s.account),
    section("PRICING, one option per campaign type this product could run", { options: s.economics?.options }),
    section("THIS PRODUCT'S PAST CAMPAIGNS IN BLOT", s.history),
    section("CREATIVES THEY SHARED", creatives),
  ];
  if (research.blind_to?.length) parts.push(`Could not see: ${research.blind_to.map((b) => BLIND[b] || b).join("; ")}.`);
  const stillSkipped = (research.product_skipped || []).filter((g) => s.product?.missing?.includes(g.id));
  if (stillSkipped.length) parts.push(`The owner went ahead without these product details: ${stillSkipped.map((g) => g.label.toLowerCase()).join(", ")}.`);
  if (research.gaps?.length) {
    const labels = research.gaps.map((g) => g.label.toLowerCase()).join(", ");
    parts.push(!research.continued_without_at ? `Still missing: ${labels}.`
      : research.questions_unasked ? `Never asked, because the owner went ahead before these questions were put to them: ${labels}. Ask each one in your reply and say what it changes.`
        : `The owner chose to go ahead without: ${labels}.`);
  }
  return parts.filter(Boolean).join("\n\n");
}
