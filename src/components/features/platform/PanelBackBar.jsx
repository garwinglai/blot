"use client";

import { ArrowLeftIcon, ArrowRightIcon } from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";

const PANEL_LABELS = {
  campaigns: "Campaigns",
  assets: "Creatives",
  research: "Competitor ads",
  products: "Products",
  brandkit: "Brand",
  settings: "Settings",
  docs: "Guides",
};

const labelFor = (entry) => PANEL_LABELS[entry?.panel] || "the previous panel";

/**
 * The "Prev panel" / "Next panel" controls, in a strip at the top of the panel.
 *
 * Every panel open goes through openPanel, so a chat card sending the user to
 * Products, Research, or Settings stacks a step the same way a sidebar click
 * does — wherever they were sent from, they can walk back, and walk it again.
 *
 * Each stays for as long as its own stack has somewhere to go. Forward only
 * appears once the user has actually stepped back, and a fresh navigation clears
 * it, so it never offers a branch that's no longer reachable.
 *
 * Its row lives INSIDE the panel now (ContextPanel), not in a gutter above it —
 * the panel is flush and full height, so there is no gutter left. The row still
 * collapses with this (empty:hidden), so panel content starts at the top edge
 * whenever there is nothing to show.
 */
export default function PanelBackBar() {
  const { activePanel, previousPanel, nextPanel, goBack, goForward } = useWorkspace();

  if (!activePanel || (!previousPanel && !nextPanel)) return null;

  return (
    <div className="flex items-center gap-0.5">
      {previousPanel && (
        <button
          type="button"
          onClick={goBack}
          className="flex items-center gap-1 px-1 py-0.5 rounded-md text-[11px] text-slate hover:text-ink hover:bg-slate/10 transition-colors"
          aria-label={`Previous panel, back to ${labelFor(previousPanel)}`}
        >
          <ArrowLeftIcon className="w-3 h-3" />
          Prev panel
        </button>
      )}
      {nextPanel && (
        <button
          type="button"
          onClick={goForward}
          className="flex items-center gap-1 px-1 py-0.5 rounded-md text-[11px] text-slate hover:text-ink hover:bg-slate/10 transition-colors"
          aria-label={`Next panel, on to ${labelFor(nextPanel)}`}
        >
          Next panel
          <ArrowRightIcon className="w-3 h-3" />
        </button>
      )}
    </div>
  );
}
