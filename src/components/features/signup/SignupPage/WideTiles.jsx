import BlotMark from "@/components/features/landing-v2/BlotMark";
import PageWireframe from "./PageWireframe";

/**
 * The two non-image tiles in the rising wall.
 *
 * ⚠️ THEY ARE WIDE WHERE THE ADS ARE TALL, and the contrast is the point. A
 * column of nothing but 4:5 ads reads as a moodboard, which says Blot makes
 * pictures. Breaking that rhythm with a landing page read and a campaign
 * decision says the pictures are one output of three, and it does it without a
 * caption explaining the wall.
 *
 * Both speak in the first person, the way Blot speaks everywhere else in the
 * product ("I checked how your ads are doing"). A verdict in a card with no
 * speaker reads as a dashboard metric; a verdict with the mark in front of it
 * reads as something that made a judgement.
 */

/** A landing page read: the page on the left, what Blot found on the right. */
export function AnalysisTile({ verdict, tag }) {
  return (
    <div className="flex gap-3 rounded-lg border border-silver/30 bg-card p-3">
      <PageWireframe />

      <div className="flex min-w-0 flex-1 flex-col">
        <span className="text-[10px] font-medium uppercase tracking-wide text-plum">
          {tag}
        </span>
        <p className="mt-1.5 flex items-start gap-1.5 text-[12px] leading-snug text-ink">
          <BlotMark className="mt-[0.15rem] h-3 w-3 shrink-0" />
          <span>{verdict}</span>
        </p>
      </div>
    </div>
  );
}

/** A campaign decision, in the shape the approval card uses in the product. */
export function PlanTile({ goal, budget, note }) {
  return (
    <div className="rounded-lg border border-silver/30 bg-card p-3">
      <p className="flex items-center gap-1.5 text-[12px] font-medium text-ink">
        <BlotMark className="h-3 w-3 shrink-0" />
        I built this campaign for you
      </p>

      <dl className="mt-2.5 space-y-1.5 text-[12px]">
        <div className="flex items-baseline justify-between gap-3 border-t border-silver/20 pt-1.5">
          <dt className="text-slate">Goal</dt>
          <dd className="font-medium text-ink">{goal}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-3 border-t border-silver/20 pt-1.5">
          <dt className="text-slate">Budget</dt>
          <dd className="font-medium text-ink">{budget}</dd>
        </div>
      </dl>

      <p className="mt-2 text-[11px] leading-snug text-slate">{note}</p>
    </div>
  );
}
