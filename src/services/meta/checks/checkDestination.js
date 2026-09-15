/**
 * Pre-launch gate: every ad that needs a link has one.
 *
 * Meta sends sales, traffic and website-lead ads to a page, and won't run them without a link
 * (pageLinkRule). There is no fallback to the business homepage, so an ad with no link of its
 * own and no product page blocks the launch until the owner adds one. Like the lead form gate
 * it is a pointer: the link goes in the ad's Destination field, and `missing_ad_indexes` says
 * which ads to open.
 *
 * Severity: soft (dropped) when no ad needs a link; hard otherwise, ok once every one has it.
 * Gate schema (shared): { id, ok, severity, title, detail, cta, meta? }
 */
import { adNeedsPageLink, adsMissingPageLink } from "@/lib/ads/plan/pageLinkRule";

function listAds(indexes) {
  const labels = indexes.map((i) => `Ad ${i + 1}`);
  return labels.length <= 2 ? labels.join(" and ") : `${labels.slice(0, -1).join(", ")}, and ${labels.at(-1)}`;
}

export function checkDestination({ planData, creatives = [], planLandingUrl = null }) {
  const rows = Array.isArray(creatives) ? creatives : [];
  if (!rows.some((c) => adNeedsPageLink(planData, c))) {
    return { id: "destination", ok: true, severity: "soft", title: "Ad links not required", detail: "", cta: null };
  }

  const missing = adsMissingPageLink(planData, rows, planLandingUrl);
  if (!missing.length) {
    return {
      id: "destination",
      ok: true,
      severity: "hard",
      title: "Every ad has a link",
      detail: "Each ad sends people to the page in its Destination.",
      cta: null,
    };
  }

  const one = missing.length === 1;
  return {
    id: "destination",
    ok: false,
    severity: "hard",
    title: one ? `Add a link to Ad ${missing[0] + 1}` : "Add a link to your ads",
    detail: `${listAds(missing)} ${one ? "has" : "have"} no link. Meta sends people who tap ${one ? "it" : "them"} to a page, so ${one ? "it" : "they"} can't launch without one. Add it in the ad's Destination, or add the page to the product.`,
    cta: { label: "Add the link", href: null },
    meta: { missing_ad_indexes: missing },
  };
}
