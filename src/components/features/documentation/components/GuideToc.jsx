"use client";

import { useEffect, useState } from "react";
import { emphasizeKeys } from "./Key";

/**
 * On-this-page list for the open guide. Derived from the rendered DOM rather
 * than a hand-kept array per guide: a section that exists always appears, and
 * one that gets cut can never leave a dead entry behind.
 *
 * Hidden on a narrow panel (container query, not viewport) since the reader
 * needs the prose width more than the shortcuts.
 */
export default function GuideToc({ slug, scrollRef }) {
  const [sections, setSections] = useState([]);

  useEffect(() => {
    const root = scrollRef.current;
    if (!root) return;
    const found = [...root.querySelectorAll("section[id]")].map((el) => ({
      id: el.id,
      label: el.dataset.title || el.id,
    }));
    setSections(found);
  }, [slug, scrollRef]);

  if (sections.length < 2) return null;

  return (
    // @xl = 576px of container, not viewport: the on-this-page rail only earns
    // its width once the prose still has a readable measure without it.
    //
    // self-start is what makes sticky work here. A flex child stretches to the
    // row's full height by default, which leaves it nothing to stick against;
    // shrinking it to its own content gives the scroll room to move past it.
    <nav className="hidden @xl:block w-36 shrink-0 pl-4 pt-5 sticky top-0 self-start max-h-full overflow-y-auto">
      <div className="text-[10px] font-medium uppercase tracking-wide text-slate/55 mb-1.5">
        On this page
      </div>
      {sections.map((s) => (
        <button
          key={s.id}
          type="button"
          onClick={() => {
            const el = scrollRef.current?.querySelector(`#${CSS.escape(s.id)}`);
            el?.scrollIntoView({ behavior: "smooth", block: "start" });
          }}
          className="block w-full text-left py-1 text-[12.5px] leading-snug text-ink/65 hover:text-ink transition-colors"
        >
          {emphasizeKeys(s.label)}
        </button>
      ))}
    </nav>
  );
}
