"use client";

import { useEffect, useState } from "react";

const SECTIONS = [
  { id: "overview", label: "Overview" },
  { id: "strategy", label: "Strategy" },
  { id: "projections", label: "Projections" },
  { id: "monitoring", label: "Monitoring" },
  { id: "advanced", label: "Advanced" },
];

export default function TableOfContents() {
  const [active, setActive] = useState("overview");

  useEffect(() => {
    // Highlight whichever section is currently in the upper-third of the
    // viewport. The asymmetric rootMargin (-30% top, -60% bottom) creates
    // a narrow "active band" so only one section reads as current at a time.
    const observers = [];
    for (const { id } of SECTIONS) {
      const el = document.getElementById(id);
      if (!el) continue;
      const observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) setActive(id);
          });
        },
        { rootMargin: "-30% 0px -60% 0px" }
      );
      observer.observe(el);
      observers.push(observer);
    }
    return () => observers.forEach((o) => o.disconnect());
  }, []);

  function scrollTo(e, id) {
    e.preventDefault();
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <nav
      aria-label="Table of contents"
      className="fixed left-6 top-20 z-30 hidden xl:block"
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
