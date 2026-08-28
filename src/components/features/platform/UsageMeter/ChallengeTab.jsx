"use client";

import { CheckIcon } from "@heroicons/react/20/solid";
import { barPct } from "@/lib/billing/challengeProgress";
import { formatDate } from "@/lib/utils/dateFormat";

const money = (n) => `$${Math.round(n).toLocaleString("en-US")}`;
const plain = (n) => n.toLocaleString("en-US");

// One row. `tick` draws the qualification checkbox; the result row passes it
// false, because clearing that one means no refund is owed, which shouldn't
// read as a box ticked toward earning one.
function Row({ item, tick = true }) {
  const fmt = item.money ? money : plain;
  const unit = item.unit ? ` ${item.unit}` : "";

  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="flex items-center gap-1.5 text-[13px] font-medium text-ink">
          {tick ? (
            <span
              className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full ${
                item.done ? "bg-plum text-on-plum" : "border border-silver/60"
              }`}
            >
              {item.done ? <CheckIcon className="h-2.5 w-2.5" /> : null}
            </span>
          ) : null}
          {item.label}
        </span>
        <span className="text-xs tabular-nums text-slate">
          {item.target > 1 || item.money
            ? `${fmt(item.current)} / ${fmt(item.target)}${unit}`
            : item.detail}
        </span>
      </div>

      {item.target > 1 || item.money ? (
        <div className={`mt-1.5 h-1.5 overflow-hidden rounded-full bg-coal/20 ${tick ? "ml-5" : ""}`}>
          <div
            className="h-full rounded-full bg-plum transition-all duration-500"
            style={{ width: `${barPct(item.current, item.target)}%` }}
          />
        </div>
      ) : null}
    </div>
  );
}

/**
 * Challenge progress: the three qualification rules, then what the ads have
 * actually made back.
 *
 * Results sit apart from the rules on purpose. The rules are things to complete;
 * the result is the number that decides which way the refund goes, and clearing
 * it is the outcome everyone actually wants — the money came back.
 */
export default function ChallengeTab({ progress, loading, onShowRequirements }) {
  if (loading) return <p className="text-sm text-slate">Loading...</p>;

  // Paid and qualified, but the clock hasn't started — it starts on the first day
  // a campaign spends. Showing "not in the challenge" to someone who just bought
  // it would be false, and an empty progress bar would imply they were already
  // burning the term.
  if (progress?.pending) {
    return (
      <p className="text-sm leading-relaxed text-slate">
        Your three months start the day your first campaign goes live
        {progress.launchBy
          ? `. Launch by ${formatDate(progress.launchBy)} to stay in the challenge.`
          : "."}
      </p>
    );
  }

  // `ended` still renders the full tracker below. It is the moment the refund
  // becomes claimable, so it is the last thing that should read as "not in it".
  if (!progress?.enrolled && !progress?.ended) {
    return (
      <p className="text-sm leading-relaxed text-slate">
        You&apos;re not in the money-back challenge. It&apos;s offered to new accounts on a
        bi-annual plan.
      </p>
    );
  }

  return (
    <>
      {/* No "X of N rules done" here. The meter scores three rules; the terms
          publish five, and the two it can't score are a judgment call and an
          action taken after the term. "3 of 3 done" read as a full pass with two
          published conditions still outstanding, which is the one thing a refund
          tracker must never imply. The ticked rows below still show the count
          without claiming it's the whole test. */}
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[13px] font-medium text-ink">Your challenge</span>
        <span className="text-xs tabular-nums text-slate">
          {progress.ended
            ? "Three months are up"
            : `${progress.daysLeft} ${progress.daysLeft === 1 ? "day" : "days"} left`}
        </span>
      </div>

      <div className="mt-4 space-y-3.5">
        {progress.rules.map((rule) => (
          <Row key={rule.key} item={rule} />
        ))}
      </div>

      {progress.result ? (
        <div className="mt-4 border-t border-slate/10 pt-4">
          <Row item={progress.result} tick={false} />
          <p className="mt-1.5 text-[11px] leading-relaxed text-slate">
            {progress.result.done
              ? "Your ads have made back what you paid. No refund needed."
              : progress.ended
                ? "Your ads came up short of what you paid."
                : "What your ads made back so far, against what you paid."}
          </p>
          {/* Estimated results show their arithmetic. A number that decides a
              refund shouldn't arrive unexplained. */}
          {progress.valuation?.method === "estimated" ? (
            <p className="mt-1 text-[11px] leading-relaxed text-slate">
              {progress.valuation.status === "ok"
                ? `${progress.valuation.conversions} conversions x $${progress.valuation.perConversionUsd} x ${progress.valuation.ratePct}% become customers.`
                : "Add your product pricing so these conversions can be valued."}
            </p>
          ) : null}
        </div>
      ) : null}

      {/* The claim prompt. Rule 5 says no request, no refund, and this is the
          only surface that knows the term just closed — without it the tracker
          goes quiet at the exact moment the user has something to do. Hidden
          when they made their money back: there is nothing to claim, and asking
          them to message us would invite a conversation that ends in "no". */}
      {progress.ended && !progress.result?.done ? (
        <div className="mt-4 rounded-lg bg-sand px-3 py-2.5">
          <p className="text-[11px] leading-relaxed text-ink">
            Message us to claim your refund. We&apos;ll go through your account with you
            and confirm whether you qualified.
          </p>
        </div>
      ) : null}

      <button
        type="button"
        onClick={onShowRequirements}
        className="mt-3 text-[11px] font-medium text-plum underline underline-offset-2 transition-opacity hover:opacity-80"
      >
        What results need to track
      </button>
    </>
  );
}
