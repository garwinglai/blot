/**
 * Meta's settings, turned into rows a person can read.
 *
 * ⚠️ THESE ARE THE SETTINGS, NOT THE PERFORMANCE. Everything here answers "how is this
 * configured", never "how is it doing" — that is Meta's Data. The split matters because
 * the whole point of this tab is to show what Blot's actions CHANGED, and a number that
 * moves on its own every hour cannot show that.
 *
 * Pure functions over the transformed Meta shapes (the transform.js in each services/meta entity folder), so the
 * components stay presentational and this stays testable.
 */

const money = (cents) => (cents == null ? null : `$${(cents / 100).toLocaleString(undefined, { maximumFractionDigits: 2 })}`);

const titleCase = (s) =>
  typeof s === "string" && s
    ? s.toLowerCase().replace(/_/g, " ").replace(/(^|\s)\w/g, (m) => m.toUpperCase())
    : null;

/** "Sep 3, 2026" — a date the owner can match against their calendar. Null-safe. */
function shortDate(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? null
    : d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

/** Daily or lifetime, whichever Meta actually has, said in the owner's words. */
export function budgetRow(entity) {
  if (entity?.dailyBudget) return { label: "Budget", value: `${money(entity.dailyBudget)} per day` };
  if (entity?.lifetimeBudget) return { label: "Budget", value: `${money(entity.lifetimeBudget)} total` };
  return { label: "Budget", value: null };
}

/**
 * Where the budget LIVES, which decides where a scale acts. A campaign carrying its own
 * budget is Advantage+ Campaign Budget and Meta splits it; otherwise each ad set holds its
 * own. Getting this wrong is how a scale lands on the wrong entity, so it is stated rather
 * than implied by which row happens to be filled in.
 */
export function budgetOwnerRow(campaign, adSets = []) {
  const campaignHasBudget = !!(campaign?.dailyBudget || campaign?.lifetimeBudget);
  const anyAdSetBudget = adSets.some((a) => a.dailyBudget || a.lifetimeBudget);
  if (campaignHasBudget && !anyAdSetBudget) {
    return { label: "Budget set at", value: "Campaign (Advantage+ campaign budget)" };
  }
  if (anyAdSetBudget) return { label: "Budget set at", value: "Each ad set" };
  return { label: "Budget set at", value: null };
}

export function campaignRows(campaign, adSets) {
  if (!campaign) return [];
  return [
    { label: "Objective", value: titleCase(campaign.objective?.replace(/^OUTCOME_/, "")) },
    { label: "Status", value: titleCase(campaign.effectiveStatus || campaign.status) },
    budgetRow(campaign),
    budgetOwnerRow(campaign, adSets),
    { label: "Bid strategy", value: titleCase(campaign.bidStrategy) },
    { label: "Spend limit", value: campaign.spendCap ? money(campaign.spendCap) : "None" },
    { label: "Started", value: shortDate(campaign.startTime) },
    { label: "Ends", value: shortDate(campaign.endTime) || "No end date" },
  ].filter((r) => r.value != null);
}

/** Placements: Advantage+ (Meta chooses) vs the explicit list the owner pinned. */
export function placementsValue(targeting) {
  const platforms = targeting?.publisherPlatforms || [];
  if (!platforms.length) return "Advantage+ (Meta places them)";
  return platforms.map((p) => titleCase(p)).join(", ");
}

/** Age, gender and locations, or the fact that Meta is choosing them. */
export function audienceValue(targeting) {
  if (!targeting) return null;
  const bits = [];
  if (targeting.ageMin || targeting.ageMax) bits.push(`Age ${targeting.ageMin}-${targeting.ageMax}`);
  const g = targeting.genders || [];
  bits.push(g.length === 0 ? "All genders" : g.includes(1) && g.includes(2) ? "All genders" : g.includes(1) ? "Men" : "Women");
  const geo = targeting.geoLocations || targeting.raw?.geo_locations;
  const countries = geo?.countries || [];
  const cities = geo?.cities || [];
  if (countries.length) bits.push(countries.join(", "));
  if (cities.length) bits.push(`${cities.length} ${cities.length === 1 ? "city" : "cities"}`);
  return bits.join(" · ") || null;
}

export function adSetRows(adSet) {
  if (!adSet) return [];
  const t = adSet.targeting;
  return [
    { label: "Status", value: titleCase(adSet.effectiveStatus || adSet.status) },
    budgetRow(adSet),
    { label: "Optimizing for", value: adSet.optimizationGoalDisplay || titleCase(adSet.optimizationGoal) },
    // The conversion event IS the identity of a "result", so it is named, not implied.
    { label: "Conversion event", value: titleCase(adSet.promotedObject?.custom_event_type) },
    { label: "Audience", value: audienceValue(t) },
    { label: "Placements", value: placementsValue(t) },
    { label: "Attribution", value: attributionValue(adSet.attributionSpec) },
    { label: "Billing", value: adSet.billingEventDisplay || titleCase(adSet.billingEvent) },
    { label: "Custom audiences", value: (t?.customAudiences || []).length ? `${t.customAudiences.length} applied` : null },
    { label: "Started", value: shortDate(adSet.startTime) },
    { label: "Ends", value: shortDate(adSet.endTime) || "No end date" },
  ].filter((r) => r.value != null);
}

/** "7-day click, 1-day view" — the window conversions are credited on. */
export function attributionValue(spec) {
  if (!Array.isArray(spec) || !spec.length) return null;
  const parts = spec
    .map((s) => {
      const days = s.window_days ?? s.windowDays;
      if (!days) return null;
      const kind = String(s.event_type || s.eventType || "").toLowerCase();
      return `${days}-day ${kind.includes("view") ? "view" : "click"}`;
    })
    .filter(Boolean);
  return parts.length ? parts.join(", ") : null;
}

/**
 * ⚠️ THE COPY LIVES ON `ad.creative`, NOT ON THE AD. transformAd nests everything the
 * viewer actually reads — headline, body, button, destination — one level down under
 * `creative`, and reading them off the ad returns undefined for every one of them, which
 * filters to an ad row showing nothing but its status.
 */
export function adRows(ad) {
  if (!ad) return [];
  const c = ad.creative || {};
  return [
    { label: "Status", value: titleCase(ad.effectiveStatus || ad.status) },
    { label: "Headline", value: c.title || null },
    { label: "Primary text", value: c.body || null },
    { label: "Button", value: c.callToActionDisplay || titleCase(c.callToAction) },
    { label: "Destination", value: c.linkUrl || null },
  ].filter((r) => r.value != null);
}
