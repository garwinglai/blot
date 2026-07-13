"use client";

import { useEffect, useState } from "react";
import PlanFieldModal from "../PlanFieldModal";
import RadioCard from "./RadioCard";

// Optimization-event editor — the conversion event Meta optimizes toward.
// Valid options depend on the objective; for Sales the user can step down
// the funnel (Purchase → ATC → View content → Link click) when purchase
// volume is too low for Meta to learn. Manual choice overrides Blot's
// auto-cascade (HITL — user has final say).
const EVENTS_BY_OBJECTIVE = {
  OUTCOME_SALES: ["PURCHASE", "ADD_TO_CART", "INITIATE_CHECKOUT", "VIEW_CONTENT", "LINK_CLICK"],
  OUTCOME_LEADS: ["LEAD"],
  OUTCOME_TRAFFIC: ["LINK_CLICK"],
  OUTCOME_AWARENESS: ["REACH"],
  OUTCOME_ENGAGEMENT: ["POST_ENGAGEMENT"],
};

const EVENT_COPY = {
  PURCHASE: { label: "Purchase", desc: "Optimize for completed sales. Best signal — needs ~50 purchases/week to learn." },
  ADD_TO_CART: { label: "Add to cart", desc: "Higher-funnel signal when purchase volume is too low for Meta to learn." },
  INITIATE_CHECKOUT: { label: "Initiate checkout", desc: "Mid-funnel signal between add-to-cart and purchase." },
  VIEW_CONTENT: { label: "View content", desc: "Broad signal for low-budget tests that can't reach the purchase threshold." },
  LINK_CLICK: { label: "Link click", desc: "Optimize for clicks. Use when no pixel events are firing yet." },
  LEAD: { label: "Lead", desc: "Optimize for form submissions or messages." },
  REACH: { label: "Reach", desc: "Show to the most unique people for the lowest cost." },
  POST_ENGAGEMENT: { label: "Post engagement", desc: "Optimize for likes, comments, shares, and saves." },
};

export default function OptimizationEventEditor({ isOpen, onClose, objective, currentEvent, onSave }) {
  const options = EVENTS_BY_OBJECTIVE[objective] || ["LINK_CLICK"];
  const [event, setEvent] = useState(currentEvent || options[0]);

  useEffect(() => {
    if (isOpen) setEvent(currentEvent || options[0]);
  }, [isOpen, currentEvent]); // eslint-disable-line react-hooks/exhaustive-deps

  // Match the brief row's label: Sales picks a conversion event, upper-funnel
  // picks a delivery goal.
  const isSales = objective === "OUTCOME_SALES";

  return (
    <PlanFieldModal
      isOpen={isOpen}
      onClose={onClose}
      title={isSales ? "Conversion event" : "Optimization goal"}
      description={
        isSales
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
