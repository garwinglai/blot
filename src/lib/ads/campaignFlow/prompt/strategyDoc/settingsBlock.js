/** The campaign's settings, each with why it was chosen. Pure. */
import { clean, fence, heading, join } from "./docFormat";
import { OBJECTIVE_LABEL, destination } from "./summaryBlock";

export const SETTINGS_MARKER = "{{settings}}";

const BIDDING = {
  neutral: "Meta sets the bids",
  aggressive: "Bids high to get more results, at a higher cost each",
  profit_protective: "Bids capped at your break-even cost",
};

const countryName = (code) => {
  try { return new Intl.DisplayNames(["en"], { type: "region" }).of(String(code).toUpperCase()) || code; } catch { return code; }
};

export function geoText(geo) {
  if (!geo) return "United States";
  if (geo.scope === "local") return geo.radius_miles ? `Within ${geo.radius_miles} miles of your business` : "Near your business";
  if (geo.cities?.length) return geo.cities.map((c) => [c.name, c.region].filter(Boolean).join(", ")).join(" · ");
  if (geo.states?.length) return geo.states.join(", ");
  return geo.countries?.length ? geo.countries.map(countryName).join(", ") : "United States";
}

function audienceText(audience) {
  if (audience?.mode === "interest_bound" && audience.interests?.length) return `Only people interested in ${audience.interests.join(", ")}`;
  return "Advantage+ audience: Meta picks who sees each ad";
}

export function renderSettingsBlock(ctx) {
  if (!ctx) return "";
  const { strategy } = ctx;
  const where = destination(ctx);
  const rows = [
    { label: "Campaign type", value: OBJECTIVE_LABEL[strategy.objective] || strategy.objective, note: clean(strategy.objective_why) },
    where ? { label: strategy.objective === "LEADS" ? "Where people sign up" : "Where people go", value: where } : null,
    { label: "Who sees the ads", value: audienceText(strategy.audience), note: clean(strategy.audience?.reason) },
    { label: "Location", value: geoText(strategy.geo) },
    { label: "Watch window", value: `${strategy.duration_days} days, with no end date`, note: clean(strategy.duration_why) },
    { label: "Offer", value: clean(strategy.offer?.description) || "None. The ads run at full price" },
    { label: "Bidding", value: BIDDING[strategy.bid_posture] || BIDDING.neutral },
  ].filter(Boolean).map((r) => (r.note ? r : { label: r.label, value: r.value }));
  return join(heading("Campaign settings"), fence("facts", { rows }));
}
