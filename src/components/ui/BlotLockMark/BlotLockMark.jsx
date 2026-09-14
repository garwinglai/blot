"use client";

import Image from "next/image";
import { LockClosedIcon } from "@heroicons/react/24/solid";

/**
 * The Blot mark with a lock on its corner: "this part of Blot is not open yet".
 *
 * One mark, shared by the composer lock and the rail lock, so the two overlays
 * read as one gate rather than two unrelated failures.
 *
 * ⚠️ Both logos render and CSS picks one. The `.dark` class is set pre-paint by
 * the layout's theme script, so branching in JS would flash the wrong mark on
 * load. Same trick as RailLogo.
 *
 * ⚠️ `onDark` is for a surface that is dark in both themes (the composer
 * overlay, `bg-coal/80`). Following the theme there would put the black mark on
 * a near-black panel in light mode. The rail lock (`bg-sand/80`) does follow the
 * theme, so it passes no `onDark`.
 */
export default function BlotLockMark({ size = 22, onDark = false }) {
  // The badge scales with the mark so this reads the same at 22px in a composer
  // and at 40px over the nav.
  const badge = Math.max(14, Math.round(size * 0.62));
  const box = Math.round(size * 1.3);
  const imgProps = {
    alt: "",
    width: size,
    height: size,
    style: { height: size, width: size },
    unoptimized: true,
  };

  return (
    <span
      className="relative grid shrink-0 place-items-center"
      style={{ height: box, width: box }}
      aria-hidden="true"
    >
      {!onDark && (
        <Image
          {...imgProps}
          src="/logo/primary.svg"
          className="logo-light col-start-1 row-start-1 object-contain opacity-70"
        />
      )}
      <Image
        {...imgProps}
        src="/logo/primary_white.svg"
        className={`col-start-1 row-start-1 object-contain opacity-70 ${onDark ? "" : "logo-dark"}`}
      />
      <span
        className="absolute -bottom-0.5 -right-0.5 grid place-items-center rounded-full bg-plum"
        style={{ height: badge, width: badge }}
      >
        <LockClosedIcon className="text-on-plum" style={{ height: badge * 0.55, width: badge * 0.55 }} />
      </span>
    </span>
  );
}
