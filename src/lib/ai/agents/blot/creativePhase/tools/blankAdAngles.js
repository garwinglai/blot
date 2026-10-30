/**
 * The angles for a draft's empty ads, before generate_remaining_creatives builds them.
 *
 * ⚠️ THE OWNER CHOOSES, AS FOR ANY NEW AD (owner call 2026-10-30). "build the rest of my ads for me"
 * was built straight away twice in dogfood, Blot picking the angles itself, and a prompt line asking
 * it to put angles up first did not hold: "for me" read as leaving the choice to Blot. So the build
 * takes an empty ad's angle only once Blot's last reply put angles in front of the owner, or when
 * the owner's own words handed the choice over (owner_left_angles_to_you).
 */
import { isBlankBox } from "../generation/writeOpenBoxes";

const NO_ANGLES = "Nothing was built. These ads have no angle yet, and the owner chooses them like any new ad: put angles up for them in chat, "
  + "each a different bet from the campaign's other ads and from each other, say which you would use for each, and ask. Then stop. "
  + "Call this again with angles once they choose, or straight away when they told you to pick.";

/** Blot's last reply listed angles (bold bullets), so the owner has seen them. Pure. */
export function anglesPutUp(history = []) {
  const last = [...(history || [])].reverse().find((m) => m?.role === "assistant" && typeof m.content === "string");
  return (String(last?.content || "").match(/^\s*[-*•]\s+\*\*/gm) || []).length >= 2;
}

/**
 * @returns {{ error: string } | { chosen: Map<number, string>, names: Map<number, string> }}
 *   error: the tool result to return, nothing built
 */
export function blankAdAngles({ openBoxes = [], angles = [], leftToBlot = false, history = [] }) {
  const blank = openBoxes.filter(isBlankBox);
  const given = (angles || []).filter((a) => String(a?.angle || "").trim());
  const chosen = new Map(given.map((a) => [a.ad_index, a.angle.trim()]));
  const names = new Map(given.filter((a) => a.name?.trim()).map((a) => [a.ad_index, a.name.trim()]));
  const ads = (boxes) => boxes.map((b) => `Ad ${b.ad_index + 1}`);
  if (blank.length && !leftToBlot && !anglesPutUp(history)) {
    return { error: JSON.stringify({ error: "angles_not_shown", ads: ads(blank), hint: NO_ANGLES }) };
  }
  const missing = blank.filter((b) => !chosen.has(b.ad_index));
  if (missing.length) return { error: JSON.stringify({ error: "needs_angles", ads: ads(missing), hint: NO_ANGLES }) };
  return { chosen, names };
}
