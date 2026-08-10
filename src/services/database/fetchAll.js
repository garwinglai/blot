/**
 * Paginated read for admin aggregations.
 * Import: import { fetchAll } from "@/services/database/fetchAll"
 *
 * PostgREST caps a single response at the project's "max rows" setting (1000 by
 * default) and gives no signal that it truncated — you just get 1000 rows back.
 * Any dashboard that SUMS a table therefore silently understates once it passes
 * that many rows, which is exactly how the admin AI cost tile went wrong.
 *
 * Raising .limit() does not help: the server cap wins. Paging is the only fix.
 *
 *   const rows = await fetchAll(admin, "credit_ledger", "user_id, est_cost_usd",
 *     (q) => q.eq("reason", "debit"));
 */
const PAGE = 1000;

export async function fetchAll(client, table, columns, apply = (q) => q) {
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await apply(client.from(table).select(columns)).range(
      from,
      from + PAGE - 1,
    );
    if (error) throw new Error(`fetchAll(${table}): ${error.message}`);
    rows.push(...data);
    // A short page means we reached the end. A full page might be the server cap
    // rather than the real row count, so keep going until one comes back short.
    if (data.length < PAGE) return rows;
  }
}
