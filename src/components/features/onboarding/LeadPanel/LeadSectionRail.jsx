"use client";

import { useEffect, useState } from "react";

/**
 * The vertical section list down the left of the brand kit, like a file rail.
 *
 * ⚠️ IT SCROLLS, IT DOES NOT SWITCH. Tabs would hide two thirds of what Blot
 * just found behind a click, on the one screen whose entire job is showing a
 * stranger how much it learned about them in a minute. Everything stays on one
 * page and the rail is a way to jump, not a way to filter.
 *
 * ⚠️ THE ACTIVE ITEM FOLLOWS THE SCROLL, not just the last click. Someone who
 * scrolls past three sections and looks left needs the rail to agree with what
 * is on screen, or it stops being a map. IntersectionObserver rather than a
 * scroll handler: the browser does the maths off the main thread, and there is
 * no listener to throttle.
 */
export default function LeadSectionRail({ sections, containerRef }) {
  const [active, setActive] = useState(sections[0]?.id);

  useEffect(() => {
    const root = containerRef?.current;
    if (!root) return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        // The topmost section currently intersecting wins. Taking the "most
        // visible" instead makes the rail jump backwards when a long section
        // scrolls off the top while a short one is fully on screen.
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id);
      },
      // The band across the upper third: a section counts as "the one you are
      // reading" when its heading is near the top, not when it first peeks in
      // from the bottom.
      { root, rootMargin: "-10% 0px -70% 0px", threshold: 0 },
    );

    sections.forEach(({ id }) => {
      const el = root.querySelector(`#${id}`);
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, [sections, containerRef]);

  const jump = (id) => {
    const el = containerRef?.current?.querySelector(`#${id}`);
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
    setActive(id);
  };

  return (
    <nav aria-label="Sections" className="sticky top-0 shrink-0 py-1">
      <ul className="flex flex-col gap-0.5">
        {sections.map(({ id, label }) => (
          <li key={id}>
            <button
              type="button"
              onClick={() => jump(id)}
              aria-current={active === id ? "true" : undefined}
              className={`w-full rounded-md px-2.5 py-1.5 text-left text-[13px] transition-colors ${
                active === id
                  ? "bg-ink/8 font-medium text-ink"
                  : "text-slate hover:bg-ink/5 hover:text-ink"
              }`}
            >
              {label}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
