"use client";

/**
 * "What Blot decided / What Meta decides" — honest transparency
 * about the division of labor between Blot's strategy and Meta's AI.
 */
export default function DecisionSplit({ data }) {
  const pd = data || {};
  const adSetCount = pd.ad_sets?.length || 1;
  const objective = pd.objective || "SALES";
  const geo = pd.audience?.geo;
  const geoLabel = geo?.states?.length
    ? `${geo.states.join(", ")}`
    : "United States";

  const optDetail = pd.optimization_event_detail;
  const optEvent = pd.optimization_event || pd.ad_sets?.[0]?.optimization_event;
  const optLabel = optDetail?.switched_from_purchase
    ? `Optimizing for add-to-cart — your budget supports ~${optDetail.weekly_purchases} purchases/week, but ~${optDetail.weekly_atc} add-to-carts, giving Meta more data to learn from`
    : `Optimizing for ${OPT_EVENT_LABELS[optEvent] || "purchases"}`;

  return (
    <div>
      <h4 className="text-sm font-medium text-ink mb-3">How your campaign works</h4>
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <p className="text-[11px] font-medium text-plum uppercase tracking-wider">Blot decides</p>
          <ul className="space-y-1.5 text-[13px] text-ink/70 leading-relaxed">
            <li>Campaign objective: {OBJECTIVE_LABELS[objective] || objective}</li>
            <li>{optLabel}</li>
            <li>Budget and how long to run</li>
            <li>Target location: {geoLabel}</li>
            <li>{adSetCount} ad set{adSetCount > 1 ? "s" : ""} with budget split</li>
            <li>When to kill, scale, or refresh</li>
            <li>Break-even targets and safety rules</li>
          </ul>
        </div>
        <div className="space-y-2">
          <p className="text-[11px] font-medium text-slate uppercase tracking-wider">Meta decides</p>
          <ul className="space-y-1.5 text-[13px] text-ink/70 leading-relaxed">
            <li>Who sees your ads (within your audience)</li>
            <li>When to show them (time of day)</li>
            <li>Where to show them (Feed, Stories, Reels)</li>
            <li>How much to bid per impression</li>
            <li>Which creative gets shown more</li>
            <li>Pacing spend across the campaign</li>
          </ul>
        </div>
      </div>
    </div>
  );
}

const OBJECTIVE_LABELS = {
  SALES: "Sales",
  LEADS: "Leads",
  TRAFFIC: "Traffic",
  AWARENESS: "Awareness",
  ENGAGEMENT: "Engagement",
};

const OPT_EVENT_LABELS = {
  PURCHASE: "purchases",
  ADD_TO_CART: "add-to-cart",
  LEAD: "leads",
  LANDING_PAGE_VIEW: "landing page views",
  LINK_CLICK: "link clicks",
};
