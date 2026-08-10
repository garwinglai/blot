/**
 * Is a build's lease still warm? Deliberately dependency-free so BOTH sides can
 * ask the question: the server, deciding whether it may take the build, and the
 * browser, deciding whether to offer to. The rest of generationLease.js reaches
 * for the database and can't be imported into a client bundle.
 *
 * Kept in one place because the two sides disagreeing is a real failure: a
 * browser with a shorter idea of "dead" would kick builds the server refuses,
 * and a longer one would leave a dead build sitting until the cron noticed.
 */

/**
 * How long a lease survives without a heartbeat before another trigger may take
 * it. Generous on purpose: a single image generation runs 60-120s, and
 * preempting a healthy build costs real money in duplicate generations. A live
 * run heartbeats between every ad, so it refreshes far more often than this —
 * only a dead one goes quiet this long.
 */
export const LEASE_TTL_MS = 4 * 60 * 1000;

export function isLeaseStale(lease, now = Date.now()) {
  if (!lease || typeof lease !== "object") return true;
  const beat = Date.parse(lease.heartbeat_at || "");
  if (!Number.isFinite(beat)) return true;
  return now - beat > LEASE_TTL_MS;
}
