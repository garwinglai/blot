"use client";

import { useWorkspace } from "@/contexts/WorkspaceContext";

const LINK = "text-ink underline decoration-slate/30 underline-offset-2 hover:decoration-ink transition-colors";

/**
 * Jump to another guide, optionally to one section inside it. Guides cross-
 * reference constantly (research → copy an ad, campaign → connect Meta), and a
 * reader should never have to hunt the left nav for the thing they were just
 * pointed at.
 */
export function GuideLink({ to, section, children }) {
  const { openPanel } = useWorkspace();
  return (
    <button
      type="button"
      onClick={() => openPanel("docs", section ? { tab: to, section } : { tab: to })}
      className={LINK}
    >
      {children}
    </button>
  );
}

/**
 * Open one of the workspace panels (products, assets, research, brandkit,
 * settings) so "add a product" is one click instead of an instruction to go
 * find it. Replaces the guides panel, which is what the reader wants: they are
 * done reading and want to do the thing.
 */
export function PanelLink({ panel, tab, children }) {
  const { openPanel } = useWorkspace();
  return (
    <button
      type="button"
      onClick={() => openPanel(panel, tab ? { tab } : undefined)}
      className={LINK}
    >
      {children}
    </button>
  );
}
