"use client";

import { useEffect, useState } from "react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import ReportMoves from "../ReportTab/ReportMoves";
import { topMoveTitle } from "../ReportTab/reportMoveData";
import { AnalysisWriting } from "../ReportTab/ReportStates";
import MovesNav from "./MovesNav";
import { useSectionScroll } from "./useSectionScroll";
import { useDragHeight } from "./useDragHeight";

/**
 * Blot's recommended actions, as a drawer pinned to the bottom of every campaign tab.
 *
 * ⚠️ IT LIVES UNDER THE TABS, NOT INSIDE THE ANALYSIS. What to do next is the reason an owner
 * opens a campaign, and it used to vanish the moment they went to check a number in Meta's Data
 * or change a budget in Campaign Setup, which is exactly when they are acting on it.
 *
 * ⚠️ IT SITS ON SAND, NOT PAPER. On the panel's own colour, behind a hairline, it read as more
 * page rather than a drawer. The sunken ground, rounded top and lifted shadow say "separate
 * surface", and the rows on it switch to card so they still stand off it.
 *
 * Open by default. The owner folds it down to read the page above, and a fresh analysis
 * opens it again, since new moves are news.
 *
 * The body slides on its row height (0fr to 1fr), so it stays mounted while closed. `inert`
 * takes it out of the tab order and away from screen readers while it is folded away.
 *
 * The top edge drags to set the body's height, and the height holds across tabs since the
 * drawer stays mounted under all three.
 */
export default function MovesDrawer({ data, streaming, writing = false, refreshing, analyzedAt, campaignId, onRefresh, onPlatformCta }) {
  const [open, setOpen] = useState(true);
  const { ref, active, onScroll, scrollTo } = useSectionScroll("actions");
  const drag = useDragHeight();
  useEffect(() => { setOpen(true); }, [analyzedAt]);
  // A run starting opens it too, so its loading state is seen on the click, not just the result.
  useEffect(() => { if (streaming) setOpen(true); }, [streaming]);

  const { moves, liveCount, actionCount, questionCount, historyCount } = data;
  if (!streaming && liveCount === 0 && historyCount === 0) return null;

  const completedCount = moves.completed.length + moves.ledgerCompleted.length;
  const nav = streaming ? [] : [
    actionCount > 0 && { key: "actions", label: "Actions", count: actionCount },
    questionCount > 0 && { key: "questions", label: "Questions", count: questionCount },
    completedCount > 0 && { key: "completed", label: "Completed", count: completedCount },
  ].filter(Boolean);
  const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const counts = streaming ? null : [actionCount > 0 && plural(actionCount, "action"), questionCount > 0 && plural(questionCount, "question")].filter(Boolean).join(" · ") || null;
  const top = streaming ? null : topMoveTitle(moves);
  // A section that is not on the board (no actions this run) cannot be the marked one.
  const current = nav.some((n) => n.key === active) ? active : nav[0]?.key;

  return (
    <section className={`relative shrink-0 rounded-t-2xl border border-b-0 border-slate/20 bg-sand shadow-[0_-10px_30px_-12px_rgba(0,0,0,0.22)] ${drag.dragging ? "select-none" : ""}`}>
      {/* The brand streak that crosses the top edge now and then (globals.css, drawer-edge-sweep).
          Its own clip box sits over the border so the streak follows the rounded corners. */}
      {/* While the read prints, the pill sits on the drawer's top edge, so it is in view open or
          folded however far the owner has scrolled (AnalysisWriting). */}
      {writing && (
        <div className="pointer-events-none absolute bottom-full left-6 z-30 mb-2">
          <AnalysisWriting />
        </div>
      )}
      <span aria-hidden="true" className="pointer-events-none absolute -inset-px z-20 overflow-hidden rounded-t-2xl">
        <span className="drawer-edge-sweep absolute left-0 top-0 h-[2px] w-2/5" />
      </span>
      {open && (
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize recommendations"
          tabIndex={0}
          onPointerDown={drag.onPointerDown}
          onKeyDown={drag.onKeyDown}
          className="group absolute inset-x-0 top-0 z-10 flex h-3 cursor-row-resize touch-none justify-center rounded-t-2xl focus-visible:outline-none"
        >
          <span className={`mt-1.5 h-1 w-10 rounded-full transition-colors ${drag.dragging ? "bg-slate/50" : "bg-slate/25 group-hover:bg-slate/40 group-focus-visible:bg-plum"}`} aria-hidden="true" />
        </div>
      )}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 py-3 pl-6 pr-4 text-left sm:pr-10"
      >
        {/* Folded, the header still says what is waiting: the counts, and the top card's title.
            Open, the title stays plain, since the side nav already carries the counts. */}
        <span className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5">
          <span className="text-[13px] font-semibold text-ink">Recommendations</span>
          {!open && counts && <span className="text-[12px] text-slate">{counts}</span>}
          {!open && top && <span className="min-w-0 truncate text-[12px] text-ink/80">Top: {top}</span>}
        </span>
        <ChevronDownIcon className={`h-4 w-4 shrink-0 text-slate transition-transform duration-200 motion-reduce:transition-none ${open ? "" : "rotate-180"}`} aria-hidden="true" />
      </button>
      <div
        inert={!open}
        className={`grid transition-[grid-template-rows] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
      >
        <div className="min-h-0 overflow-hidden">
          <div
            ref={drag.bodyRef}
            style={drag.height ? { height: drag.height } : undefined}
            className={`flex border-t border-slate/12 ${drag.height ? "" : "max-h-[45vh]"}`}
          >
            {nav.length > 0 && <MovesNav items={nav} active={current} onPick={scrollTo} />}
            <div ref={ref} onScroll={onScroll} className="relative min-w-0 flex-1 overflow-y-auto pb-5 pl-5 pr-4 pt-4 sm:pr-10">
              <ReportMoves
                streaming={streaming}
                refreshing={refreshing}
                {...moves}
                analyzedAt={analyzedAt}
                campaignId={campaignId}
                onRefresh={onRefresh}
                onPlatformCta={onPlatformCta}
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
