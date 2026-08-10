const usd = (n) => `$${(Number(n) || 0).toFixed(2)}`;
const pct = (n) => (n == null ? "n/a" : `${Math.round(n * 100)}%`);

function Stat({ label, value }) {
  return (
    <div className="rounded-2xl border border-slate/20 p-4">
      <div className="text-xs text-slate">{label}</div>
      <div className="text-2xl font-semibold text-ink mt-1">{value}</div>
    </div>
  );
}

// Auto layout, so every column is exactly as wide as its content needs. Fixed
// percentages gave Plan the same room as Credit balance, which left big gaps
// between the numbers.
//
// Email is the one greedy column (`w-full max-w-0`): leftover space collects
// there and long addresses truncate, so the table still fills the card without
// padding out the numeric columns.
//
// Sub balance = plan credits, which expire at period end. Credit balance = the
// purchased pool, which rolls over. Two columns because the difference matters.
const COLS = [
  { key: "email", label: "Email", grow: true },
  { key: "business", label: "Business" },
  { key: "plan", label: "Plan" },
  { key: "subBalance", label: "Sub balance", right: true },
  { key: "creditBalance", label: "Credit balance", right: true },
  { key: "net", label: "Revenue", right: true },
  { key: "cogs", label: "Our cost", right: true },
  { key: "profit", label: "Profit", right: true },
  { key: "margin", label: "Margin", right: true },
];

/**
 * Revenue and margin overview. Revenue comes from the payments table (net of
 * refunds); COGS is the real AI cost recorded on each debit in the credit
 * ledger. Profit and margin fall out of the two.
 */
export default function RevenueDashboard({ totals, users }) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-ink">Revenue and margin</h1>
        <p className="text-sm text-slate mt-1">
          What users pay us versus what their usage costs us in AI.
        </p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Stat label="Net revenue" value={usd(totals.revenue)} />
        <Stat label="AI cost" value={usd(totals.cogs)} />
        <Stat label="Gross profit" value={usd(totals.profit)} />
        <Stat label="Margin" value={pct(totals.margin)} />
      </div>

      <div className="rounded-2xl border border-slate/20 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-coal/5 text-slate">
            <tr>
              {COLS.map((c) => (
                <th
                  key={c.key}
                  className={`px-3 py-2 font-medium whitespace-nowrap ${c.right ? "text-right" : "text-left"}`}
                >
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.user_id} className="border-t border-slate/10">
                {/* w-full max-w-0 makes this the column that absorbs slack, and
                    is what lets truncate work inside a table cell. title carries
                    the full value, so truncation never hides it. */}
                <td
                  className="px-3 py-2 w-full max-w-0 truncate"
                  title={u.email || u.user_id}
                >
                  {u.email || (
                    <span className="font-mono text-xs text-slate">
                      {String(u.user_id).slice(0, 8)}
                    </span>
                  )}
                </td>
                {/* Capped so one long business name can't crowd out the numbers. */}
                <td className="px-3 py-2 max-w-[220px] truncate" title={u.business || ""}>
                  {u.business || <span className="text-slate">—</span>}
                </td>
                <td className="px-3 py-2 whitespace-nowrap">{u.plan}</td>
                <td className="px-3 py-2 text-right whitespace-nowrap">
                  {(u.subBalance || 0).toLocaleString()}
                </td>
                <td className="px-3 py-2 text-right whitespace-nowrap">
                  {(u.creditBalance || 0).toLocaleString()}
                </td>
                <td className="px-3 py-2 text-right whitespace-nowrap">{usd(u.net)}</td>
                <td className="px-3 py-2 text-right whitespace-nowrap">{usd(u.cogs)}</td>
                <td className="px-3 py-2 text-right whitespace-nowrap">{usd(u.profit)}</td>
                <td className="px-3 py-2 text-right whitespace-nowrap">{pct(u.margin)}</td>
              </tr>
            ))}
            {users.length === 0 && (
              <tr>
                <td colSpan={COLS.length} className="px-4 py-8 text-center text-slate">
                  No activity yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
