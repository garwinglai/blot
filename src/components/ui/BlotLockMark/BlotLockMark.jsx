"use client";

import Image from "next/image";
import { LockClosedIcon } from "@heroicons/react/24/solid";

/**
 * The Blot mark with a lock on its corner: "this part of Blot is not open yet".
 *
 * ⚠️ ONE MARK, TWO SURFACES, WHICH IS WHY IT IS A PRIMITIVE. The welcome
 * tutorial locks the composer and the whole left nav, and those two overlays have
 * to be recognisably the same statement — a padlock in one place and a Blot mark
 * in the other reads as two unrelated failures rather than one gate.
 *
 * ⚠️ BOTH LOGOS RENDER AND CSS PICKS ONE. The `.dark` class is set pre-paint by
 * the layout's theme script, so `.logo-light` / `.logo-dark` resolve before the
 * first frame. Branching in JS would flash the wrong mark on load. Same trick as
 * RailLogo.
 *
 * ⚠️ EXCEPT ON A SURFACE THAT IS DARK IN BOTH THEMES, WHICH IS WHAT `onDark` IS
 * FOR. The composer overlay is `bg-coal/80` whatever the theme, so following the
 * theme there puts the black mark on a near-black panel in light mode — invisible,
 * and the one time the owner most needs to see what is holding the box shut. The
 * rail lock is `bg-sand/80` and does follow the theme, which is why this is a prop
 * rather than a change to the mark itself.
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
