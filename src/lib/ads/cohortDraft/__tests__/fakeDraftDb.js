/**
 * An in-memory stand-in for the tables behind draftStore, for tests.
 *
 * Models creative_cohort_drafts (the build session), ad_creatives (one row per ad, with the
 * real "one current version per plan + ad number" rule, refused as 23505 like Postgres),
 * meta_ad_versions and meta_ads, behind the query-builder calls the code actually makes:
 * select / eq / in / is / not / order / limit / range / maybeSingle / single, plus insert,
 * update, upsert (onConflict) and delete, each awaitable or followed by .select().single().
 *
 * Any other table goes to `other(table)` when given, so a test keeps its own stub for, say,
 * campaign_plans.
 *
 * `readDelayMs` snapshots a read when it is ISSUED and returns it that much later, which is
 * how a real query behaves and what makes an interleave reproducible.
 */

let seq = 0;
const id = () => `row-${++seq}`;
const clone = (v) => JSON.parse(JSON.stringify(v ?? null));

/**
 * @param {Object} seed
 * @param {Array<{ plan_id, user_id, creatives?, locked_state? }>} [seed.drafts]
 * @param {Array} [seed.metaAdVersions] [seed.metaAds]
 * @param {(table: string) => Object} [seed.other]
 * @param {number} [seed.readDelayMs]
 * @param {{ table: string, kind: string, message: string }} [seed.failOn] — that op errors
 * @param {number[]} [seed.launched] — ad numbers (of the first draft) some Meta ad showed
 */
