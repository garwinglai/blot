"use client";

import { useState } from "react";
import Timeline from "./Timeline";
import V5Timeline from "./v5/V5Timeline";
import JournalHint from "./JournalHint";
import NotificationSettingsModal from "./NotificationSettingsModal";

// v4 path renders the legacy hardcoded Timeline. v5 plans render
// V5Timeline backed by live plan_checkpoints rows (master §14, §20).
// Branch is the metaCampaignId presence — v5 callers always pass it.
export default function MonitoringSection({ statusByDay, metaCampaignId, isV5 }) {
  const [settingsOpen, setSettingsOpen] = useState(false);

  return (
    <div>
      <h2 className="text-[15px] font-semibold text-ink mb-2">How Blot monitors</h2>
      <p className="text-[13px] text-ink/65 leading-relaxed mb-3">
        Blot watches your campaign every day and notifies you when action is needed.{" "}
        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          className="text-plum/85 underline decoration-plum/30 underline-offset-2 hover:decoration-plum/70 transition-colors"
        >
          Notification settings
        </button>
      </p>

      {isV5 && metaCampaignId
        ? <V5Timeline metaCampaignId={metaCampaignId} />
        : <Timeline statusByDay={statusByDay} />}

      <div className="mt-3">
        <JournalHint />
      </div>

      {settingsOpen && (
        <NotificationSettingsModal onClose={() => setSettingsOpen(false)} />
      )}
    </div>
  );
}
