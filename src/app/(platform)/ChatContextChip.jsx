"use client";

import { useMemo } from "react";
import { ChatBubbleLeftIcon } from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useCampaigns } from "@/hooks/campaign/useCampaigns";
import { chatScopeLabel } from "@/lib/workspace/panelScope";

export default function ChatContextChip() {
  const { chatScope, activePanel } = useWorkspace();
  const { campaigns } = useCampaigns();

  // Label comes from the shared panel-scope registry so the chip and the server context never
  // disagree. Campaign names prefer the one carried in on click (covers external Meta / synthetic
  // campaigns not in the list) and fall back to the campaigns list, then the detail-page backfill.
  const label = useMemo(() => {
    const entity = chatScopeLabel(chatScope, campaigns);
    return entity ? `Chatting with: ${entity}` : null;
  }, [chatScope, campaigns]);

  if (!label || !activePanel) return null;

  return (
    <div className="inline-flex w-max items-center gap-1.5 px-2.5 py-1 rounded-full bg-sand border border-slate/15 shadow-[0_2px_8px_-2px_rgba(15,23,42,0.15)] text-[11px] text-ink/75">
      <ChatBubbleLeftIcon className="w-3 h-3 shrink-0 text-ink/60" />
      <span className="whitespace-nowrap">{label}</span>
    </div>
  );
}
