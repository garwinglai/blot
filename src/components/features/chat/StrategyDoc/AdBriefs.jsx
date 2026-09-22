"use client";

import { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ArrowsPointingInIcon, ArrowsPointingOutIcon, ChevronDownIcon } from "@heroicons/react/16/solid";
import SectionLabel from "./SectionLabel";

/**
 * Every ad, grouped by angle: the hook first because it is what stops the scroll, then
 * the copy as it will run, then the headline, offer and which picture it uses.
 *
 * A left rule holds each ad together instead of a card, so four ads read as four
 * paragraphs of a brief rather than four boxes.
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
      <dt className="pt-px text-[11px] uppercase tracking-[0.06em] text-slate">{name}</dt>
      <dd className="text-[13px] leading-relaxed text-ink/85">{children}</dd>
    </div>
  );
}

/**
 * What this ad will LOOK like: the line drawn on it, and the picture that carries it.
 *
 * ⚠️ AN AD IS TWO HALVES AND THIS USED TO BE FIVE EQUAL ROWS. Primary, headline,
 * description, in-the-picture and image all sat as peers behind one label gutter, so
 * nothing was primary and the eye had nowhere to land. Worse, the picture's words came out
 * as one line each: a live set listed "Strategy:", "Creative:", "Management:", "Blot",
 * "Everything:", "Active" down the page — six lines of table cells that mean nothing apart
 * and crowded out the ad.
 *
 * So the drawn half is one block, led by the hook at the size its job deserves, and the
 * written half is three plain rows under it.
 */
function OnTheImage({ ad, label }) {
  const words = ad.picture?.words_in_picture || [];
  const [hook, ...rest] = words;
  if (!hook && !ad.picture?.summary && !ad.picture?.image_url) return null;
  return (
    <div className="rounded border border-silver/40 bg-sand/40 p-2.5">
      {/* Where the picture comes from is a caption on the block, not a line of its own:
          "a new image" told the owner nothing worth a row to itself. */}
      <p className="text-[11px] uppercase tracking-[0.06em] text-slate">
        On the image
        {ad.picture?.text && <span className="normal-case tracking-normal"> &middot; {ad.picture.text}</span>}
      </p>
      {ad.picture?.image_url && (
        <div className="mt-1.5">
          <Picture url={ad.picture.image_url} label={`the image for ${label}`} />
        </div>
      )}
      {/* The hook, set as the thing it is: the line that stops the scroll, and the largest
          type in the frame it is about to be drawn into. */}
      {hook && <p className="mt-1 text-[14px] font-semibold leading-snug text-ink">&ldquo;{hook}&rdquo;</p>}
      {/* What the picture will be, in words the owner can read. */}
      {ad.picture?.summary && <p className="mt-1 text-[12px] leading-relaxed text-slate">{ad.picture.summary}</p>}
      {/**
       * ⚠️ STILL SHOWN, BECAUSE THEY ARE CLAIMS. What a comparison table says about a
       * competitor is something the business would have to stand behind, and these were
       * readable only by opening the prompt until 2026-09-22. One wrapped line rather than
       * one line each: they are quoted fragments, so they read as a list of labels and not
       * as the run-on sentence that labelled rows were introduced to fix.
       */}
      {rest.length > 0 && (
        <p className="mt-1.5 text-[12px] leading-relaxed text-slate">
          <span className="text-[11px] uppercase tracking-[0.06em]">Also in frame </span>
          {rest.map((line) => `\u201c${line}\u201d`).join(" \u00b7 ")}
        </p>
      )}
      <div className="mt-2"><Prompt text={ad.picture?.image_prompt} /></div>
    </div>
  );
}

function AdBrief({ ad }) {
  return (
    <div className="border-l-2 border-plum/25 pl-3.5">
      <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate">{ad.label}</p>
      <div className="mt-1.5"><OnTheImage ad={ad} label={ad.label} /></div>
      {/* The written half: what Meta receives, in the order it renders it. Three rows now
          rather than five, so the label gutter costs a third of what it did. */}
      <dl className="mt-2 space-y-1.5">
        <Field name="Primary">{ad.primary_text}</Field>
        <Field name="Headline">{ad.headline}</Field>
        <Field name="Description">{ad.description}</Field>
      </dl>
    </div>
  );
}

export default function AdBriefs({ title, angles = [] }) {
  if (!angles.length) return null;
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
            <div className="mt-2.5 space-y-3">
              {(angle.ads || []).map((ad) => <AdBrief key={ad.label} ad={ad} />)}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
