"use client";

import { useState } from "react";
import { ArrowsPointingInIcon, ArrowsPointingOutIcon } from "@heroicons/react/16/solid";

/**
 * One of the owner's pictures, as the chat shows it back to them, in its own shape (owner call
 * 2026-09-30: never cropped to a square). A tap enlarges it in place and a second tap shrinks it
 * back. Hovering shows which one a tap will do, in the corner. A video shows its first frame rather than a broken image. Nothing when there is no url.
 */
export default function Thumb({ url, name = null, video = false, width = "w-36", enlarged = "w-[26rem]" }) {
  const [open, setOpen] = useState(false);
  if (!url) return null;
  const isVideo = video || /\.(mp4|mov|webm)(\?|$)/i.test(url);
  const label = name || (isVideo ? "Your video" : "Your picture");
  const media = "block h-auto w-full rounded-md border border-hairline object-contain";
  return (
    <button
      type="button"
      onClick={() => setOpen((v) => !v)}
      aria-expanded={open}
      aria-label={`${open ? "Shrink" : "Enlarge"} ${label}`}
      className={`group relative ${open ? enlarged : width} max-w-full shrink-0 transition-[width] duration-200 ease-out motion-reduce:transition-none ${open ? "cursor-zoom-out" : "cursor-zoom-in"} rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum/40`}
    >
      {isVideo
        ? <video src={url} className={media} muted playsInline preload="metadata" aria-hidden="true" />
        : <img src={url} alt="" className={media} loading="lazy" draggable={false} />}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute right-1.5 top-1.5 grid h-6 w-6 place-items-center rounded-md bg-black/55 text-white opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"
      >
        {open ? <ArrowsPointingInIcon className="h-3.5 w-3.5" /> : <ArrowsPointingOutIcon className="h-3.5 w-3.5" />}
      </span>
    </button>
  );
}
