"use client";

import { useMoney } from "@/contexts/CurrencyContext";

const PLATFORM = { facebook: "Facebook", instagram: "Instagram", audience_network: "Audience Network", messenger: "Messenger" };

/** What ran, in words, from the numbers the execute route recorded (fulfillRecommendations). */
export function doneLine(done, money) {
  const whole = (c) => money(c, { precision: "whole" });
  const angle = done.angle ? ` (${done.angle})` : "";
  switch (done.action) {
    case "scale":
      return done.from_cents
        ? `Budget changed from ${whole(done.from_cents)} to ${whole(done.budget_cents)}.`
        : `Budget set to ${whole(done.budget_cents)}.`;
    case "pause": return `Paused${done.entity_name ? ` ${done.entity_name}` : ""}.`;
    case "archive": return `Archived${done.entity_name ? ` ${done.entity_name}` : ""}.`;
    case "resume": return `Turned${done.entity_name ? ` ${done.entity_name}` : ""} back on.`;
    case "edit_adset": return `Now runs on ${(done.publisher_platforms || []).map((p) => PLATFORM[p] || p).join(", ")}.`;
    case "add_creative": return `Added a new ad${angle}.`;
    case "add_adset_with_creative":
      return `Started "${done.new_adset_name}"${done.budget_cents ? ` at ${whole(done.budget_cents)} a day` : ""} with a new ad${angle}.`;
    default: return null;
  }
}

/**
 * The exact change on a move card: what Blot decided while it is open, and what was actually
 * done once it is. The owner has the last say in chat, so when they chose differently
 * ("raise it 10%" against Blot's 15%) the card keeps both, which is the honest record.
 */
export default function MoveChange({ action }) {
  const { money } = useMoney();
  const recommended = action.proposed_value?.summary || null;
  const done = action.status === "executed" ? action.signal_data?.executed : null;
  const line = done ? doneLine(done, money) : null;

  if (line) {
    return (
      <>
        <p className="mt-1 text-[12px] leading-relaxed text-ink/70">Done: {line}</p>
        {done.differs && recommended && (
          <p className="mt-0.5 text-[12px] leading-relaxed text-ink/55">Blot recommended: {recommended}</p>
        )}
      </>
    );
  }
  if (!recommended || action.status !== "pending") return null;
  return <p className="mt-1 text-[12.5px] leading-relaxed text-ink/80">{recommended}</p>;
}
