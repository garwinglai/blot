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

      <div className="rounded-2xl border border-slate/20 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-coal/5 text-slate">
            <tr>
              <th className="text-left px-4 py-2 font-medium">User</th>
              <th className="text-left px-4 py-2 font-medium">Plan</th>
              <th className="text-right px-4 py-2 font-medium">Balance</th>
              <th className="text-right px-4 py-2 font-medium">Revenue</th>
              <th className="text-right px-4 py-2 font-medium">Our cost</th>
              <th className="text-right px-4 py-2 font-medium">Profit</th>
              <th className="text-right px-4 py-2 font-medium">Margin</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.user_id} className="border-t border-slate/10">
                <td className="px-4 py-2 font-mono text-xs">{String(u.user_id).slice(0, 8)}</td>
                <td className="px-4 py-2">{u.plan}</td>
                <td className="px-4 py-2 text-right">{(u.balance || 0).toLocaleString()}</td>
                <td className="px-4 py-2 text-right">{usd(u.net)}</td>
                <td className="px-4 py-2 text-right">{usd(u.cogs)}</td>
                <td className="px-4 py-2 text-right">{usd(u.profit)}</td>
                <td className="px-4 py-2 text-right">{pct(u.margin)}</td>
              </tr>
            ))}
            {users.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-slate">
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
