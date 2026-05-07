"use client";

import { XMarkIcon } from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import AudiencesSection from "@/components/features/settings/AudiencesSection/AudiencesSection";

/**
 * Audiences side panel.
 *
 * Wraps the same AudiencesSection used in Settings → Audiences so users can
 * manage audiences without leaving chat / intake. Opens via the intake step's
 * "Add audience" button and via any other "manage audiences" affordance.
 *
 * onSwitchTab is intentionally a no-op here — the section's only cross-tab
 * link ("Connect Shopify" → integrations tab) opens the Settings panel
 * separately when needed; from this panel the user can dismiss + open
 * Settings if they need integrations management.
 */
export default function AudiencesPanel() {
  const { closePanel, openPanel } = useWorkspace();

  return (
    <div className="flex flex-col h-full overflow-hidden p-3">
      <div className="flex items-center justify-end shrink-0 mb-2 px-1">
        <button
          type="button"
          onClick={closePanel}
          className="p-1 text-slate/60 hover:text-ink transition-colors rounded"
          aria-label="Close audiences panel"
        >
          <XMarkIcon className="w-4 h-4" />
        </button>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <AudiencesSection
          onSwitchTab={(tab) => openPanel("settings", { tab })}
        />
      </div>
    </div>
  );
}
