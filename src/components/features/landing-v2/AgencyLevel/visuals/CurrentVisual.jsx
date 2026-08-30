"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { DocumentTextIcon } from "@heroicons/react/24/outline";
import { VisualCard, CardBody } from "./VisualChrome";
import BlotMark from "../../BlotMark";
import usePrefersReducedMotion from "../../usePrefersReducedMotion";

/**
 * What Blot reads to stay current, and what it takes from each one.
 *
 * ⚠️ THREE SOURCES, NOT ONE. The card used to show only the Meta surfaces Blot
 * tracks, which made "stays up to date" sound like a changelog subscription.
 * Staying current is three different reading habits: the platform changes, the
 * craft does not, and the numbers you are judged against move with your
 * industry. One file each.
 *
 * ⚠️ NO INVENTED CHANGELOG, STILL. The obvious drawing is a list of dated Meta
 * announcements, and every line would be a factual claim about another company's
 * product on a date — the easiest thing here to be wrong about. The Meta file
 * says what it covers; the reading below says what Blot does about it, which is
 * a position this codebase actually holds (playbooks/, and the 2026 structure
 * verdict: consolidate into fewer, broader ad sets).
 *
 * ⚠️ THE PLAYBOOK NAMES ARE REAL FILES. Budget, creative, placement and campaign
 * lifecycle each exist in /playbooks. Inventing four plausible ones would have
 * been easier and is exactly the detail a reader can catch.
 */
const ROTATE_MS = 3400;

const FILES = [
  {
    name: "Meta updates",
    meta: "Checked this week",
    label: "What changed",
    read: "Meta rewards fewer, broader ad sets now, so your plan runs 3 wide ones instead of the 9 narrow ones that used to win.",
  },
  {
    name: "Marketing playbooks",
    // ⚠️ A COUNT, NOT THE FOUR NAMES. "Budget · Creative · Placement ·
    // Lifecycle" is ~190px at 10px against a ~200px column, so it truncated to
    // "Placement · …" — a list that ends in an ellipsis says less than a number
    // does. The names are real files in /playbooks either way.
    meta: "4 playbooks",
    label: "What holds",
    read: "A test needs to clear its learning phase before the numbers mean anything, so nothing gets killed in week one on a bad Tuesday.",
  },
  {
    name: "Industry benchmarks",
    meta: "Outdoor apparel",
    label: "What good looks like",
    read: "A $48 cost per sale is fine in your category and a 1.1% click rate is not, so the creative gets rebuilt before the targeting does.",
  },
];

export default function CurrentVisual() {
  const [active, setActive] = useState(0);
  const [nudge, setNudge] = useState(0);
  const reduced = usePrefersReducedMotion();

  useEffect(() => {
    if (reduced) return undefined;
    const id = setInterval(() => setActive((n) => (n + 1) % FILES.length), ROTATE_MS);
    return () => clearInterval(id);
  }, [reduced, nudge]);

  const file = FILES[active];

  return (
    <VisualCard caption="Meta updates">
      {/* ⚠️ STACKED ON A PHONE, TWO COLUMNS FROM sm. Two columns inside a card
          inside a 312px screen gives each about 130px, which is not enough for a
          file name and a sentence about it. */}
      <CardBody>
        <div className="grid gap-3 sm:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] sm:gap-5">
          {/* Natural row heights. Giving each row flex-1 divided the card's
              height three ways and turned a compact file list into three tall
              boxes with their text stranded at the top. */}
          <div className="space-y-1.5">
          {FILES.map((f, i) => (
            <button
              key={f.name}
              type="button"
              aria-pressed={i === active}
              onClick={() => {
                setActive(i);
                setNudge((n) => n + 1);
              }}
              className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${
                i === active ? "bg-card ring-1 ring-ink/[0.06]" : "hover:bg-ink/[0.03]"
              }`}
            >
              <DocumentTextIcon
                className={`h-3.5 w-3.5 shrink-0 ${
                  i === active ? "text-plum" : "text-slate"
                }`}
              />
              <span className="min-w-0">
                <span
                  className={`block text-[12px] leading-tight ${
                    i === active ? "font-medium text-ink" : "text-slate"
                  }`}
                >
                  {f.name}
                </span>
                {/* ⚠️ ON EVERY ROW, NOT JUST THE ACTIVE ONE. Showing it only
                    for the selection made the three rows change height as the
                    files cycled, which is the same restlessness this card was
                    just fixed to stop, one level down. */}
                <span className="mt-0.5 block truncate text-[10px] leading-snug text-slate">
                  {f.meta}
                </span>
              </span>
            </button>
          ))}
        </div>

          {/* Centred against the file list so a two-line reading and a
              four-line one both sit against the middle of the stack. */}
          <div className="flex flex-col justify-center sm:border-l sm:border-ink/[0.06] sm:pl-5">
          <AnimatePresence mode="wait">
            <motion.div
              key={file.name}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.22, ease: "easeOut" }}
            >
              <div className="mb-1.5 flex items-center gap-2">
                <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-plum/10 ring-1 ring-plum/15">
                  <BlotMark alt="" className="h-3 w-3" />
                </span>
                <span className="text-[11px] font-medium text-slate">{file.label}</span>
              </div>
              <p className="text-[12px] leading-relaxed text-ink/85">{file.read}</p>
            </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </CardBody>
    </VisualCard>
  );
}
