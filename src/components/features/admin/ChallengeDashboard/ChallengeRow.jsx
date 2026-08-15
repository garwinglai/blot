import { CheckIcon } from "@heroicons/react/20/solid";
import { standingFor } from "./challengeStandings";

const usd = (n) => `$${Math.round(Number(n) || 0).toLocaleString("en-US")}`;

// Pinned to UTC so the server render matches whatever machine reads it. Term
// dates are contractual, not local.
const day = (iso) =>
  iso
    ? new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
      }).format(new Date(iso))
    : "—";

const TONE = {
  good: "bg-emerald-500/10 text-emerald-700",
  warn: "bg-amber-500/15 text-amber-800",
  neutral: "bg-coal/5 text-slate",
  muted: "bg-coal/5 text-slate",
};

/** A ticked box plus the numbers behind it, so a miss shows how far off it was. */
function RuleCell({ rule }) {
  if (!rule) return <td className="px-4 py-2 text-right text-slate">—</td>;

  return (
    <td className="px-4 py-2">
      <div className="flex items-center justify-end gap-1.5">
        <span className="tabular-nums text-xs text-slate">
          {rule.money
            ? `${usd(rule.current)} / ${usd(rule.target)}`
            : rule.target > 1
              ? `${rule.current} / ${rule.target}`
              : rule.current}
        </span>
        <span
          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${
            rule.done ? "bg-emerald-600 text-white" : "border border-slate/30"
          }`}
        >
          {rule.done ? <CheckIcon className="h-3 w-3" /> : null}
        </span>
      </div>
    </td>
  );
}

export default function ChallengeRow({ row }) {
  const standing = standingFor(row);
  const rule = (key) => row.rules?.find((r) => r.key === key);
  const short = (row.result?.target || 0) - (row.result?.current || 0);

  return (
    <tr className="border-t border-slate/10">
      <td className="px-4 py-2">
        <div className="text-ink">{row.email}</div>
        <div className="font-mono text-[11px] text-slate">
          {String(row.userId).slice(0, 8)}
          {/* A cancellation doesn't end the term or the promise, but it changes
              the conversation, so it belongs next to the name. */}
          {row.status && row.status !== "active" ? (
            <span className="ml-1.5 font-sans text-amber-800">{row.status}</span>
          ) : null}
        </div>
      </td>

      <td className="px-4 py-2">
        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${TONE[standing.tone]}`}>
          {standing.label}
        </span>
      </td>

      {/* A row with no term shows the deadline it still has to hit instead. The
          three months start at the first live campaign, so "term ended" against
          an empty date would read as a term that ran and closed. */}
      <td className="px-4 py-2 text-right">
        <div className="text-ink">{day(row.pending ? row.launchBy : row.endsAt)}</div>
        <div className="text-[11px] text-slate">
          {row.pending
            ? "launch by"
            : row.daysLeft > 0
              ? `${row.daysLeft} days left`
              : "term ended"}
        </div>
      </td>

      <RuleCell rule={rule("build")} />
      <RuleCell rule={rule("run")} />
      <RuleCell rule={rule("spend")} />

      {/* A pending row has no result to show. Falling through printed
          "$0 / $0" and "$0 short", which reads as a measured shortfall on
          someone whose term hasn't started. */}
      <td className="px-4 py-2 text-right">
        {row.pending ? (
          <div className="text-slate">—</div>
        ) : (
          <>
            <div className="tabular-nums text-ink">
              {usd(row.result?.current)} / {usd(row.result?.target)}
            </div>
            <div className="text-[11px] text-slate">
              {row.result?.done ? "cleared" : `${usd(short)} short`}
              {row.valuation?.method === "estimated" ? " · estimated" : ""}
            </div>
          </>
        )}
      </td>
    </tr>
  );
}
