"use client";

const fmtCost = (cents) => {
  const dollars = cents / 100;
  return dollars < 1 ? `$${dollars.toFixed(2)}` : `$${Math.round(dollars)}`;
};

const SINGULAR = { purchases: "purchase", leads: "lead", clicks: "click" };

/**
 * Explains _why_ Blot recommends certain budget levels.
 * Shows the 50-event rule in plain English tied to the user's chosen goal.
 */
export default function BudgetExplainer({ explainer }) {
  if (!explainer) return null;

  const { eventType, eventsNeeded, costPerEventCents, minDailyCents } = explainer;
  const singular = SINGULAR[eventType] || eventType;
  const costStr = fmtCost(costPerEventCents);
  const minDailyStr = fmtCost(minDailyCents);

  return (
    <div className="px-3 py-2.5 rounded-lg bg-slate/5 border border-slate/10 mb-2">
      <p className="text-[13px] leading-relaxed text-ink/80">
        <span className="font-medium text-ink">Why these numbers?</span>{" "}
        To optimize your ads, the algorithm needs 50 {eventType} within 7 days.
        Each {singular} typically costs around {costStr} in ad spend, so you need
        at least {minDailyStr}/day to hit that mark. More budget means faster
        learning and better results.
      </p>
    </div>
  );
}
