"use client";

/**
 * The three questions Blot answers about a page.
 *
 * ⚠️ THREE, NOT SIX, AND NOTHING WAS DROPPED. This listed all six finding categories as separate
 * tiles — twelve lines of text standing between the heading and the one thing there is to DO here,
 * every tile the same weight so none of them led. Six items is a feature list; a reader skims it and
 * takes away nothing.
 *
 * These are the three genuinely different KINDS of check, and the old six live inside them: the
 * match against the ad record, everything about persuading a stranger (first screen, trust,
 * friction, the path to convert), and the one technical measurement. Grouped this way each tile
 * earns its line, fits on one, and is a question the owner cannot answer about their own page.
 *
 * ⚠️ THE FIRST ONE IS THE DIFFERENTIATOR AND IT LEADS. Nothing else the owner could point at their
 * page holds their ad record too, so it is the only one of the three a page checker cannot do.
 */
const CHECKS = [
  "Does it match your ad?",
  "Would a stranger buy?",
  "Is it fast enough for ads?",
];

export default function WhatWeCheck() {
  return (
    <ul className="grid grid-cols-3 gap-2 w-full">
      {CHECKS.map((c) => (
        <li
          key={c}
          className="rounded-lg bg-slate/[0.05] px-3 py-2.5 text-[12.5px] font-medium text-ink text-center leading-snug"
        >
          {c}
        </li>
      ))}
    </ul>
  );
}
