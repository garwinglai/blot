"use client";

import { useRef } from "react";
import { templateImageUrl } from "@/content/adTemplates";
import { templateRefPayload } from "./templateRef";

/**
 * One template in the grid. A click sends it to chat, like CompetitorAdCard.
 *
 * The caption names the shot ("Before and after"), which shows Blot chose the
 * shot. Do not trade that line for more image.
 *
 * The ratio comes from the manifest, not the decoded image. Unlike
 * CompetitorAdCard, the shape is known before the bytes land, so the masonry
 * never reflows.
 */
export default function TemplateCard({ template, onCopy }) {
  // Measure the media, not the card, so the flight excludes the shot caption.
  const mediaRef = useRef(null);
  const copy = () => onCopy(template, mediaRef.current?.getBoundingClientRect() || null);

  // Drag uses the same payload builder as the click, so the two cannot drift.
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
      /* The hover lift is a transform and the ring is inset, so hovering never
         changes the footprint or reflows the masonry. */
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
        {/* The label is the only cue that the card is a button. aria-hidden because
            the article's aria-label says it, and pointer-events-none so it does
            not swallow the click. */}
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
