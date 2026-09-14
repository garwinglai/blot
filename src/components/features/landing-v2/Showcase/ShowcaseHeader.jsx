"use client";

import { SHOWCASE_HEADER } from "@/content/showcase";

/**
 * The section title, and nothing else.
 *
 * ⚠️ The tabs are the section's only row of pills. A second pill-shaped row here
 * reads as more tabs, so anything added above them must be plain text at a
 * different weight.
 */
export default function ShowcaseHeader() {
  return (
    <h2 className="mb-6 text-center text-[26px] font-bold leading-tight tracking-tight text-ink md:mb-8 md:text-4xl">
      {/* `title` is a list of authored lines. Each is its own block on a phone
          and they flow into one line from md. */}
      {SHOWCASE_HEADER.title.map((line, i) => (
        <span key={line} className="block md:inline">
          {line}
          {i < SHOWCASE_HEADER.title.length - 1 ? " " : ""}
        </span>
      ))}
    </h2>
  );
}
