"use client";

import { useState } from "react";
import Timeline from "./Timeline";
import JournalHint from "./JournalHint";
import NotificationSettingsModal from "./NotificationSettingsModal";

export default function MonitoringSection({ timelineVariant, progress }) {
  const [settingsOpen, setSettingsOpen] = useState(false);

  return (
    <div>
      <h2 className="text-[14px] font-semibold text-ink mb-1.5">How Blot monitors</h2>
      <p className="text-[13px] text-ink/65 leading-relaxed mb-4">
        Blot watches your campaign every day and notifies you when action is needed.{" "}
        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          className="text-plum/85 underline decoration-plum/30 underline-offset-2 hover:decoration-plum/70 transition-colors"
        >
          Notification settings
        </button>
      </p>

      <Timeline variant={timelineVariant} progress={progress} />

      <div className="mt-4">
        <JournalHint />
      </div>

      {settingsOpen && (
        <NotificationSettingsModal onClose={() => setSettingsOpen(false)} />
      )}
    </div>
  );
}
