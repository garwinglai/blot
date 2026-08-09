"use client";

import { useEffect, useRef, useState } from "react";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { SearchInput } from "@/components/ui";
import { DocsNav, GuideToc, DocsSearchResults } from "@/components/features/documentation";
import { GUIDES, guideBySlug } from "@/components/features/documentation";

// Guides live as a panel on the single home surface (the /documentation route is
// a redirect shim). The open guide rides in panel data (?panel=docs&tab=analyze),
// and an optional &section= scrolls to one section inside it, which is how
// guides cross-link to each other.
export default function DocsPanel() {
  const { panelData, openPanel } = useWorkspace();
  // Search lives in panel state, not the URL: it is a way to get somewhere, not
  // a place, so a shared link should carry the guide you landed on.
  const [query, setQuery] = useState("");
  const searching = query.trim().length > 0;

  const openGuide = (slug, section) => {
    openPanel("docs", section ? { tab: slug, section } : { tab: slug });
    setQuery("");
  };

  const active = guideBySlug(panelData.tab) || GUIDES[0];
  const ActiveGuide = active.Component;
  const section = panelData.section;

  // Land at the top of a newly opened guide, or on the linked section. Runs
  // after paint so the target exists; the rAF also lets the guide's images
  // reserve their space first, which otherwise shifts the target mid-scroll.
  const bodyRef = useRef(null);
  useEffect(() => {
    const body = bodyRef.current;
    if (!body) return undefined;
    const raf = window.requestAnimationFrame(() => {
      if (!section) {
        body.scrollTop = 0;
        return;
      }
      const el = body.querySelector(`#${CSS.escape(section)}`);
      if (el) el.scrollIntoView({ block: "start" });
      else body.scrollTop = 0;
    });
    return () => window.cancelAnimationFrame(raf);
  }, [active.slug, section]);

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Search sits under the title rather than beside it: the close button
          owns the top right corner, and a half-width input reads as an
          afterthought next to the heading. */}
      <div className="shrink-0 px-4 py-3 border-b border-slate/15">
        <h2 className="text-lg font-semibold text-ink pr-8">Guides</h2>
        <div className="mt-2.5" onKeyDown={(e) => e.key === "Escape" && setQuery("")}>
          <SearchInput
            size="sm"
            value={query}
            onChange={setQuery}
            placeholder="Search guides"
          />
        </div>
      </div>

      <div className="flex-1 min-h-0 flex">
        {/* The nav stays put while searching, so leaving the results is one
            click and the reader never loses their place in the list. */}
        <DocsNav activeSlug={searching ? null : active.slug} onSelect={openGuide} />
        {searching ? (
          <div className="flex-1 min-w-0 overflow-y-auto">
            <DocsSearchResults query={query.trim()} onSelect={openGuide} />
          </div>
        ) : (
          <div ref={bodyRef} className="@container flex-1 min-w-0 overflow-y-auto">
            <div className="flex px-5 py-5 gap-2">
              <div className="flex-1 min-w-0">
                <ActiveGuide />
              </div>
              <GuideToc slug={active.slug} scrollRef={bodyRef} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
