"use client";

import { searchGuides } from "../guides/searchIndex";
import { emphasizeKeys } from "./Key";

// Search results take over the guide pane while there is a query. They land on
// the section that matched, not the top of the guide, so a hit halfway down a
// long page is one click away rather than a scroll hunt.
export default function DocsSearchResults({ query, onSelect }) {
  const results = searchGuides(query);

  if (!results.length) {
    return (
      <div className="px-5 py-5">
        <p className="text-[14px] text-ink/70 leading-relaxed">
          No guide mentions “{query}”.
        </p>
        <p className="text-[13px] text-slate mt-1.5 leading-relaxed">
          Try a plainer word: credits, budget, Meta, images.
        </p>
      </div>
    );
  }

  return (
    <div className="px-5 py-4">
      <div className="text-[10px] font-medium uppercase tracking-wide text-slate/55 mb-2">
        {results.length} {results.length === 1 ? "result" : "results"}
      </div>
      <div className="max-w-xl">
        {results.map((r) => (
          <button
            key={`${r.slug}-${r.section || "top"}`}
            type="button"
            onClick={() => onSelect(r.slug, r.section)}
            className="block w-full text-left px-3 py-2.5 -mx-3 rounded-lg hover:bg-slate/5 transition-colors"
          >
            {/* Guide name first and small: it is the context for the heading
                under it, not the thing being offered. */}
            <div className="text-[11px] text-slate mb-0.5">{emphasizeKeys(r.nav)}</div>
            <div className="text-[14px] font-medium text-ink leading-snug">
              {emphasizeKeys(r.title || r.nav)}
            </div>
            {r.snippet && (
              <p className="text-[13px] text-ink/70 leading-relaxed mt-1 line-clamp-2">
                {r.snippet.before}
                <mark className="bg-apricot/40 text-ink rounded-[2px]">{r.snippet.match}</mark>
                {r.snippet.after}
              </p>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}
