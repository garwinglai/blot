"use client";

import { useEffect, useState } from "react";

const SECTIONS = [
  { id: "overview", label: "Overview" },
  { id: "strategy", label: "Strategy" },
  { id: "projections", label: "Projections" },
  { id: "monitoring", label: "Monitoring" },
  { id: "advanced", label: "Advanced" },
];

// Production TOC. Sticky inside the scroll container's left margin. Hidden
// when the plan-brief panel is too narrow to host it without overlapping
// the centered content column.
export default function TableOfContents({ scrollContainerRef }) {
  const [active, setActive] = useState("overview");

  useEffect(() => {
    const root = scrollContainerRef?.current ?? null;
    if (!root) return;

    // Scroll-position based detection. IntersectionObserver fails for short
    // sections at the bottom (e.g. Advanced when collapsed) because the
    // section never enters the "active band" — it's already past it. Walking
    // sections by their top position and force-flipping to the last section
    // when the user has scrolled to the bottom handles both cases.
    function updateActive() {
      const threshold = root.getBoundingClientRect().top + 100;
      let next = SECTIONS[0].id;
      for (const { id } of SECTIONS) {
        const el = document.getElementById(id);
        if (!el) continue;
        const top = el.getBoundingClientRect().top;
        if (top <= threshold) next = id;
        else break;
      }
      const atBottom = root.scrollTop + root.clientHeight >= root.scrollHeight - 4;
      if (atBottom) next = SECTIONS[SECTIONS.length - 1].id;
      setActive(next);
    }

    updateActive();
    root.addEventListener("scroll", updateActive, { passive: true });
    window.addEventListener("resize", updateActive);
    return () => {
      root.removeEventListener("scroll", updateActive);
      window.removeEventListener("resize", updateActive);
    };
  }, [scrollContainerRef]);

  function scrollTo(e, id) {
    e.preventDefault();
    const el = document.getElementById(id);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <nav
      aria-label="Table of contents"
      className="sticky top-10 self-start hidden xl:block shrink-0 whitespace-nowrap"
    >
      <p className="text-[10px] uppercase tracking-wide text-slate mb-2">On this page</p>
      <ul className="space-y-0.5">
        {SECTIONS.map(({ id, label }) => (
          <li key={id}>
            <a
              href={`#${id}`}
              onClick={(e) => scrollTo(e, id)}
              className={`block text-[12px] py-1 pl-3 border-l-2 transition-colors ${
                active === id
                  ? "border-plum text-plum"
                  : "border-transparent text-slate/70 hover:text-ink hover:border-slate/30"
              }`}
            >
              {label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
