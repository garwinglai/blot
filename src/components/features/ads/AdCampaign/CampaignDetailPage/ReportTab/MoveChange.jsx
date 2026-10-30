"use client";

import { useMoney } from "@/contexts/CurrencyContext";

const PLATFORM = { facebook: "Facebook", instagram: "Instagram", audience_network: "Audience Network", messenger: "Messenger" };

/** An audience change in words, from only the parts that changed. */
function audienceDone(done) {
  const parts = [];
  if (done.age_min && done.age_max) parts.push(`ages ${done.age_min} to ${done.age_max}`);
  else if (done.age_min) parts.push(`minimum age ${done.age_min}`);
  else if (done.age_max) parts.push(`maximum age ${done.age_max}`);
  if (done.genders) parts.push(done.genders === "all" ? "all genders" : `${done.genders} only`);
  if (typeof done.advantage_audience === "boolean") parts.push(`Advantage+ audience ${done.advantage_audience ? "on" : "off"}`);
  return parts.length ? `Audience changed: ${parts.join(", ")}.` : "Audience changed.";
}

/** What ran, in words, from the numbers the execute route recorded (fulfillRecommendations). */
export function doneLine(done, money) {
  const whole = (c) => money(c, { precision: "whole" });
  const angle = done.angle ? ` (${done.angle})` : "";
  // An ad's name can end in its own full stop ("...run themselves."), which doubled up here.
  const name = done.entity_name ? ` ${done.entity_name.replace(/[.!?]+$/, "")}` : "";
  switch (done.action) {
    case "scale":
      return done.from_cents
        ? `Budget changed from ${whole(done.from_cents)} to ${whole(done.budget_cents)}.`
        : `Budget set to ${whole(done.budget_cents)}.`;
    case "pause": return `Paused${name}.`;
    case "archive": return `Archived${name}.`;
    case "resume": return `Turned${name} back on.`;
    case "edit_adset":
      if (done.edit === "audience") return audienceDone(done);
      if (done.edit === "geo") return `Now runs in ${(done.countries || done.us_states || []).join(", ")}.`;
      return `Now runs on ${(done.publisher_platforms || []).map((p) => PLATFORM[p] || p).join(", ")}.`;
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
