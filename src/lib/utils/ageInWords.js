/**
 * How long ago something happened, in words, for both the server and the browser.
 *
 * ⚠️ AN ELAPSED TIME, NEVER A DATE. A formatted date has to be rendered in SOME timezone, and the
 * server's is not the owner's — "read on 27 August" is wrong for a third of the day for anyone west
 * of here. A duration is the same fact and cannot be wrong about it.
 *
 * ⚠️ AND IT HAS TO RESOLVE HOURS. Everything under a day used to come back as "earlier today", so a
 * read from 92 minutes ago and one from 20 hours ago sounded identical — and "earlier today" does
 * not sound like something worth questioning. Live on nomohaus.com that is the version of the
 * sentence Blot dropped from its reply entirely. Same-day reuse is the COMMON case while an owner
 * is iterating on a page, so it is the case this most needs to be precise about.
 *
 * ⚠️ CLIENT-SAFE, WHICH IS WHY IT LIVES HERE. The pill and the report state the age too, and
 * checkPlanDestination — where this used to live — pulls in Firecrawl, sharp and billing through
 * its imports, so a browser cannot load it. Same reasoning as isWebUrl moving to utils/webUrl.
 */
export function ageInWords(at, now = null) {
  const then = Date.parse(at || "");
  if (!Number.isFinite(then)) return "earlier";
  const ref = Date.parse(now || "") || Date.now();
  const ms = Math.max(0, ref - then);
  const hours = Math.floor(ms / (60 * 60 * 1000));
  if (hours < 1) return `${Math.max(1, Math.round(ms / 60000))} minutes ago`;
  if (hours === 1) return "an hour ago";
  if (hours < 24) return `${hours} hours ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "yesterday";
  return `${days} days ago`;
}

/**
 * The same fact at pill width. "2h", "3d" — long enough to be a warning, short enough to sit
 * beside a label on the row above the message box.
 */
export function ageShort(at, now = null) {
  const then = Date.parse(at || "");
  if (!Number.isFinite(then)) return null;
  const ref = Date.parse(now || "") || Date.now();
  const mins = Math.max(0, Math.floor((ref - then) / 60000));
  if (mins < 60) return `${Math.max(1, mins)}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}
