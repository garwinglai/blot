"use client";

import { useDeliveryEstimate } from "@/hooks/plan/useDeliveryEstimate";
import { labelEvent } from "@/lib/ads/plan/optimizationEventLabels";

/**
 * What this ad set is likely to buy, beside the form that decides it — the
 * feedback Ads Manager gives while you edit, which is what makes a settings page
 * feel safe rather than blind.
 *
 * TWO READS, LABELLED AND COLOURED APART, because they answer different
 * questions and are allowed to disagree. Meta says how many people the targeting
 * can reach and reads as a plain fact. Blot says what a result should cost and
 * how many the budget buys, and carries plum — the same plum the "why" line
 * under every field carries, so colour always means "this is Blot's call, not
 * Meta's number".
 *
 * Nothing here is invented: with no cost per result on the plan, Blot's half
 * says so rather than filling the space.
 */
export default function EstimateRail({ plan, adSet, adSetIndex, planData }) {
  const { estimate, missing, isLoading } = useDeliveryEstimate(plan?.id, adSetIndex, adSet?.targeting);

  const isLifetime = planData?.budget_period === "lifetime" || planData?.budget_period === "total";
  const dailyCents = planData?.daily_budget_cents || (isLifetime ? 0 : planData?.budget_cents) || 0;
  const costPerResultCents =
    planData?.expected_cpa_cents ?? planData?.expected_cost_per_result_cents ?? null;
  const perDay = costPerResultCents > 0 && dailyCents > 0 ? dailyCents / costPerResultCents : null;
  const resultNoun = labelEvent(adSet?.optimization_event || planData?.optimization_event).toLowerCase();

  return (
    // Sticky so the numbers stay put while the form scrolls past them. Without
    // it, the feedback leaves the screen exactly when you are changing the
    // fields that move it.
    <aside
      className="w-full shrink-0 space-y-3 @min-[660px]/pane:sticky @min-[660px]/pane:top-4 @min-[660px]/pane:w-[220px] @min-[660px]/pane:self-start"
      aria-label="Estimates"
    >
      <Card tone="meta" title="Audience, per Meta">
        {missing ? (
          <Quiet>Set this ad set&apos;s {missing} and Meta can size the audience.</Quiet>
        ) : isLoading && !estimate ? (
          <Quiet>Asking Meta…</Quiet>
        ) : estimate ? (
          <>
            <Figure tone="meta">{compactRange(estimate.mauLower, estimate.mauUpper)}</Figure>
            <p className="mt-0.5 text-[12px] text-slate">people this targeting can reach</p>
            {estimate.dau > 0 && (
              <p className="mt-2 text-[12.5px] text-slate">
                <span className="font-medium tabular-nums text-ink">{compact(estimate.dau)}</span> of them are on Meta daily
              </p>
            )}
            {!estimate.ready && <Quiet>Meta is still settling this one, so it may move.</Quiet>}
          </>
        ) : (
          <Quiet>Meta could not size this audience right now. It does not affect the launch.</Quiet>
        )}
      </Card>

      <Card tone="blot" title="What Blot expects">
        {perDay ? (
          <>
            <Figure tone="blot">
              {perDay >= 1 ? `${round(perDay)} ${resultNoun}s a day` : `1 ${resultNoun} every ${round(1 / perDay)} days`}
            </Figure>
            <p className="mt-0.5 text-[12px] text-slate">
              at about ${Math.round(costPerResultCents / 100)} each, on ${Math.round(dailyCents / 100)} a day
            </p>
            <Quiet>
              From this account&apos;s own delivery, not a category average. Meta&apos;s reach above is a ceiling, not a forecast.
            </Quiet>
          </>
        ) : (
          <Quiet>
            No cost per result yet, so there is nothing honest to project. It lands once the plan has a budget and a goal.
          </Quiet>
        )}
      </Card>
    </aside>
  );
}

/**
 * ⚠️ THE TONE IS THE SOURCE, NOT DECORATION. Plum is Blot speaking; the neutral
 * card is Meta reporting. Swapping them would dress an estimate Blot computed as
 * a number Meta returned.
 */
function Card({ tone, title, children }) {
  const blot = tone === "blot";
  return (
    <section
      className={`rounded-xl border border-l-[3px] p-4 ${
        blot ? "border-plum/25 border-l-plum bg-plum/[0.07]" : "border-silver border-l-silver bg-card"
      }`}
    >
      <h3 className={`text-[13px] font-semibold ${blot ? "text-plum" : "text-ink"}`}>{title}</h3>
      {children}
    </section>
  );
}

const Figure = ({ tone, children }) => (
  <p className={`mt-2 text-[19px] font-semibold leading-tight tabular-nums ${tone === "blot" ? "text-plum" : "text-ink"}`}>
    {children}
  </p>
);

const Quiet = ({ children }) => <p className="mt-2 text-[12px] leading-relaxed text-slate">{children}</p>;

const round = (n) => (n >= 10 ? Math.round(n) : Math.round(n * 10) / 10);

function compact(n) {
  if (!Number.isFinite(n)) return "—";
  if (n >= 1e6) return `${round(n / 1e6)}M`;
  if (n >= 1e3) return `${round(n / 1e3)}K`;
  return String(Math.round(n));
}

function compactRange(lower, upper) {
  if (!Number.isFinite(lower) && !Number.isFinite(upper)) return "—";
  if (!Number.isFinite(lower)) return compact(upper);
  if (!Number.isFinite(upper) || upper === lower) return compact(lower);
  return `${compact(lower)} to ${compact(upper)}`;
}
