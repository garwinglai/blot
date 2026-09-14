"use client";

import Image from "next/image";

/**
 * The Blot mark, on its own.
 *
 * ⚠️ Use this for plain branding, not BlotLockMark. That component's padlock
 * means "this part of Blot is not open to you yet", so reaching for it as a
 * logo puts a lock on Blot's face somewhere nothing is locked.
 *
 * ⚠️ Both logos render and CSS picks one. The `.dark` class is set pre-paint by
 * the layout's theme script, so branching in JS would flash the wrong mark on
 * load. Same trick as BlotLockMark and RailLogo, minus the badge.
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
