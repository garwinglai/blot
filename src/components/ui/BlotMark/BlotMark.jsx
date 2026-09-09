"use client";

import Image from "next/image";

/**
 * The Blot mark, on its own.
 *
 * ⚠️ THIS EXISTS BECAUSE BlotLockMark WAS BEING USED AS A LOGO. That component is
 * the mark WITH A PADLOCK on its corner and it means one specific thing — "this part
 * of Blot is not open to you yet" — so reaching for it as a brand mark puts a lock
 * on Blot's face in places nothing is locked. Seen live in the Creative Studio's
 * prompt field and its empty state, where the padlock read as a disabled feature.
 *
 * ⚠️ BOTH LOGOS RENDER AND CSS PICKS ONE. The `.dark` class is set pre-paint by the
 * layout's theme script, so `.logo-light` / `.logo-dark` resolve before the first
 * frame. Branching in JS would flash the wrong mark on load. Same trick as
 * BlotLockMark and RailLogo — this is deliberately the same mechanism, minus the
 * badge.
 */
export default function BlotMark({ size = 16, className = "" }) {
  // ⚠️ `alt` IS REPEATED ON EACH IMAGE, not just in the spread. jsx-a11y reads the
  // JSX statically and cannot see props arriving via {...imgProps}, so spreading it
  // alone trips alt-text on a component that is correctly decorative.
  const imgProps = { width: size, height: size, priority: false };

  return (
    <span
      className={`relative grid shrink-0 place-items-center ${className}`}
      style={{ height: size, width: size }}
      aria-hidden="true"
    >
      <Image
        {...imgProps}
        alt=""
        src="/logo/primary.svg"
        className="logo-light col-start-1 row-start-1 object-contain"
      />
      <Image
        {...imgProps}
        alt=""
        src="/logo/primary_white.svg"
        className="logo-dark col-start-1 row-start-1 object-contain"
      />
    </span>
  );
}
