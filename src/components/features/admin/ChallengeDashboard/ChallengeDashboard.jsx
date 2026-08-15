import ChallengeRow from "./ChallengeRow";
import { summarize, sortRows } from "./challengeStandings";

const usd = (n) => `$${Math.round(Number(n) || 0).toLocaleString("en-US")}`;

function Stat({ label, value, hint }) {
  return (
    <div className="rounded-2xl border border-slate/20 p-4">
      <div className="text-xs text-slate">{label}</div>
      <div className="mt-1 text-2xl font-semibold text-ink">{value}</div>
      {hint ? <div className="mt-0.5 text-[11px] text-slate">{hint}</div> : null}
    </div>
  );
}

/**
 * Money-back challenge standings.
 *
 * Read top-down: what we owe right now, what's still open, then the per-user
 * detail behind both. Refund-owed rows sort first because they're the ones with
 * a cost attached.
 */
export default function ChallengeDashboard({ rows }) {
  const totals = summarize(rows);
  const sorted = sortRows(rows);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-ink">Money-back challenge</h1>
        <p className="mt-1 text-sm text-slate">
          Everyone on a bi-annual plan who joined inside their offer window. The three-month term
          starts at their first live campaign, so not started means they have paid but not launched
          yet. A ticked box is a rule met. Refund owed means the term ended, all rules were met, and
          the ads came up short.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat
          label="Enrolled"
          value={totals.enrolled}
          hint={totals.notStarted ? `${totals.notStarted} paid, not launched yet` : null}
        />
        <Stat label="Refunds owed" value={totals.owed} hint="term ended, all rules met" />
        <Stat label="Owed now" value={usd(totals.owedUsd)} />
        <Stat
          label="Open exposure"
          value={usd(totals.exposureUsd)}
          hint="terms still running, not yet cleared"
        />
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate/20">
        <table className="w-full text-sm">
          <thead className="bg-coal/5 text-slate">
            <tr>
              <th className="px-4 py-2 text-left font-medium">User</th>
              <th className="px-4 py-2 text-left font-medium">Standing</th>
              <th className="px-4 py-2 text-right font-medium">Term ends</th>
              <th className="px-4 py-2 text-right font-medium">Launched in Blot</th>
              <th className="px-4 py-2 text-right font-medium">Days running</th>
              <th className="px-4 py-2 text-right font-medium">Ad spend</th>
              <th className="px-4 py-2 text-right font-medium">Made back</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((row) => (
              <ChallengeRow key={row.userId} row={row} />
            ))}
            {sorted.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-slate">
                  Nobody has joined the challenge yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <p className="text-xs leading-relaxed text-slate">
        Results for leads and traffic are estimated from the account&apos;s own pricing and a
        researched close rate, and are marked as such. Refunds are settled in the conversation the
        terms describe, not by this table.
      </p>
    </div>
  );
}
