"use client";

import { useRef } from "react";
import { templateImageUrl } from "@/content/adTemplates";
import { templateRefPayload } from "./templateRef";

/**
 * One template in the grid.
 *
 * ⚠️ THE CARD NAMES THE SHOT, AND THAT LINE IS THE PRODUCT. A grid of nice
 * pictures tells an owner that Blot makes nice pictures. "Before and after",
 * "The work being done", "The claim, set large" tells them Blot CHOSE the shot —
 * which is the difference between an image generator and an art director, and
 * the difference the avatar is actually shopping for. Same argument the landing
 * gallery's captions make. Do not trade this line for more image.
 *
 * ⚠️ THE RATIO COMES FROM THE MANIFEST, NOT FROM THE DECODED IMAGE. Contrast
 * CompetitorAdCard, which has to measure naturalWidth because Meta's payload
 * carries no dimensions. Ours are generated, so the shape is known before the
 * bytes land — which means no placeholder square, no reflow as the column fills,
 * and no ref-callback dance to catch cached images.
 *
 * ⚠️ CLICK SENDS TO CHAT — IT DOES NOT SELECT. This used to toggle a checkmark,
 * which read as "gather several, then do something with them" and there was no
 * something. Matching CompetitorAdCard means one card, one action, and the
 * action happens immediately.
 */
export default function TemplateCard({ template, onCopy }) {
  // ⚠️ THE RECT COMES FROM THE MEDIA, NOT THE CARD. The flight is a picture of
  // the creative moving to the composer, so it has to start on the creative —
  // measuring the whole article would include the shot caption and the flyer
  // would start taller than the image it is showing.
  const mediaRef = useRef(null);
  const copy = () => onCopy(template, mediaRef.current?.getBoundingClientRect() || null);

  // Drag into chat attaches the same reference the click does — one payload
  // builder for both routes, the rule media.js states for research cards: two
  // builders drift, and the symptom is a click that attaches nothing while the
  // drag still works.
  const onDragStart = (e) => {
    e.dataTransfer.setData("application/json", JSON.stringify(templateRefPayload(template)));
    e.dataTransfer.setData("text/plain", template.shot || "template");
    e.dataTransfer.effectAllowed = "copy";
  };

  return (
    <article
      onClick={copy}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); copy(); }
      }}
      draggable
      onDragStart={onDragStart}
      role="button"
      tabIndex={0}
      aria-label={`Copy the ${template.shot} template for my product`}
      /* ⚠️ THE HOVER HAS TO READ AS "THIS DOES SOMETHING", NOT AS A HIGHLIGHT — the
         same finding CompetitorAdCard records. Nothing here changes the card's
         footprint: the lift is a transform and the ring is inset, so a wall of
         these cannot reflow the masonry on hover. */
      className="group relative mb-3 block w-full cursor-pointer break-inside-avoid overflow-hidden rounded-lg border border-slate/15 bg-raised text-left transition-all duration-150 hover:-translate-y-0.5 hover:border-plum/40 hover:shadow-lg hover:shadow-ink/10 focus:outline-none focus:ring-2 focus:ring-plum/40"
    >
      <div className="relative" ref={mediaRef}>
        <img
          src={templateImageUrl(template.id)}
          alt={template.alt}
          loading="lazy"
          draggable={false}
          className={`w-full ${template.aspect === "1:1" ? "aspect-square" : "aspect-[4/5]"} object-cover`}
        />
        {/* ⚠️ THE LABEL IS THE AFFORDANCE. A wall of finished ads gives no clue the
            ads are buttons, so the image itself has to say what its click does.
            Hidden from assistive tech because the article's aria-label already
            says it, and pointer-events-none keeps it from swallowing the click it
            advertises. */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 flex items-end justify-center bg-gradient-to-t from-ink/70 via-ink/10 to-transparent p-3 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus:opacity-100"
        >
          <span className="rounded-full bg-paper px-3 py-1.5 text-xs font-medium text-ink shadow-sm">
            Copy this template
          </span>
        </div>
      </div>
      {/* Plain sentence, not a badge. A badge reads as metadata to skim past; a
          line of type reads as the thing the picture is doing. */}
      <p className="px-2.5 py-2 text-[12px] leading-tight text-slate">{template.shot}</p>
    </article>
  );
}
