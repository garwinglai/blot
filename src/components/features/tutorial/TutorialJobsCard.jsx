"use client";

import { AnimatePresence, motion } from "motion/react";
import { CheckCircleIcon } from "@heroicons/react/24/solid";
import { ExclamationCircleIcon } from "@heroicons/react/24/outline";
import { LoadingSpinner } from "@/components/ui";
import { useTutorial } from "@/contexts/TutorialContext";
import { useTutorialJobs } from "./useTutorialJobs";

/**
 * The two background reads, stacked in one card above the composer.
 *
 * ⚠️ ONE CARD, TWO ROWS, NOT TWO CARDS. They start a step apart and finish in
 * whatever order the network decides, and two independent cards appearing and
 * disappearing under the message box would be movement without meaning. One box
 * that grows a row and then empties reads as a single thing being worked on.
 *
 * ⚠️ IT DISAPPEARS WHEN BOTH ARE ACCOUNTED FOR, INCLUDING FAILURES. A row that
 * sat there saying "that did not work" forever would be a permanent apology
 * under the composer. The step cards in the transcript keep the failure and its
 * skip, which is where the owner can actually do something about it.
 */
const ROW_STATE = {
  running: { icon: null, tone: "text-slate" },
  done: { icon: CheckCircleIcon, tone: "text-plum" },
  failed: { icon: ExclamationCircleIcon, tone: "text-apricot" },
};

function JobRow({ status, running, doneText, failedText }) {
  const state = ROW_STATE[status];
  if (!state) return null;
  const Icon = state.icon;
  return (
    <div className={`flex items-center gap-2 text-[12px] ${state.tone}`}>
      {Icon ? <Icon className="h-3.5 w-3.5 shrink-0" /> : <LoadingSpinner size="xs" className="shrink-0" />}
      <span>{status === "running" ? running : status === "done" ? doneText : failedText}</span>
    </div>
  );
}

export default function TutorialJobsCard() {
  const { enrolled } = useTutorial();
  const jobs = useTutorialJobs();

  // "idle" is a job that was never started, "skipped" is one deliberately passed
  // over. Neither is news.
  const shown = ["running", "done", "failed"];
  const showProducts = shown.includes(jobs.products);
  const showPage = shown.includes(jobs.page);
  const settled = (s) => s === "done" || s === "failed";
  const allSettled = (!showProducts || settled(jobs.products)) && (!showPage || settled(jobs.page));

  const visible = enrolled && (showProducts || showPage) && !allSettled;

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: "auto" }}
          exit={{ opacity: 0, height: 0 }}
          transition={{ duration: 0.2, ease: "easeOut" }}
          className="overflow-hidden"
        >
          <div className="mb-2 flex flex-col gap-1.5 rounded-lg border border-slate/20 bg-raised/70 px-3 py-2.5">
            {showProducts && (
              <JobRow
                status={jobs.products}
                running="Finding your products"
                doneText="Products are in"
                failedText="Could not read products from your site"
              />
            )}
            {showPage && (
              <JobRow
                status={jobs.page}
                running="Reading your landing page"
                doneText="Landing page read is ready"
                failedText="Could not read your landing page"
              />
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
