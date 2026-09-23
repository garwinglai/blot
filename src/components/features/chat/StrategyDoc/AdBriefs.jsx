"use client";

import { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ArrowsPointingInIcon, ArrowsPointingOutIcon, ChevronDownIcon } from "@heroicons/react/16/solid";
import SectionLabel from "./SectionLabel";

/**
 * Every ad, grouped by angle: four named lines each, in the order they matter.
 *
 * ⚠️ IT IS A NUMBERED LIST AND NOTHING ELSE (owner call 2026-09-23). Three redesigns
 * landed here in two days and each one was called bloated, because each one answered the
 * crowding with a different container: a middot run-on, then labelled rows inside a left
 * rule, then a filled picture panel on top of those. The ads were never the problem. The
 * chrome around them was.
 *
 * So: an `ol`, which spends nothing to number the ads, and four aligned rows under each.
 * The scene description and the picture's other words came out entirely — they were six
 * lines of mock dashboard labels on a live set ("Cold Audience - Video", "spent",
 * "Unclear") and meant nothing away from the frame. The prompt still holds every word.
 */

/** Shut, and open: the picture's height, with its width always left to the image. */
const SHUT_PX = 96;
const OPEN_PX = 384;

/**
 * The ad's own picture, at the shape it will run in: height set, width from the image, so
 * a square, a 4:5 and a story each keep their own frame rather than being cropped to a
 * square. Big enough to recognise the ad, and it opens to a readable size in place, the
 * same toggle the generated-image cards use.
 *
 * ⚠️ The height is what animates, not a transform. A scaled-up thumbnail would leave the
 * frame around it at its final size from the first frame, and the glyph stretched with it.
 * Growing the real height reflows every frame, so the border hugs the picture throughout.
 */
function Picture({ url, label }) {
  const [open, setOpen] = useState(false);
  const reduceMotion = useReducedMotion();
  // The same object growing, so the reader keeps hold of what they clicked. Reduced
  // motion gets the end state, which is the whole point of the click.
  const grow = { duration: reduceMotion ? 0 : 0.24, ease: [0.22, 0.61, 0.36, 1] };
  // One object either way: the thumbnail becomes the picture, and the picture closes it.
  const toggle = (
    <button
      type="button"
      onClick={() => setOpen((v) => !v)}
      aria-label={open ? `Shrink ${label}` : `Enlarge ${label}`}
      className={`group relative block w-fit shrink-0 overflow-hidden rounded border border-silver/40 ${open ? "cursor-zoom-out" : "cursor-zoom-in"}`}
    >
      <motion.img
        src={url}
        alt={open ? label : ""}
        loading="lazy"
        initial={false}
        animate={{ maxHeight: open ? OPEN_PX : SHUT_PX }}
        transition={grow}
        className="h-auto w-auto max-w-full"
      />
      {/* The glyph is the affordance: nothing else says a 36px thumbnail can be opened. */}
      <span
        aria-hidden="true"
        className={`absolute flex items-center justify-center bg-coal/45 text-cream opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 ${open ? "right-2 top-2 rounded-md p-1.5" : "inset-0"}`}
      >
        {open ? <ArrowsPointingInIcon className="h-3.5 w-3.5" /> : <ArrowsPointingOutIcon className="h-3.5 w-3.5" />}
      </span>
    </button>
  );
  /**
   * Open, it takes a line of its own; closed, it sits in the line of detail with the rest.
   *
   * ⚠️ One element either way. Wrapping only when open remounted the picture, so it jumped
   * to its new size instead of growing into it. `contents` keeps the wrapper out of the
   * layout while the button stays put in the tree.
   */
  return <div className={open ? "w-full" : "contents"}>{toggle}</div>;
}

/**
 * The instruction that makes the picture, folded away behind a bar.
 *
 * ⚠️ THE PROMPT IS THE CONTRACT, NOT THE EXPLANATION (owner call 2026-09-21). It runs to
 * several hundred words of hex codes and layout terms, and there is one per ad — first it
 * was printed in full and buried the copy, then its opening sentence was shown and still
 * led with "#1A1A1A". What the owner needs in order to approve is a sentence they can
 * picture; what they need to be ABLE to read is the exact instruction. So the sentence is
 * above, always visible, and this is a closed bar they can open when they want the detail.
 */
function Prompt({ text }) {
  const [open, setOpen] = useState(false);
  if (!text) return null;
  return (
    <div className="rounded border border-silver/40">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-1.5 px-2 py-1.5 text-left text-[11px] font-medium uppercase tracking-[0.06em] text-slate"
      >
        <ChevronDownIcon aria-hidden="true" className={`h-3 w-3 transition-transform ${open ? "rotate-180" : ""}`} />
        {open ? "Image prompt" : "Read the image prompt"}
      </button>
      {/* ⚠️ The exact text generation runs, never trimmed: an edit to it is an edit to the
          ad, and a shortened copy would be a different picture. */}
      {open && <p className="border-t border-silver/40 px-2 py-1.5 text-[12px] leading-relaxed text-ink/70">{text}</p>}
    </div>
  );
}

