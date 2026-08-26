/**
 * Grouping primitives for the admin Users tab. Each table is fetched once in
 * full and folded down here, rather than issuing a query per user — the N+1 in
 * the credits page is survivable at this size, but not once it is nine tables.
 */

export const countBy = (rows) => {
  const out = {};
  for (const r of rows || []) out[r.user_id] = (out[r.user_id] || 0) + 1;
  return out;
};

export const indexBy = (rows) => {
  const out = {};
  for (const r of rows || []) out[r.user_id] = r;
  return out;
};

/** Earliest business per user — the one they onboarded with. */
export function firstBusinessByUser(businesses) {
  const out = {};
  for (const b of businesses || []) {
    const seen = out[b.user_id];
    if (!seen || new Date(b.created_at) < new Date(seen.created_at)) out[b.user_id] = b;
  }
  return out;
}

/**
 * When each user last did something, read off their newest conversation touch.
 *
 * Deliberately not `auth.users.last_sign_in_at`: an admin opening the account
 * from this very tab mints a session and would bump that timestamp, so the
 * column meant to answer "is this person still using Blot?" would start
 * answering "did I look at them recently?". A conversation only moves when the
 * user says something, and an admin visit is read-only, so it cannot move one.
 */
export function lastActivityByUser(conversations) {
  const out = {};
  for (const c of conversations || []) {
    const at = c.updated_at || c.created_at;
    if (!at) continue;
    if (!out[c.user_id] || new Date(at) > new Date(out[c.user_id])) out[c.user_id] = at;
  }
  return out;
}

/** Credits moved on each account, split by direction, plus what it cost us. */
export function creditTotals(ledger) {
  const out = {};
  for (const row of ledger || []) {
    const t = (out[row.user_id] ||= { spent: 0, granted: 0, costUsd: 0, events: 0 });
    if (row.delta < 0) t.spent += -row.delta;
    else t.granted += row.delta;
    t.costUsd += Number(row.est_cost_usd) || 0;
    t.events += 1;
  }
  return out;
}

/** Live Meta connections only — a disconnected row is not a connection. */
export function activeMetaByUser(integrations) {
  const out = {};
  for (const i of integrations || []) {
    if (i.platform === "meta" && i.is_active) out[i.user_id] = i;
  }
  return out;
}