export function fakeDraftDb({ drafts = [], metaAdVersions = [], metaAds = [], other = null, readDelayMs = 0, failOn = null, launched = [] } = {}) {
  const now = () => new Date().toISOString();
  const tables = {
    creative_cohort_drafts: [],
    ad_creatives: [],
    meta_ad_versions: metaAdVersions.map((v) => ({ id: id(), ...v })),
    meta_ads: metaAds.map((a) => ({ id: id(), ...a })),
  };
  for (const d of drafts) {
    tables.creative_cohort_drafts.push({
      id: id(), plan_id: d.plan_id, user_id: d.user_id, creatives: clone(d.creatives || []),
      locked_state: clone(d.locked_state || {}), created_at: now(), updated_at: d.updated_at || now(),
    });
    for (const c of d.creatives || []) {
      tables.ad_creatives.push({
        id: id(), user_id: d.user_id, plan_id: d.plan_id, campaign_id: null, ad_index: c.ad_index,
        body: clone(c), origin: "blot", replaces_creative_id: null, superseded_at: null,
        created_at: now(), updated_at: d.updated_at || now(),
      });
    }
  }
  for (const adIndex of launched) {
    const row = tables.ad_creatives.find((r) => r.plan_id === drafts[0]?.plan_id && r.ad_index === adIndex);
    if (row) tables.meta_ad_versions.push({ id: id(), meta_ad_id: `meta-${adIndex}`, creative_id: row.id, user_id: row.user_id });
  }
  const writes = [];

  const uniqueViolation = (rows) => {
    const current = tables.ad_creatives.filter((r) => r.superseded_at == null);
    for (const r of rows) {
      if (r.superseded_at != null) continue;
      const clash = current.some((c) => c !== r && c.ad_index === r.ad_index
        && (r.plan_id != null ? c.plan_id === r.plan_id : (c.plan_id == null && c.campaign_id === r.campaign_id)));
      if (clash) return { code: "23505", message: "duplicate key value violates unique constraint \"ad_creatives_current_plan_slot\"" };
    }
    return null;
  };

  function query(table) {
    if (!tables[table]) {
      if (other) return other(table);
      throw new Error(`fakeDraftDb: unexpected table ${table}`);
    }
    const filters = [];
    let op = { kind: "select" };
    let order = null;
    let limit = null;
    let returning = false;
    let single = null;

    const match = (row) => filters.every((f) => f(row));
    const run = async () => {
      if (failOn && failOn.table === table && failOn.kind === op.kind) return { data: null, error: { message: failOn.message } };
      const rows = tables[table];
      if (op.kind === "select") {
        const snapshot = clone(rows.filter(match));
        if (readDelayMs) await new Promise((r) => setTimeout(r, readDelayMs));
        let out = snapshot;
        if (order) out = out.sort((a, b) => (a[order.col] > b[order.col] ? 1 : a[order.col] < b[order.col] ? -1 : 0) * (order.asc ? 1 : -1));
        if (limit != null) out = out.slice(0, limit);
        return finish(out);
      }
      writes.push({ table, kind: op.kind });
      if (op.kind === "insert") {
        const added = (Array.isArray(op.rows) ? op.rows : [op.rows]).map((r) => ({
          id: id(), created_at: now(), updated_at: now(), superseded_at: null, origin: "blot", campaign_id: null, plan_id: null, ...clone(r),
        }));
        if (table === "ad_creatives") {
          rows.push(...added);
          const err = uniqueViolation(added);
          if (err) { tables[table] = rows.filter((r) => !added.includes(r)); return { data: null, error: err }; }
        } else rows.push(...added);
        return finish(clone(added));
      }
      if (op.kind === "update") {
        const hit = rows.filter(match);
        for (const r of hit) Object.assign(r, clone(op.patch), { updated_at: now() });
        return finish(clone(hit));
      }
      if (op.kind === "upsert") {
        const key = op.onConflict || "id";
        let row = rows.find((r) => r[key] === op.row[key]);
        if (row) Object.assign(row, clone(op.row));
        else { row = { id: id(), created_at: now(), creatives: [], locked_state: {}, ...clone(op.row) }; rows.push(row); }
        return finish([clone(row)]);
      }
      if (op.kind === "delete") {
        const keep = rows.filter((r) => !match(r));
        const gone = rows.filter(match);
        tables[table] = keep;
        return finish(clone(gone));
      }
      throw new Error(`fakeDraftDb: unknown op ${op.kind}`);
    };
    const finish = (out) => {
      if (op.kind !== "select" && !returning) return { data: null, error: null };
      if (single === "maybe") return { data: out[0] || null, error: null };
      if (single === "one") return out.length ? { data: out[0], error: null } : { data: null, error: { message: "no rows" } };
      return { data: out, error: null };
    };

    const b = {
      select() { if (op.kind !== "select") returning = true; return b; },
      eq(col, v) { filters.push((r) => r[col] === v); return b; },
      neq(col, v) { filters.push((r) => r[col] !== v); return b; },
      in(col, vs) { filters.push((r) => vs.includes(r[col])); return b; },
      is(col, v) { filters.push((r) => (v === null ? r[col] == null : r[col] === v)); return b; },
      not(col, operator, v) { filters.push((r) => !(operator === "is" && v === null ? r[col] == null : r[col] === v)); return b; },
      order(col, { ascending = true } = {}) { order = { col, asc: ascending }; return b; },
      limit(n) { limit = n; return b; },
      range(from, to) { limit = to - from + 1; return b; },
      maybeSingle() { single = "maybe"; return run(); },
      single() { single = "one"; return run(); },
      insert(rows) { op = { kind: "insert", rows }; return b; },
      update(patch) { op = { kind: "update", patch }; return b; },
      upsert(row, { onConflict } = {}) { op = { kind: "upsert", row, onConflict }; return b; },
      delete() { op = { kind: "delete" }; return b; },
      then(resolve, reject) { return run().then(resolve, reject); },
    };
    return b;
  }

  return {
    from: query,
    /** The rows of a table, for assertions. */
    rows: (table) => tables[table],
    /** A plan's current ads, in order, as the code sees them. */
    ads: (planId) => tables.ad_creatives.filter((r) => r.plan_id === planId && r.superseded_at == null)
      .sort((a, b) => a.ad_index - b.ad_index).map((r) => ({ ...r.body, ad_index: r.ad_index })),
    session: (planId) => tables.creative_cohort_drafts.find((r) => r.plan_id === planId) || null,
    /** Replace a plan's current ads, as if something outside the code under test wrote them. */
    setAds(planId, creatives, userId = tables.ad_creatives.find((r) => r.plan_id === planId)?.user_id || "u1") {
      tables.ad_creatives = tables.ad_creatives.filter((r) => !(r.plan_id === planId && r.superseded_at == null));
      for (const c of creatives) {
        tables.ad_creatives.push({
          id: id(), user_id: userId, plan_id: planId, campaign_id: null, ad_index: c.ad_index, body: clone(c),
          origin: "blot", replaces_creative_id: null, superseded_at: null, created_at: now(), updated_at: now(),
        });
      }
    },
    writes,
  };
}
