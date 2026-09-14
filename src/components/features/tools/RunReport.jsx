"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import useNDJSONStream from "@/hooks/useNDJSONStream";
import ReportView from "./ReportView";
import RunProgress, { FIRST_STEP } from "./RunProgress";

/**
 * The page the verification link opens: confirm, run, show.
 *
 * The analysis starts on load, without a second button: clicking the link in
 * the email was the consent, and asking again is a step that only exists to
 * be abandoned on.
 *
 * Every checkpoint is on screen from the first frame, with one of them always
 * spinning: the server hands the shape down through the page, and the row in
 * flight is derived rather than waited for, so a ninety-second wait still has
 * visible shape instead of looking like a hang.
 *
 * It fires exactly once, guarded by a ref. React Strict Mode runs effects
 * twice in development, and the second call would land on a row the first
 * one has already flipped out of 'pending', so a real run would look like it
 * had failed with "this one is already running".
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
   * The step in flight is the first one not done, not the one that has sent
   * an event: keying it off a received event leaves nothing spinning during
   * the round trip before the server announces a step, or in any gap between
   * one step finishing and the next reporting.
   */
  const activeIndex = steps.findIndex((s) => !live[s.step]?.done);

  return <RunProgress steps={steps} live={live} activeIndex={activeIndex} />;
}
