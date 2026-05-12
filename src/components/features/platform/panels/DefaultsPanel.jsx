"use client";

import { useWorkspace } from "@/contexts/WorkspaceContext";
import { DefaultsSection } from "@/components/features/settings/DefaultsSection";

/**
 * Defaults side panel.
 *
 * Wraps the same DefaultsSection used in Settings → Defaults so users can
 * view + edit account-level campaign defaults (audience, pixel, ad region,
 * brand kit) without leaving chat. Strategist deep-links into a specific
 * sub-section via panelData.section.
 */
export default function DefaultsPanel() {
  const { panelData, openPanel } = useWorkspace();
  const initialSection = panelData?.section || "audience";

  return (
    <div className="flex flex-col h-full overflow-hidden p-3">
      <div className="flex-1 min-h-0 overflow-y-auto">
        <DefaultsSection
          initialSection={initialSection}
          onSectionChange={(section) => openPanel("defaults", { section })}
          onSwitchTab={(tab) => openPanel("settings", { tab })}
        />
      </div>
    </div>
  );
}
