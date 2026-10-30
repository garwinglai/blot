/**
 * The angles Blot settled with the owner in chat, as the writer reads them.
 *
 * ⚠️ ONE ANGLE ENGINE (owner call 2026-10-30): the chat comes up with every angle
 * (ANGLE_THINKING in oneBlot.js), and the writer only makes each one. A separate
 * angle finder (findAngles, deleted) used to pick them for campaign drafts and live campaigns, so
 * two engines argued about what an angle is.
 */

/** One line per ad, in order, after the writer's brief; null when Blot passed none. Pure. */
export function anglesBlock(angles) {
  const list = (angles || []).map((a) => String(a || "").trim()).filter(Boolean);
  if (!list.length) return null;
  return `THE ANGLES, settled with the owner in this chat:\n${list.map((a, i) => `${i + 1}. ${a}`).join("\n")}\n`
    + "Make one ad per angle, in this order, and each ad's argument is its angle. [THE CLIENT] is how you make an angle true and believable, never where it comes from. When nothing there can honestly back an angle, make the ad without a claim about the business.";
}
