"use client";

import { useWorkspace } from "@/contexts/WorkspaceContext";
import { GUIDES } from "@/components/features/documentation";

// Docs lives as a panel on the single home surface (the /documentation route is
// now a redirect shim). The active guide rides in panel data
// (?panel=docs&tab=meta), so deep links and old bookmarks land on the right
// guide and switching guides keeps the URL in sync via WorkspaceContext.
//
// The guide list wraps instead of running as an underline tab strip: the panel
// is user-resizable and six full-sentence labels never fit one row at the
// narrow end.
export default function DocsPanel() {
  const { panelData, openPanel } = useWorkspace();

  const active = GUIDES.find((g) => g.slug === panelData.tab) ?? GUIDES[0];
  const ActiveGuide = active.Component;

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="shrink-0 px-4 pt-4 pb-3 border-b border-slate/15">
        <h2 className="text-lg font-semibold text-ink mb-3 pr-8">Docs</h2>
        <div className="flex flex-wrap gap-1.5">
          {GUIDES.map((g) => (
            <button
              key={g.slug}
              type="button"
              onClick={() => openPanel("docs", { tab: g.slug })}
              aria-current={active.slug === g.slug ? "page" : undefined}
              className={`px-2.5 py-1 rounded-md text-[12px] font-medium transition-colors ${
                active.slug === g.slug
                  ? "bg-ink text-paper"
                  : "bg-slate/10 text-slate hover:text-ink hover:bg-slate/15"
              }`}
            >
              {g.label}
            </button>
          ))}
        </div>
      </div>

      <div className="@container flex-1 min-h-0 overflow-y-auto px-4 py-5">
        <ActiveGuide />
      </div>
    </div>
  );
}
