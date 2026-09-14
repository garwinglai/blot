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
 * ⚠️ The paid (tagged) number is the verdict, because a bare-address check lets a slow page pass.
 * When a page is fast typed directly but slow from an ad, the likely cause is a cache miss on Meta's
 * tracking tags.
 *
 * Always say where the number came from. It is usually a Lighthouse simulation, not a measurement
 * of real visitors. Provenance lives on `speed.paid.source`, read through speedSource.
 */
export default function SpeedBlock({ speed, previous }) {
  const seconds = paidLoadSeconds(speed);
  if (seconds == null) return null;

  const verdict = speedVerdict(seconds);
  /**
   * The lab score is hidden whenever field data exists. A throttled simulation beside real-visitor
   * timing reads as a contradiction, and the lab score varies between runs. Without field data the
   * verdict rests on the same lab run, so the two agree. The per-file causes list renders either way.
   */
  const measured = speedIsFieldMeasured(speed);
  const score = measured ? null : lighthouseScore(speed);
  const delta = speedDelta(speed, previous);
  // Where the number came from ("one simulated mobile run"), not to be confused with `source`
  // below, which is the reference for the thresholds it is judged against.
  const provenance = speedSource(speed);
  const steady = speedIsSteady(speed);
  const directSeconds = paidLoadSeconds({ paid: speed?.direct });
  // ⚠️ Only when the desktop control agrees and the runs do not disagree. See tagGapWorthShowing.
  const gap = directSeconds != null && seconds - directSeconds >= 1 && tagGapWorthShowing(speed)
    ? seconds - directSeconds
    : null;
  const diagnosis = speedDiagnosis(speed);
  // The one place a benchmark link belongs: the thresholds beside it are Google's, and this is the
  // page they come from. Cited by key like a finding is — see constants/citedSources.
  const source = citedSource("lcp");
  const causes = speedCauses(speed);

  // One decimal only when the runs agree. See speedIsSteady.
  const shown = steady ? `${seconds.toFixed(1)}s` : `about ${Math.round(seconds)}s`;

  return (
    // A plain section like the rest of the report, so the measurement does not outshout the findings.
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

      {/* The desktop run tells a heavy page from a slow host. Absent when the desktop pass failed
        or the page is not slow on a phone. */}
      {diagnosis && (
        <p className="mt-2 text-[13px] text-ink leading-snug">
          <span className="font-medium">{diagnosis.headline}.</span>{" "}
          It draws in {diagnosis.desktop.toFixed(1)}s on a desktop. {diagnosis.detail}
        </p>
      )}

      {/* Causes are measured per file by Lighthouse, not inferred by Blot, which is why they may
        appear here at all. */}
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
