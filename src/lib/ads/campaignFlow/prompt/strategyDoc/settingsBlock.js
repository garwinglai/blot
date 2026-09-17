/** How the campaign is set up, in a few sentences with the reason for each call. Pure. */
import { clean, join, label, lowerFirst, para } from "./docFormat";
import { OBJECTIVE_LABEL, destination } from "./summaryBlock";

export const SETTINGS_MARKER = "{{settings}}";

const BIDDING = {
  neutral: "Meta sets the bids",
  aggressive: "bids run high for volume, at a higher cost each",
  profit_protective: "bids are capped at your break-even cost",
};

const countryName = (code) => {
  try { return new Intl.DisplayNames(["en"], { type: "region" }).of(String(code).toUpperCase()) || code; } catch { return code; }
};

export function geoText(geo) {
  if (!geo) return "the United States";
  if (geo.scope === "local") return geo.radius_miles ? `within ${geo.radius_miles} miles of your business` : "near your business";
  if (geo.cities?.length) return geo.cities.map((c) => [c.name, c.region].filter(Boolean).join(", ")).join(" and ");
  if (geo.states?.length) return geo.states.join(", ");
  return geo.countries?.length ? geo.countries.map(countryName).join(", ") : "the United States";
}

function audienceText(audience) {
  return audience?.mode === "interest_bound" && audience.interests?.length
    ? `Delivery stays inside ${audience.interests.join(", ")}`
    : "An Advantage+ audience, so Meta picks who sees each ad";
}

export function renderSettingsBlock(ctx) {
  if (!ctx) return "";
  const { strategy } = ctx;
  const where = destination(ctx);
  const offer = clean(strategy.offer?.description);
  return join(
    label("How it's set up"),
    para(`${OBJECTIVE_LABEL[strategy.objective] || strategy.objective}${where ? `, with the result landing on ${where}` : ""}`, clean(strategy.objective_why)),
    para(`${audienceText(strategy.audience)}, across ${geoText(strategy.geo)}`, clean(strategy.audience?.reason)),
    para(
      `${BIDDING[strategy.bid_posture] || BIDDING.neutral}, ${offer ? `the offer is ${lowerFirst(offer)}` : "no offer, so the ads run at full price"}, and the window is ${strategy.duration_days} days with no end date`,
      clean(strategy.duration_why),
    ),
  );
}