/**
 * One line of an ad: what it is, then what it says.
 *
 * ⚠️ LABELLED ROWS, NOT A RUN-ON LINE (owner call 2026-09-21). The headline, description
 * and picture used to share one wrapping line separated by middots, which read as a
 * sentence rather than as fields and gave the eye nowhere to land. The owner is scanning
 * for the one thing they want to change, so every part of the ad is a row with its own
 * name, and the names line up.
 */
function Field({ name, children }) {
  if (!children) return null;
  return (
    <div className="grid grid-cols-[72px_1fr] gap-x-3 gap-y-0.5 @md:grid-cols-[88px_1fr]">
      {/* `name` may be null: the prompt bar sits in the value column under the rest,
          and an empty term keeps it aligned with them rather than full-bleed. */}
      <dt className="pt-px text-[11px] uppercase tracking-[0.06em] text-slate">{name}</dt>
      <dd className="text-[13px] leading-relaxed text-ink/85">{children}</dd>
    </div>
  );
}

/**
 * One ad: the line that gets drawn, then the three fields Meta renders, then the way in
 * to the exact instruction that makes the picture.
 *
 * ⚠️ THE HOOK ROW SHOWS THE LINE THE FRAME WILL ACTUALLY SET, not the `hook` field. They
 * are usually the same string, and when they are not it is because the draft fell back to
 * the brief's own overlay — in which case the record's hook is not what gets printed, and
 * showing it would be the shown-is-not-shipped bug this document exists to prevent.
 *
 * ⚠️ "Caption" IS `primary_text`. That is what the field is called where people read it;
 * "primary text" is Ads Manager's word for it and nobody else's.
 */
function AdBrief({ ad }) {
  const drawn = ad.picture?.words_in_picture?.[0] || ad.hook || null;
  return (
    <li className="pl-1">
      <dl className="space-y-0.5">
        <Field name="Hook">{drawn}</Field>
        <Field name="Caption">{ad.primary_text}</Field>
        <Field name="Headline">{ad.headline}</Field>
        <Field name="Description">{ad.description}</Field>
        {/* Only an ad running the owner's OWN finished image has one at this step, and
            that is exactly the ad where they need to see it before they approve it. */}
        {ad.picture?.image_url && (
          <Field name="Image">
            <Picture url={ad.picture.image_url} label={`the image for ${ad.label}`} />
          </Field>
        )}
        <Field name={null}><Prompt text={ad.picture?.image_prompt} /></Field>
      </dl>
    </li>
  );
}

export default function AdBriefs({ title, angles = [] }) {
  if (!angles.length) return null;
  // Where each angle's ads start in the set's own numbering. Derived, never stored: the
  // grouping is the array order, so anything else could disagree with what is rendered.
  const starts = [];
  angles.reduce((seen, angle) => {
    starts.push(seen);
    return seen + (angle.ads || []).length;
  }, 0);
  return (
    <section className="my-3">
      <SectionLabel text={title} />
      <div className="mt-2.5 space-y-5">
        {angles.map((angle, n) => (
          <div key={`${angle.name}-${n}`}>
            {/**
             * ⚠️ THE ANGLE IS THE HEADING, AND THE AD IS WHAT SITS UNDER IT. They used to
             * read as two peers one line apart — "Angle 1 · $500 spent, zero sales" then
             * "Ad 1 · $500 spent. Zero sales." — which looks like the same thing said
             * twice, and on an angle with one ad it very nearly is. The angle carries the
             * argument and the reason; the ad carries the words.
             */}
            <p className="text-[13px] font-semibold leading-snug text-ink">
              <span className="text-[11px] uppercase tracking-[0.06em] text-plum">Angle {n + 1}</span>
              <span className="ml-2">{angle.name}</span>
            </p>
            {angle.why && <p className="mt-0.5 text-[12px] leading-relaxed text-slate">{angle.why}</p>}
            {/**
             * ⚠️ ONE RUN OF NUMBERS ACROSS THE WHOLE SET, which is why `start` is carried
             * rather than left to reset. The owner says "change ad 3" and means the third
             * ad in the brief, not the first ad of the second angle — and the build, the
             * plan and every later message number them that way too.
             */}
            <ol start={starts[n] + 1} className="mt-2.5 list-decimal space-y-3 pl-[22px] marker:text-[12px] marker:text-slate">
              {(angle.ads || []).map((ad) => <AdBrief key={ad.label} ad={ad} />)}
            </ol>
          </div>
        ))}
      </div>
    </section>
  );
}
