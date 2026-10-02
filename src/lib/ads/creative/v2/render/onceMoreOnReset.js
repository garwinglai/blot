/**
 * Run a network call again, once, when the connection dropped under it.
 *
 * ⚠️ A DROPPED SOCKET IS NOT A BROKEN AD. Test set and harness build 2026-10-01: 4 draws in about 60
 * died on "fetch failed (UND_ERR_SOCKET other side closed)", a server closing a reused connection,
 * and each cost a whole generation pass. Only that kind of failure is retried; anything else throws.
 */
const RESET = /fetch failed|UND_ERR_SOCKET|ECONNRESET|socket hang up|other side closed/i;

export const isConnectionReset = (err) => RESET.test(`${err?.message || ""} ${err?.cause?.code || ""} ${err?.cause?.message || ""}`);

export async function onceMoreOnReset(call, { waitMs = 750 } = {}) {
  try {
    return await call();
  } catch (err) {
    if (!isConnectionReset(err)) throw err;
    console.warn("[creative v2] connection dropped, trying once more:", err?.cause?.code || err?.message);
    await new Promise((r) => setTimeout(r, waitMs));
    return call();
  }
}
