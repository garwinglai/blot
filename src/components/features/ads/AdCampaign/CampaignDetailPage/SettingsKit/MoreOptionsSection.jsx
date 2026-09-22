"use client";

import { useState } from "react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";

/**
 * The settings people actually decide stay on the page; the rest sit behind one tap.
 *
 * ⚠️ IT RETURNS A FRAGMENT, NOT A WRAPPER, AND THAT IS LOAD-BEARING. Inside a card that pads
 * its rows with [&>*]:px-4, or a SettingsSection that spaces them with space-y-4, a wrapping
 * div would take the padding ONCE for the whole group and the revealed rows would sit at a
 * different inset from the rows above them. Flattened, every revealed field is a sibling of
 * the ones already showing and lines up with them.
 *
 * ⚠️ WHAT GOES BEHIND IT IS A JUDGEMENT, AND THE TEST IS "WOULD AN OWNER CHANGE THIS ON A
 * NORMAL CAMPAIGN". A spending limit, an age band, a language list: real settings, rarely
 * touched, and a page that shows all of them at once reads as a form to fill in rather than
 * decisions already made. Anything the campaign CANNOT LAUNCH WITHOUT stays visible —
 * hiding a field the nav tree is flagging is how someone hunts a page for a mark they can see
 * in the rail and cannot find here.
 *
 * `compact` is for a SettingsSection, whose space-y-4 already separates the rows; the
 * button's own py-3 on top of that leaves a hole where a heading should be.
 */
export default function MoreOptionsSection({
  children, label = "More options", defaultOpen = false, compact = false,
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className={`flex w-full cursor-pointer items-center gap-1.5 text-[12px] font-medium text-slate transition-colors hover:text-plum ${
          compact ? "py-0.5" : "py-3"
        }`}
      >
        <ChevronDownIcon className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
        <span>{open ? "Fewer options" : label}</span>
      </button>
      {open && children}
    </>
  );
}
