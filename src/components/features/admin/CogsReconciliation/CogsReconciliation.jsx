const usd = (n) => `$${(Number(n) || 0).toFixed(2)}`;

/** Where each provider's real bill lives, so checking is one click, not a search. */
const INVOICE_LINKS = {
  Anthropic: "https://console.anthropic.com/settings/usage",
  Google: "https://console.cloud.google.com/billing",
  OpenRouter: "https://openrouter.ai/activity",
  Fal: "https://fal.ai/dashboard/billing",
};

function ProviderCell({ stats }) {
  if (!stats) return <td className="px-4 py-2 text-slate/40">—</td>;
  const estimatedShare = stats.cost > 0 ? stats.estimatedCost / stats.cost : 0;
  return (
    <td className="px-4 py-2">
      <div className="text-ink">{usd(stats.cost)}</div>
      <div className="text-xs text-slate">
        {stats.calls.toLocaleString()} calls
        {/* A large estimated share is the first thing to suspect when our number
            and the invoice disagree, so surface it only when it is worth noticing. */}
        {estimatedShare > 0.05 && (
          <span className="text-amber-deep">
            {" "}· {Math.round(estimatedShare * 100)}% estimated
          </span>
        )}
      </div>
    </td>
  );
}

/**
 * What we BELIEVE we spent per provider per month, laid out so it can be checked
 * against the real bill.
 *
 * Nothing here is verified. Every figure is our own token math against a price
 * table we maintain by hand, so a provider price change drifts silently until
 * someone compares these numbers to an invoice. That comparison is the point of
 * the page — the links go straight to each provider's billing view.
 */
export default function CogsReconciliation({ months, providers, grandTotal }) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-ink">AI cost by provider</h1>
        <p className="text-sm text-slate mt-1">
          What we recorded spending, grouped by who invoices us. These are our own
          calculations, not confirmed charges. Compare a month against the real
          bill to catch a price change we have not picked up.
        </p>
      </div>

      <div className="flex flex-wrap gap-3">
        {providers
          .filter((p) => INVOICE_LINKS[p])
          .map((p) => (
            <a
              key={p}
              href={INVOICE_LINKS[p]}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm rounded-full border border-slate/20 px-3 py-1 text-slate hover:text-ink hover:border-slate/40 transition-colors"
            >
              {p} bill
            </a>
          ))}
      </div>

      <div className="rounded-2xl border border-slate/20 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-coal/5 text-slate">
            <tr>
              <th className="text-left px-4 py-2 font-medium">Month</th>
              {providers.map((p) => (
                <th key={p} className="text-left px-4 py-2 font-medium">{p}</th>
              ))}
              <th className="text-left px-4 py-2 font-medium">Total</th>
            </tr>
          </thead>
          <tbody>
            {months.map((m) => (
              <tr key={m.month} className="border-t border-slate/10">
                <td className="px-4 py-2 text-ink font-medium">{m.month}</td>
                {providers.map((p) => (
                  <ProviderCell key={p} stats={m.byProvider[p]} />
                ))}
                <td className="px-4 py-2 text-ink font-medium">{usd(m.total)}</td>
              </tr>
            ))}
            {months.length === 0 && (
              <tr>
                <td className="px-4 py-6 text-slate" colSpan={providers.length + 2}>
                  No usage recorded yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <p className="text-sm text-slate">
        Recorded to date: <span className="text-ink font-medium">{usd(grandTotal)}</span>.
        An &quot;Unknown&quot; column means a model reached billing that we could not
        attribute to a provider, which is worth chasing down.
      </p>
    </div>
  );
}
