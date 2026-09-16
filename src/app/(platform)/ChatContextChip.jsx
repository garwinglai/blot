"use client";

import { useMemo } from "react";
import { ChatBubbleLeftIcon } from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useCampaigns } from "@/hooks/campaign/useCampaigns";
import { chatScopeLabel } from "@/lib/workspace/panelScope";

export default function ChatContextChip() {
  const { chatScope, activePanel } = useWorkspace();
  const { campaigns } = useCampaigns();

  // Tells the owner Blot can see the panel that is open, and names what is in it. Only an
  // open panel: never the chat's own work. Label comes from the shared panel-scope registry so
  // the chip and the server context never disagree. Campaign names prefer the one carried in on
  // click (covers external Meta / synthetic campaigns not in the list) and fall back to the
  // campaigns list, then the detail-page backfill.
  const label = useMemo(() => {
    const entity = chatScopeLabel(chatScope, campaigns);
    return entity ? `Blot sees: ${entity}` : null;
  }, [chatScope, campaigns]);

  if (!label || !activePanel) return null;

  return (
    // Sits in the gutter above the chat, not floating over messages — so no drop
    // shadow to lift it off the content, and sized to the gutter row. No border
    // either: the fill alone carries the pill, and an outline in a row this small
    // just reads as a second edge next to the panel's own.
    // ⚠️ bg-card, NOT bg-sand. The chat column is bg-sand now (it is the page
    // ground, see WorkspaceShell), so a sand fill here is the pill painted in the
    // colour of the thing behind it — invisible.
    <div className="inline-flex w-max max-w-full items-center gap-1.5 px-2 py-0.5 rounded-full bg-card text-[11px] text-ink/75">
      <ChatBubbleLeftIcon className="w-3 h-3 shrink-0 text-ink/60" />
      {/* min-w-0 so a long campaign name truncates inside the chip instead of
          stretching it past the column and knocking it off center. */}
      <span className="min-w-0 truncate">{label}</span>
    </div>
  );
}
