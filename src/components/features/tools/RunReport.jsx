"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import useNDJSONStream from "@/hooks/useNDJSONStream";
import ReportView from "./ReportView";
import RunProgress, { FIRST_STEP } from "./RunProgress";

/**
 * The page the verification link opens: confirm, run, show.
 *
 * ⚠️ THE ANALYSIS STARTS ON LOAD, WITHOUT A SECOND BUTTON. Clicking the link in
 * the email WAS the consent, and asking someone who has already crossed from
 * their inbox to click again is a step that only exists to be abandoned on.
 *
 * ⚠️ EVERY CHECKPOINT IS ON SCREEN FROM THE FIRST FRAME, WITH ONE OF THEM ALWAYS
 * SPINNING. The list used to grow as events arrived, which meant a ninety-second
 * wait had no shape. Then the list arrived up front but nothing was marked in
 * flight until the server announced a step, so the page opened on four dimmed
 * rows and empty circles and looked exactly like a hang. Both are fixed: the
 * server hands the shape down through the page, and the row in flight is derived
 * rather than waited for.
 *
 * ⚠️ IT FIRES EXACTLY ONCE, GUARDED BY A REF. React Strict Mode runs effects
 * twice in development, and the second call would land on a row the first one has
 * already flipped out of 'pending' — so the visitor would watch a real run get
 * answered with "this one is already running" and think it had failed.
 */
export default function RunReport({ token, checkpoints = [] }) {
  const { status, progress, error, result, start } = useNDJSONStream("/api/tools/run");
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    start({ token });
  }, [start, token]);

  const run = result?.run;

  if (status === "error") {
    return (
      <div className="rounded-xl border border-silver bg-raised p-6 sm:p-8">
        <h1 className="text-xl font-semibold text-ink">That link didn&apos;t work</h1>
        <p className="mt-3 text-slate leading-relaxed">{error}</p>
        <p className="mt-5">
          <Link href="/tools" className="text-ink underline underline-offset-2 hover:text-slate">
            Start again
          </Link>
        </p>
      </div>
    );
  }

  // The token travels on so the report can ask for its own screenshots. It is
  // already in this page's URL, so this puts it nowhere it was not already.
  if (run) return <ReportView run={run} token={token} />;

  /**
   * Live status wins over the planned label, because the server says something
   * more specific once it knows it: "Checking your website" becomes "Read Acme
   * Coffee". The planned label is what stands in until then.
   */
  const live = Object.fromEntries(progress.map((p) => [p.step, p]));
  // FIRST_STEP is the fallback for a token whose run could not be read — the
  // stream will error in a moment, and until it does, one true row beats none.
  const steps = checkpoints.length ? checkpoints : FIRST_STEP;

  /**
   * ⚠️ THE STEP IN FLIGHT IS THE FIRST ONE NOT DONE, NOT THE ONE THAT HAS SENT AN
   * EVENT. Keying it off a received event left nothing spinning for the whole POST
   * round trip, the run route's lookups and claim, and a database read inside the
   * first step — and again in every gap between one step finishing and the next
   * reporting. Deriving it means something is always visibly in flight from the
   * first frame, without the server having to announce a step before starting it.
   */
  const activeIndex = steps.findIndex((s) => !live[s.step]?.done);

  return <RunProgress steps={steps} live={live} activeIndex={activeIndex} />;
}
