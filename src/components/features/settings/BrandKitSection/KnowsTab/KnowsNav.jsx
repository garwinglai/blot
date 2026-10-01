"use client";

import { useEffect, useState } from "react";
import { FACT_GROUPS, sectionId } from "./factKinds";

/**
 * The jump list for Business Context. A side rail once the panel is wide enough to spare the
 * width (container query, not viewport), a row of chips above the sections when it is not.
 * Active follows the scroll, so the rail always says where the reader is.
 */
export default function KnowsNav({ counts }) {
  const [active, setActive] = useState(FACT_GROUPS[0].kind);

  useEffect(() => {
    const els = FACT_GROUPS.map((g) => document.getElementById(sectionId(g.kind))).filter(Boolean);
    // The band near the top of the visible area decides, so the section being read wins
    // over the one merely peeking in at the bottom.
    const io = new IntersectionObserver(
      (entries) => {
        const hit = entries.find((e) => e.isIntersecting);
        if (hit) setActive(hit.target.id.replace("knows-", ""));
      },
      { rootMargin: "0px 0px -70% 0px" },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  const go = (kind) => {
    setActive(kind);
    document.getElementById(sectionId(kind))?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <nav
      aria-label="Business Context sections"
      className="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] @min-[600px]:flex-col @min-[600px]:gap-0.5 @min-[600px]:w-28 @min-[600px]:shrink-0 @min-[600px]:sticky @min-[600px]:top-4 @min-[600px]:self-start @min-[600px]:overflow-visible"
    >
      {FACT_GROUPS.map((g) => {
        const on = g.kind === active;
        return (
          <button
            key={g.kind}
            type="button"
            onClick={() => go(g.kind)}
            aria-current={on ? "true" : undefined}
            className={`flex items-center justify-between gap-2 shrink-0 whitespace-nowrap rounded-md px-2.5 py-1 text-[13px] transition-colors border @min-[600px]:border-0 ${
              on ? "bg-plum/10 text-plum border-plum/30" : "text-ink/70 hover:text-ink hover:bg-slate/5 border-silver/40"
            }`}
          >
            {g.title}
            <span className={`text-xs tabular-nums ${on ? "text-plum/80" : "text-slate"}`}>{counts[g.kind] || 0}</span>
          </button>
        );
      })}
    </nav>
  );
}
