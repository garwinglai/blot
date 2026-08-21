"use client";

import { useSeedOnOpen } from "@/hooks/ui/useSeedOnOpen";
import PlanFieldModal from "../PlanFieldModal";
import RadioCard from "./RadioCard";
import { optimizationEventOptions } from "@/lib/ads/plan/resolveOptimization";
import { normalizeToBlotObjective } from "@/lib/ads/business/objectiveMapping";

/**
 * Optimization-event editor — the conversion event Meta optimizes toward.
 *
 * ⚠️ THE OPTIONS COME FROM resolveOptimization, NOT FROM A LIST KEPT HERE. This
 * file used to hold its own copy and the two drifted apart: Leads was given a
 * single option (Lead) long after push started accepting CompleteRegistration
 * and Subscribe, and Sales was offered a "Link click" that validSalesEvent
 * silently coerced back to Purchase. A menu that disagrees with what push
 * accepts is a value that dies at the last inch, after surviving every layer of
 * code beneath it.
 */
const EVENT_COPY = {
  PURCHASE: { label: "Purchase", desc: "A completed sale. The strongest signal, and it needs about 50 a week for Meta to learn from." },
  INITIATE_CHECKOUT: { label: "Initiate checkout", desc: "Someone started checking out. Use it when purchases are too rare to learn from." },
  ADD_TO_CART: { label: "Add to cart", desc: "Higher up the funnel, so more volume and a weaker signal." },
  VIEW_CONTENT: { label: "View content", desc: "A product page view. Broad signal for small budgets that cannot reach the purchase bar." },
  LINK_CLICK: { label: "Link click", desc: "A tap on your ad. Use it when no pixel events are firing yet." },
  LANDING_PAGE_VIEWS: { label: "Landing page views", desc: "People who actually reached your page, not just tapped. Needs your pixel on the page." },
  SUBSCRIBE: { label: "Subscribe", desc: "A paid plan started. Closest to revenue, and usually too rare to optimize on early." },
  COMPLETE_REGISTRATION: { label: "Complete registration", desc: "An account created or a free trial started. The honest event for a signup." },
  LEAD: { label: "Lead", desc: "Someone gave you their details, through a form or a message." },
  REACH: { label: "Reach", desc: "Show it to the most different people for the lowest cost." },
  THRUPLAY: { label: "ThruPlay", desc: "Video watched to 15 seconds or to the end." },
  POST_ENGAGEMENT: { label: "Post engagement", desc: "Likes, comments, shares, and saves." },
  IMPRESSIONS: { label: "Impressions", desc: "The most times shown, even if that means the same people again. Cheapest per view, weakest signal." },
  AD_RECALL_LIFT: { label: "Ad recall", desc: "People Meta thinks would remember seeing your ad two days later. The closest awareness gets to a real result." },
};

export default function OptimizationEventEditor({ isOpen, onClose, objective, currentEvent, onSave }) {
  const options = optimizationEventOptions(objective);
  /**
   * ⚠️ AN UNSET ROW OPENS WITH NOTHING SELECTED. This used to seed
   * defaultOptimizationEvent, so a row deliberately cleared by an objective
   * change opened with Purchase (or Link click) already ticked — and the owner
   * closing the modal, or hitting save on the pre-tick, recorded a decision they
   * never made. That is the same silent default the launch gate exists to catch,
   * arriving through the menu instead. Blank means blank; the default is push's
   * last-resort fallback, not a suggestion wearing a radio button.
   */
  const [event, setEvent] = useSeedOnOpen(isOpen, currentEvent || "");

  // Sales and Leads pick a conversion event; upper-funnel picks a delivery goal.
  const family = normalizeToBlotObjective(objective);
  const isConversion = family === "SALES" || family === "LEADS";

  return (
    <PlanFieldModal
      isOpen={isOpen}
      onClose={onClose}
      title={isConversion ? "Conversion event" : "Optimization goal"}
      description={
        isConversion
          ? "The conversion Meta optimizes delivery toward. Stepping up the funnel trades signal quality for volume."
          : "The result Meta optimizes delivery toward."
      }
      onSave={() => onSave(event)}
      canSave={!!event && event !== currentEvent}
    >
      {options.map((key) => {
        const copy = EVENT_COPY[key] || { label: key, desc: null };
        return (
          <RadioCard
            key={key}
            selected={event === key}
            onSelect={() => setEvent(key)}
            title={copy.label}
            description={copy.desc}
          />
        );
      })}
    </PlanFieldModal>
  );
}
