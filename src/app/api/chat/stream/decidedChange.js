/**
 * The change the analysis decided for a focused recommendation, as the lines chat is handed.
 *
 * ⚠️ CHAT CARRIES OUT THE CARD, IT DOES NOT RE-DECIDE IT. The analysis made the call with the
 * whole campaign in front of it and the card shows that call (proposed_value, written by
 * guard/changeSpec). The owner still has the last say: whatever they ask for instead is what
 * runs, and the card records both (fulfillRecommendations).
 *
 * Money is handed over in the account's minor units, the unit the tools take, and never with a
 * currency symbol, so a euro account is not told "$".
 */
// A new ad's angle is chosen with the owner in chat, never on the card (owner's call, 2026-10-28).
const ANGLE_IN_CHAT = new Set(["refresh_creative", "test_new_angle"]);

export function decidedChangeLines(spec, actionType = null) {
  if (!spec || typeof spec !== "object" || !Object.keys(spec).length) return "";
  const lines = [];
  if (spec.summary) lines.push(`- The change your analysis decided (shown on the card): ${spec.summary}`);
  if (spec.budget_cents) lines.push(`- Budget it decided: ${spec.budget_cents} in minor units (cents) of the account's currency`);
  if (spec.audience) lines.push(`- New ad set's audience: ${spec.audience}`);
  const whose = actionType === "test_new_angle" ? "New ad set's" : "The ad set's";
  const keep = actionType === "test_new_angle" ? "same as copied" : "unchanged";
  if (spec.age_min || spec.age_max) lines.push(`- ${whose} ages: ${spec.age_min || keep} to ${spec.age_max || keep}`);
  if (typeof spec.advantage_audience === "boolean") lines.push(`- Advantage+ audience: ${spec.advantage_audience ? "on" : "off"}`);
  if (spec.genders) lines.push(`- Gender: ${spec.genders}`);
  if (spec.countries?.length) lines.push(`- Countries it runs in (replacing today's): ${spec.countries.join(", ")}`);
  if (spec.us_states?.length) lines.push(`- US states it runs in (replacing today's): ${spec.us_states.join(", ")}`);
  if (spec.publisher_platforms?.length) lines.push(`- Placements: ${spec.publisher_platforms.join(", ")}`);
  if (ANGLE_IN_CHAT.has(actionType)) {
    lines.push("- The angle is NOT decided yet. Testing an angle is the owner's call: recommend one, offer alternatives, and let them choose before anything is made.");
  }
  lines.push(
    "- Carry out exactly this change. Do not work out a different one. The owner has the last say: if they ask for a different amount or version, say in one sentence what that trades off, then do what they asked.",
  );
  return `${lines.join("\n")}\n`;
}

/**
 * The cautions shown on the card (guardCautions), as chat is handed them, so it can answer "why
 * pause this on 4 results?" with the same facts the owner is looking at. Money in minor units.
 */
export function cautionLines(cautions = []) {
  if (!Array.isArray(cautions) || !cautions.length) return "";
  const said = cautions.map((c) => {
    switch (c.kind) {
      case "not_running": return "the campaign is not spending right now";
      case "little_delivery": return "the campaign has had very little delivery";
      case "profit_unconfirmed": return "profit is unconfirmed because no margin is set";
      case "learning": return "Meta is still learning this ad set";
      case "few_views": return `only ${c.impressions} impressions so far`;
      case "few_results": return c.reference_cents == null
        ? `only ${c.results} results so far`
        : `only ${c.results} results on ${c.spend_cents} spent, where ${c.reference_cents} a result (${c.basis}) would usually buy ${c.expected_results}; a count this low happens ${c.chance_this_few_pct}% of the time by luck`;
      default: return null;
    }
  }).filter(Boolean);
  return said.length
    ? `- Cautions on the card (the owner sees these): ${said.join(". ")}. Your analysis recommended it anyway, so be ready to say why, plainly.\n`
    : "";
}
