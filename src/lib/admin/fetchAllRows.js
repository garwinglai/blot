/**
 * Every row of a table, not the first thousand.
 *
 * PostgREST caps an unbounded select at 1000 rows and reports nothing when it
 * truncates. That silence made the Users tab claim a real user had spent 0
 * credits, because their debits sat past the cut. Page explicitly instead.
 *
 * Ordering is applied here rather than left to the caller: paging without a
 * stable sort lets Postgres return rows in a different order per page, which
 * duplicates some and drops others.
 */

const PAGE = 1000;
// 200k rows. Past that this wants a real aggregate, not a scan — so say so
// rather than quietly returning a slice, which is the bug this file exists for.
const MAX_PAGES = 200;

export async function fetchAllRows(makeQuery, { orderBy = "id", label = "rows" } = {}) {
  const out = [];

  for (let page = 0; page < MAX_PAGES; page++) {
    const from = page * PAGE;
    const { data, error } = await makeQuery()
      .order(orderBy, { ascending: true })
      .range(from, from + PAGE - 1);

    if (error) throw new Error(`[admin] ${label} page ${page} failed: ${error.message}`);

    const batch = data || [];
    for (const row of batch) out.push(row);
    if (batch.length < PAGE) return out;
  }

  throw new Error(`[admin] ${label} exceeded ${MAX_PAGES * PAGE} rows — needs an aggregate query`);
}
