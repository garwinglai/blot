"use client";

import { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ArrowsPointingInIcon, ArrowsPointingOutIcon, PlayIcon } from "@heroicons/react/16/solid";

/** Shut, and open: the picture's height, with its width always left to the image. */
const SHUT_PX = 192;
const OPEN_PX = 384;

const isVideoUrl = (url) => /\.(mp4|mov|webm)(\?|$)/i.test(url || "");

/**
 * One picture in the chat, at the shape it was made in: height set, width from
 * the image, so a square, a 4:5 and a story each keep their own frame rather
 * than being cropped to a square. Big enough to recognise at a glance, and it
 * opens to a readable size in place — the same toggle the ad briefs and the
 * generated-image cards use.
 *
 * ⚠️ BOTH SIDES OF THE CHAT USE THIS. The owner's own attachments above their
 * bubble, and the `![thumb:…]` pictures Blot shows back when it asks what to do
 * with one of their ads. Those were a 48px square crop until 2026-09-21 — a
 * favicon of the thing the owner was being asked to make a decision about. One
 * component means one size and one animation wherever a picture appears, so a
 * change here is a change everywhere rather than a second look to keep in sync.
 *
 * ⚠️ THE HEIGHT IS WHAT ANIMATES, NOT A TRANSFORM. A scaled-up thumbnail would
 * leave the frame around it at its final size from the first frame, and the
 * glyph stretched with it. Growing the real height reflows every frame, so the
 * border hugs the picture the whole way.
 *
 * ⚠️ THE GLYPH SITS IN THE CORNER, NOT ACROSS THE PICTURE. A full-bleed hover
 * scrim is what a 36px thumbnail needs to look openable; at 96px it only hides
 * the picture, and it would land on top of the number badge and the play mark.
 */
export default function UserMessageImage({ url, label, badge = null }) {
  const [open, setOpen] = useState(false);
  const reduceMotion = useReducedMotion();
  const isVideo = isVideoUrl(url);
  // The same object growing, so the eye keeps hold of what it clicked. Reduced
  // motion gets the end state, which is the whole point of the click.
  const grow = { duration: reduceMotion ? 0 : 0.24, ease: [0.22, 0.61, 0.36, 1] };
  const Media = isVideo ? motion.video : motion.img;

  return (
    <button
      type="button"
      onClick={() => setOpen((v) => !v)}
      aria-label={`${open ? "Shrink" : "Enlarge"} ${label}`}
      className={`group relative block w-fit shrink-0 overflow-hidden rounded-lg ring-1 ring-ink/10 ${
        open ? "cursor-zoom-out" : "cursor-zoom-in"
      }`}
    >
      <Media
        src={url}
        {...(isVideo
          ? { preload: "metadata", muted: true, playsInline: true }
          : { alt: "", loading: "lazy" })}
        initial={false}
        animate={{ maxHeight: open ? OPEN_PX : SHUT_PX }}
        transition={grow}
        className="block h-auto w-auto max-w-full"
      />

      {/* The one signal that this attachment is a video, not a still. */}
      {isVideo && (
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-coal/70">
            <PlayIcon className="h-3 w-3 translate-x-[0.5px] text-cream" />
          </span>
        </span>
      )}

      {/* The affordance: nothing else says a thumbnail can be opened. */}
      <span
        aria-hidden="true"
        className="absolute right-1.5 top-1.5 flex items-center justify-center rounded-md bg-coal/55 p-1 text-cream opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
      >
        {open ? <ArrowsPointingInIcon className="h-3.5 w-3.5" /> : <ArrowsPointingOutIcon className="h-3.5 w-3.5" />}
      </span>

      {badge != null && (
        <span className="pointer-events-none absolute bottom-0 left-0 rounded-tr-md bg-coal/75 px-1.5 py-px text-[10px] font-medium text-cream">
          {badge}
        </span>
      )}
    </button>
  );
}
