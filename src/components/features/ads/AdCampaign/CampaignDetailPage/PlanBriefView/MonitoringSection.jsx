"use client";

import { useState } from "react";
import Timeline from "./Timeline";
import JournalHint from "./JournalHint";
import NotificationSettingsModal from "./NotificationSettingsModal";

/**
 * @deprecated since 5.0 — Phase F unifies the Timeline with past
 * immutable checkpoints + user_action events + future scheduled
 * checkpoints sourced from `plan_checkpoints` (master doc Section 14 +
 * Section 20). Static rendering retained for v5 plans until Phase F
 * lands.
 */
export default function MonitoringSection({ statusByDay }) {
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

      <Timeline statusByDay={statusByDay} />

      <div className="mt-3">
        <JournalHint />
      </div>

      {settingsOpen && (
        <NotificationSettingsModal onClose={() => setSettingsOpen(false)} />
      )}
    </div>
  );
}
