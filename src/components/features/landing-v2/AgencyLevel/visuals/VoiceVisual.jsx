"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { VisualCard } from "./VisualChrome";
import usePrefersReducedMotion from "../../usePrefersReducedMotion";

/**
 * A miniature of the real Brand Kit, showing what Blot actually wrote down.
 *
 * ⚠️ THE FIELD NAMES ARE THE PRODUCT'S, VERBATIM. "Voice examples" and
 * "Positioning" are BrandFeedstockSection's own FieldHeader titles; "Pain
 * points" and "Use cases" likewise; "Off-limits" is VoiceTab's heading; "Who
 * they are" is AvatarTab's. Description, Industry, Average order and Margin are
 * the Business tab. A reader who signs up should recognise this screen, not
 * discover it was a nicer drawing than the thing.
 *
 * ⚠️ IT SHOWS FILLED FIELDS, NOT FIELD NAMES. The first version listed labels
 * with four-word values, which proved Blot has a form. The claim worth making is
 * that it arrives already filled in — so the description is a written paragraph
 * and the voice examples are real sentences in this brand's voice, because that
 * is what a reader is deciding about.
 *
 * ⚠️ THREE TABS, NOT THE PANEL'S FIVE. Brand (colours, logos) and Audience
 * (uploaded customer lists) are real and neither answers this row. A tab that
 * never lights up is a dead control in a card this size.
 *
 * ⚠️ THE TABS ARE PRESSABLE. They were decoration that changed on a timer, which
 * is the worst of both: it looks like a control, so a reader tries it and
 * nothing happens. Clicking selects and restarts the dwell.
 */
const ROTATE_MS = 3200;
const TABS = ["Business", "Voice", "Avatar"];

function Chips({ items }) {
  return (
    <div className="flex flex-wrap gap-1">
      {items.map((t) => (
        <span
          key={t}
          className="rounded bg-ink/[0.05] px-1.5 py-0.5 text-[11px] leading-snug text-ink/80"
        >
          {t}
        </span>
      ))}
    </div>
  );
}

function Field({ title, children }) {
  return (
    <div>
      <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-slate">{title}</p>
      {children}
    </div>
  );
}

const Body = ({ children }) => (
  <p className="text-[12px] leading-relaxed text-ink/85">{children}</p>
);

// ⚠️ THREE BLOCKS PER PANE, AND THAT IS A LAYOUT RULE RATHER THAN A COINCIDENCE.
// The card is a fixed height and the panes distribute into it, so a pane with two
// blocks spreads them to the corners and reads as half empty next to one with
// three. Business was Description plus a stats row; it now leads with name and
// industry, which are the first two fields of the real Business tab anyway.
const Stat = ({ k, v }) => (
  <div>
    <p className="text-[11px] text-slate">{k}</p>
    <p className="text-[12px] font-medium text-ink">{v}</p>
  </div>
);

const PANES = [
  <>
    <div className="grid grid-cols-2 gap-3">
      <Stat k="Business name" v="Ridgeline Supply" />
      <Stat k="Industry" v="Outdoor apparel" />
    </div>
    <Field title="Description">
      <Body>
        Ridgeline Supply makes hard-wearing daypacks and shells for people who are
        outside every weekend, sold direct with no retail markup.
      </Body>
    </Field>
    <div className="grid grid-cols-2 gap-3">
      <Stat k="Average order" v="$88" />
      <Stat k="Margin" v="42%" />
    </div>
  </>,
  <>
    <Field title="Voice examples">
      {/* Real sentences, not adjectives. "Direct, warm, no hype" describes a
          voice; these two ARE one, which is the only way to show it. */}
      <div className="space-y-1.5">
        {[
          "Built for long days, not lookbooks.",
          "It will not quit at mile ten. Neither will you.",
        ].map((q) => (
          <p
            key={q}
            className="border-l-2 border-plum/40 pl-2.5 text-[12px] italic leading-snug text-ink/85"
          >
            {q}
          </p>
        ))}
      </div>
    </Field>
    <Field title="Positioning">
      <Body>Field-tested gear at direct prices, for weekends rather than expeditions.</Body>
    </Field>
    <Field title="Off-limits">
      <Chips items={["Discount language", "Expedition claims"]} />
    </Field>
  </>,
  <>
    <Field title="Who they are">
      <Body>
        Weekend hikers between 30 and 50 who already own good boots and are replacing
        gear that let them down.
      </Body>
    </Field>
    <Field title="Pain points">
      <Chips items={["Straps that dig in", "Soaks through in rain", "Quits at mile ten"]} />
    </Field>
    <Field title="Use cases">
      <Chips items={["Day hikes", "Wet weather", "Carry-on travel"]} />
    </Field>
  </>,
];

export default function VoiceVisual() {
  const [active, setActive] = useState(0);
  const [nudge, setNudge] = useState(0);
  const reduced = usePrefersReducedMotion();

  // ⚠️ NO VISIBILITY GATE HERE, UNLIKE THE SHOWCASE ROTATION. This card only
  // mounts when a reader picks its row, so being rendered already means being
  // looked at. Reduced motion stops on the first tab rather than cycling.
  useEffect(() => {
    if (reduced) return undefined;
    const id = setInterval(() => setActive((n) => (n + 1) % TABS.length), ROTATE_MS);
    return () => clearInterval(id);
  }, [reduced, nudge]);

  const select = (i) => {
    setActive(i);
    setNudge((n) => n + 1);
  };

  return (
    <VisualCard caption="Your brand kit">
      <div
        role="tablist"
        aria-label="Brand kit"
        className="-mx-1 flex items-center gap-4 border-b border-ink/[0.08] pb-2.5"
      >
        {TABS.map((t, i) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={i === active}
            onClick={() => select(i)}
            className={`relative shrink-0 px-1 text-[12px] transition-colors ${
              i === active ? "font-medium text-ink" : "text-slate/70 hover:text-ink"
            }`}
          >
            {t}
            {i === active && (
              <motion.span
                layoutId="brandkit-underline"
                transition={{ type: "spring", stiffness: 420, damping: 36 }}
                className="absolute -bottom-2.5 left-0 right-0 h-[2px] rounded-full bg-plum"
              />
            )}
          </button>
        ))}
      </div>

      {/* flex-1 rather than a hand-measured min-height: the card is a fixed
          height, so the pane simply takes what is left and the tallest tab no
          longer decides a number that the other two then pad out. */}
      <div className="mt-3 min-h-0 flex-1">
        <AnimatePresence mode="wait">
          <motion.div
            key={active}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
            // ⚠️ STACKED WITH A REAL GAP, NOT SPREAD TO THE CORNERS. These
            // three panes hold different amounts, so justify-between gave each
            // tab a different set of gaps — the same three fields looked loose
            // on Business and tight on Avatar. A fixed rhythm reads as one
            // panel; the slack falls at the bottom, where it is quiet.
            className="space-y-3.5"
          >
            {PANES[active]}
          </motion.div>
        </AnimatePresence>
      </div>
    </VisualCard>
  );
}
