"use client";

import { MagnifyingGlassIcon } from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";

/**
 * Inline card rendered below an assistant message when the model called
 * research_competitor_ads. Click → opens the Research panel on its Ad Library
 * tab, pre-loaded with the returned ads.
 *
 * Talks to WorkspaceContext directly instead of taking an onOpen handler
 * via props — every other surface that opens a panel does the same, and
 * skipping the prop-drill keeps PersistentChatPanel/ActiveView/ChatHistory
 * unchanged.
 *
 * Renders nothing when no ads were returned. The LLM's prose already covers
 * the empty case; a disabled button on top of that is noise.
 */
export default function OpenResearchPanelCard({ research }) {
  const { openPanel } = useWorkspace();

  if (!research || !Array.isArray(research.ads) || research.ads.length === 0) {
    return null;
  }

  const count = research.ads.length;
  const term = research.search_term ? `"${research.search_term}"` : "your search";
  const label = `View ${count} competitor ${count === 1 ? "ad" : "ads"} for ${term}`;

  const handleClick = () => {
    openPanel("research", {
      // ⚠️ NAME THE TAB. These are keyword ads, so they belong on the Ad Library
      // tab, and saying so is what keeps this card correct when the panel's
      // default tab moves to Blot's Research.
      tab: "library",
      searchTerm: research.search_term,
      ads: research.ads,
      country: research.country,
      cursor: research.cursor,
      // The media type this page was pulled under. The panel keys its cursor by
      // it, so "Load more" continues this search instead of restarting it.
      mediaType: research.media_type || "ALL",
      fetchedAt: research.fetched_at,
    });
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      className="mt-3 inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-plum/40 bg-plum/10 text-sm font-medium text-plum hover:bg-plum/15 active:bg-plum/20 transition-colors dark:border-plum/60 dark:bg-plum/30 dark:text-cream"
    >
      <MagnifyingGlassIcon className="w-4 h-4 text-plum dark:text-cream" />
      {label}
    </button>
  );
}
