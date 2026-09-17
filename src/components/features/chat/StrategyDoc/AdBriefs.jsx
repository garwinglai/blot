"use client";

import { useState } from "react";
import { ArrowsPointingInIcon, ArrowsPointingOutIcon } from "@heroicons/react/16/solid";
import SectionLabel from "./SectionLabel";

/**
 * Every ad, grouped by angle: the hook first because it is what stops the scroll, then
 * the copy as it will run, then the headline, offer and which picture it uses.
 *
 * A left rule holds each ad together instead of a card, so four ads read as four
 * paragraphs of a brief rather than four boxes.
 */

/**
 * The ad's own picture, at the shape it will run in: height fixed, width from the image,
 * so a square, a 4:5 and a story each keep their own frame rather than being cropped to a
 * square. Big enough to recognise the ad, and it opens to a readable size in place, the
 * same toggle the generated-image cards use.
 */
function Picture({ url, label }) {
  const [open, setOpen] = useState(false);
  // One object either way: the thumbnail becomes the picture, and the picture closes it.
  const toggle = (
    <button
      type="button"
      onClick={() => setOpen((v) => !v)}
      aria-label={open ? `Shrink ${label}` : `Enlarge ${label}`}
      className={`group relative block w-fit shrink-0 overflow-hidden rounded border border-silver/40 ${open ? "cursor-zoom-out" : "cursor-zoom-in"}`}
    >
      <img src={url} alt={open ? label : ""} className={`w-auto max-w-full ${open ? "max-h-96" : "h-24"}`} loading="lazy" />
      {/* The glyph is the affordance: nothing else says a 36px thumbnail can be opened. */}
      <span
        aria-hidden="true"
        className={`absolute flex items-center justify-center bg-coal/45 text-cream opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 ${open ? "right-2 top-2 rounded-md p-1.5" : "inset-0"}`}
      >
        {open ? <ArrowsPointingInIcon className="h-3.5 w-3.5" /> : <ArrowsPointingOutIcon className="h-3.5 w-3.5" />}
      </span>
    </button>
  );
  // Open, it takes a line of its own; closed, it sits in the line of detail with the rest.
  return open ? <div className="w-full">{toggle}</div> : toggle;
}

function AdBrief({ ad }) {
  return (
    <div className="border-l-2 border-plum/25 pl-3.5">
      <p className="text-[13px] font-semibold leading-snug text-ink">
        <span className="text-slate">{ad.label} · </span>{ad.hook}
      </p>
      <p className="mt-1 text-[13px] leading-relaxed text-ink/85">{ad.primary_text}</p>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] leading-relaxed text-slate">
        {ad.picture?.image_url && <Picture url={ad.picture.image_url} label={`the image for ${ad.label}`} />}
        <span>Headline: {ad.headline}</span>
        {ad.offer && <span>· Offer: {ad.offer}</span>}
        {ad.picture?.text && <span>· Image: {ad.picture.text}</span>}
      </div>
    </div>
  );
}

export default function AdBriefs({ title, angles = [] }) {
  if (!angles.length) return null;
  return (
    <section className="my-3">
      <SectionLabel text={title} />
      <div className="mt-2.5 space-y-3.5">
        {angles.map((angle, n) => (
          <div key={`${angle.name}-${n}`} className="space-y-2.5">
            <div className="text-[12px] text-slate">
              Angle {n + 1} · <span className="font-semibold text-ink">{angle.name}</span>
            </div>
            {(angle.ads || []).map((ad) => <AdBrief key={ad.label} ad={ad} />)}
          </div>
        ))}
      </div>
    </section>
  );
}
