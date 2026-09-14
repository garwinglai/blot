import { optimizationEventOptions } from "@/lib/ads/plan/resolveOptimization";
import { NOT_A_CONVERSION } from "@/lib/ads/pixel/pixelEventMap";

/**
 * The right-hand column: what a pixel event can be told to mean.
 *
 * ⚠️ Only Sales and Leads appear. Reach, Impressions and ThruPlay are delivery
 * goals Meta computes from ad serving, no pixel event maps to them, and
 * conversionTarget only ships a custom event on Sales and Leads.
 *
 * The lists come from optimizationEventOptions so this cannot drift from what
 * push validates against.
 */

/**
 * ⚠️ Every description draws the line at completion. Events like "Lead | Try
 * Free" fire on the click to start, and the word "after" is what stops a click
 * being filed as a conversion.
 */
const INFO = {
  PURCHASE: "After they pay. Not when they reach checkout.",
  INITIATE_CHECKOUT: "After they start checking out. Not when they add to the cart.",
  ADD_TO_CART: "After the item is in the cart. Not when they look at it.",
  VIEW_CONTENT: "When they look at a product or a key page.",
  SUBSCRIBE: "After they start paying. Not when they see the price.",
  COMPLETE_REGISTRATION: "After the account exists. Not when they click sign up.",
  LEAD: "After they send you their details. Not when the form opens.",
};

const LABEL = {
  PURCHASE: "Purchase",
  INITIATE_CHECKOUT: "Initiate checkout",
  ADD_TO_CART: "Add to cart",
  VIEW_CONTENT: "View content",
  SUBSCRIBE: "Subscription start",
  COMPLETE_REGISTRATION: "Complete registration",
  LEAD: "Lead",
};

const toOption = (event) => ({ event, label: LABEL[event] || event, info: INFO[event] || "" });

export const TARGET_GROUPS = [
  { title: "Sales", options: optimizationEventOptions("SALES").map(toOption) },
  { title: "Leads", options: optimizationEventOptions("LEADS").map(toOption) },
  {
    title: "Not a conversion",
    options: [{
      event: NOT_A_CONVERSION,
      label: "Just a click or a view",
      // A first-class answer. Without it every row must be forced onto some
      // Meta event to enable Save, which is the mistake this card prevents.
      info: "They clicked or looked. Nothing was finished. Most events are this one.",
    }],
  },
];

export function labelForTarget(event) {
  if (event === NOT_A_CONVERSION) return "Just a click or a view";
  return LABEL[event] || event;
}
