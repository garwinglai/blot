"use client";

import {
  lighthouseScore, paidLoadSeconds, speedVerdict, speedDelta, speedSource, speedIsSteady,
  speedDiagnosis, tagGapWorthShowing, speedCauses, speedIsFieldMeasured,
} from "./auditPresentation";
import { citedSource } from "@/constants/citedSources";

const TONE = { good: "text-sage-deep", warn: "text-amber-deep", bad: "text-apricot-deep" };

/**
 * How fast the page is for someone arriving from an ad. One row of facts, not a paragraph.
 *
 * ⚠️ THE PAID NUMBER IS THE VERDICT AND THE GAP IS THE FIX. Every page here is one somebody pays to
 * reach, so the honest figure is the tagged one — checking the bare address is how a slow page
 * passes inspection. When the same page is fast typed directly and slow from an ad, the cause is a
 * cache missing because Meta appends tracking tags: a setting, not a rebuild, and invisible
 * everywhere else.
 *
 * ⚠️ SAY WHERE THE NUMBER CAME FROM. It is usually a Lighthouse SIMULATION, not a measurement of
 * their visitors, and presenting a prediction as a measurement is the one way this can mislead. The
 * first version read `speed.source` — which is always undefined, because the provenance lives on
 * `speed.paid.source` — so that line silently never rendered.
 */
export default function SpeedBlock({ speed, previous }) {
  const seconds = paidLoadSeconds(speed);
  if (seconds == null) return null;

  const verdict = speedVerdict(seconds);
  /**
   * ⚠️ THE LAB SCORE IS HIDDEN WHENEVER REAL VISITORS ANSWERED THE QUESTION, and
   * that is a correction, not a preference. The header read "Google rates it
   * 55/100" directly beside "1.1s good", both attributed to Google, with nothing
   * saying they measure different things — one is a throttled simulation on a
   * mid-tier phone, the other is what Chrome users actually experienced over 28
   * days. A reader cannot reconcile them and concludes the report is confused.
   *
   * ⚠️ IT IS ALSO UNSTABLE. The same page scored 55 and 44 minutes apart, which
   * invites a re-check that disagrees with the report.
   *
   * When there is no field data the verdict already rests on that same lab run,
   * so the score and the seconds agree and the badge is coherent. Nothing is
   * lost either way: the ACTIONABLE half of the lab run is the per-file causes
   * list below, which Lighthouse measured and which renders regardless.
   */
  const measured = speedIsFieldMeasured(speed);
  const score = measured ? null : lighthouseScore(speed);
  const delta = speedDelta(speed, previous);
  // Where the number came from ("one simulated mobile run"), not to be confused with `source`
  // below, which is the reference for the thresholds it is judged against.
  const provenance = speedSource(speed);
  const steady = speedIsSteady(speed);
  const directSeconds = paidLoadSeconds({ paid: speed?.direct });
  // ⚠️ ONLY WHEN THE DESKTOP CONTROL AGREES AND THE RUNS DO NOT DISAGREE — see tagGapWorthShowing.
  // This paragraph told the owner to book a developer for a CDN fix on a page whose desktop run,
  // carrying the same tags, came back in 1.3s.
  const gap = directSeconds != null && seconds - directSeconds >= 1 && tagGapWorthShowing(speed)
    ? seconds - directSeconds
    : null;
  const diagnosis = speedDiagnosis(speed);
  // The one place a benchmark link belongs: the thresholds beside it are Google's, and this is the
  // page they come from. Cited by key like a finding is — see constants/citedSources.
  const source = citedSource("lcp");
  const causes = speedCauses(speed);

  // ⚠️ ONE DECIMAL IMPLIES A PRECISION TWO DISAGREEING RUNS DO NOT SUPPORT. See speedIsSteady.
  const shown = steady ? `${seconds.toFixed(1)}s` : `about ${Math.round(seconds)}s`;

  return (
    /**
     * ⚠️ A SECTION LIKE THE OTHERS, NOT A PANEL. This was a bordered card with a 22px number, which
     * made the one measurement on the page shout louder than the findings the owner came for — and
     * it was the only framed thing in a report that has no other frames. Same heading, same type
     * scale, same left edge as everything else. The number is still the biggest thing IN it.
     */
    <section>
      <div className="flex items-baseline justify-between gap-3 mb-1">
        <h3 className="text-[13px] font-semibold text-ink uppercase tracking-wide">Load speed</h3>
        {score != null && (
          <span className="text-[12px] text-slate">Simulated phone score {score}/100</span>
        )}
      </div>

      <p className="text-[14px] text-ink leading-snug">
        <span className="font-semibold">{shown}</span>
        <span className={`ml-1.5 font-medium ${TONE[verdict.tone]}`}>{verdict.label.toLowerCase()}</span>
        <span className="text-slate"> on a phone, arriving from an ad.</span>
      </p>
      <p className="mt-1 text-[12.5px] text-slate leading-snug">
        Google counts under 2.5s as good, over 4s as poor.
        {provenance ? ` Source: ${provenance}.` : ""}{" "}
        {source && (
          <a
            href={source.url}
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2 hover:text-ink transition-colors"
          >
            Google&apos;s thresholds
          </a>
        )}
      </p>

      {/* ⚠️ THE SECOND MEASUREMENT'S WHOLE PURPOSE. A phone number alone says "slow"; the pair says
        whether to call a developer or a host. Absent when the desktop pass failed or when the page
        is not slow to begin with — a fast page does not need to be told which kind of fast it is. */}
      {diagnosis && (
        <p className="mt-2 text-[13px] text-ink leading-snug">
          <span className="font-medium">{diagnosis.headline}.</span>{" "}
          It draws in {diagnosis.desktop.toFixed(1)}s on a desktop. {diagnosis.detail}
        </p>
      )}

      {/* ⚠️ MEASURED PER FILE BY GOOGLE, NOT INFERRED BY BLOT — which is the only reason a cause
        appears on this page at all. Everything the read says about speed without this list is
        limited to how slow it is and which kind of problem it is. */}
      {causes.length > 0 && (
        <ul className="mt-2 space-y-1">
          {causes.map((c) => (
            <li key={c.id} className="flex gap-2 text-[13px] text-ink/85 leading-snug">
              <span className="text-slate shrink-0" aria-hidden="true">·</span>
              <span>
                {c.title}
                {c.saving && <span className="text-slate"> — saves {c.saving}</span>}
                {c.detail && <span className="text-slate"> ({c.detail})</span>}
              </span>
            </li>
          ))}
        </ul>
      )}

      {gap != null && (
        <p className="mt-2 text-[13px] text-ink leading-snug">
          Typed directly it loads in {directSeconds.toFixed(1)}s, so ad traffic waits about{" "}
          {Math.round(gap)}s longer. That is likely your cache missing because Meta adds tracking tags
          to the address. A hosting setting to check, not a rebuild.
        </p>
      )}

      {delta && (
        <p className={`mt-2 text-[13px] ${delta.improved ? TONE.good : TONE.bad}`}>
          {delta.improved ? "Faster" : "Slower"} than last time: was {delta.before.toFixed(1)}s, now{" "}
          {delta.now.toFixed(1)}s.
        </p>
      )}

      {speed?.stale && (
        <p className="mt-2 text-[12px] text-slate">
          Measured{" "}
          {speed.age_hours >= 24 ? `${Math.round(speed.age_hours / 24)} day(s)` : `${Math.round(speed.age_hours)}h`} ago
          {speed.refreshing ? ", a fresh check is running." : "."}
        </p>
      )}
    </section>
  );
}
