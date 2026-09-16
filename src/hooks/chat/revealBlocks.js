/**
 * Where the typing reveal may stop, so a strategy document section appears whole.
 *
 * A section arrives as a fenced block of data (```blot-<kind>) that the chat draws as
 * cards. Typed out character by character it would show nothing, then a half-open code
 * box, then the cards. So the reveal steps over a finished block in one move, and waits
 * in front of one whose closing fence hasn't arrived. Pure.
 */
const OPEN = "```blot-";
const CLOSE = "\n```";

export function revealStop(target, next) {
  const at = Math.floor(next);
  const start = target.lastIndexOf(OPEN, at);
  if (start === -1) return next;
  const close = target.indexOf(CLOSE, start + OPEN.length);
  if (close === -1) return start;
  const end = close + CLOSE.length;
  return at < end ? end : next;
}
