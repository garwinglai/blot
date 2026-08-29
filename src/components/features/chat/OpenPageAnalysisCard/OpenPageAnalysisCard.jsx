"use client";

import { MagnifyingGlassCircleIcon } from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";

/**
 * The button under Blot's reply when the owner asked for a landing page to be analyzed.
 *
 * ⚠️ CHAT HANDS OVER THE JOB HERE RATHER THAN DOING IT. A full read is fourteen screenshots, a
 * speed measurement and a vision call, and in chat every bit of that arrives as a paragraph. The
 * panel is what the work was built for: a progress list while it runs, a Cancel that really stops
 * the spending, the page rendered beside its findings on both devices, each finding clickable to
 * the part of the page it is about. Chat's job is to get them there with the address already in
 * the box — and then to be where they ask about what it found, which the panel's chat scope makes
 * true (the open report rides into the prompt, so the answer comes from the read on screen).
 *
 * ⚠️ THE CAMPAIGN BUILD IS THE OTHER WAY ROUND AND STAYS THAT WAY. There, nobody asked for a page
 * read — they asked for a campaign — so Blot does it itself and reports back. This card is only for
 * the owner asking directly.
 *
 * Talks to WorkspaceContext directly rather than taking an onOpen prop, like OpenResearchPanelCard:
 * every other surface that opens a panel does the same, and skipping the prop-drill keeps
 * PersistentChatPanel / ActiveView / ChatHistory unchanged.
 */
export default function OpenPageAnalysisCard({ offer }) {
  const { openPanel, setLandingPrefill } = useWorkspace();

  if (!offer?.url) return null;

  const handleClick = () => {
    /**
     * ⚠️ THE ADDRESS GOES THROUGH CONTEXT, NOT panelData. A panelData key the URL never carries is
     * wiped a tick after openPanel, when the restore effect rebuilds panelData from the query
     * string. Set BEFORE opening so the form has it whether it mounts now or was already up.
     */
    setLandingPrefill(offer.url);
    // No auditId: this opens the start screen, which is where analyzing begins. Passing one would
    // reopen an old report instead.
    openPanel("landing", {});
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      className="mt-3 inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-plum/40 bg-plum/10 text-sm font-medium text-plum hover:bg-plum/15 active:bg-plum/20 transition-colors dark:border-plum/60 dark:bg-plum/30 dark:text-cream"
    >
      <MagnifyingGlassCircleIcon className="w-4 h-4 shrink-0 text-plum dark:text-cream" />
      {/* The host, not the whole address. A product URL runs to eighty characters and would wrap
          the button onto three lines to tell them something they already know. */}
      <span className="truncate max-w-[22rem]">Analyze {hostOf(offer.url)}</span>
    </button>
  );
}

/** Just the domain, without the scheme or a www that tells the owner nothing. */
function hostOf(url) {
  try {
    return new URL(url).host.replace(/^www\./i, "");
  } catch {
    return String(url).replace(/^https?:\/\//i, "").replace(/^www\./i, "").split("/")[0];
  }
}
