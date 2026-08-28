"use client";

import { useEffect, useState } from "react";
import { ModalPortal } from "@/components/ui";

export default function NotificationSettingsModal({ onClose }) {
  const [email, setEmail] = useState(true);
  const [inApp, setInApp] = useState(true);

  useEffect(() => {
    function onKey(e) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <ModalPortal>
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-coal/40 backdrop-blur-sm px-4"
      onClick={onClose}
    >
      <div
        className="bg-paper rounded-2xl border border-slate/15 max-w-sm w-full p-6 shadow-xl shadow-ink/15"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between mb-1">
          <h3 className="text-[15px] font-semibold text-ink">Notification settings</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="text-slate hover:text-ink text-[18px] leading-none -mt-0.5 -mr-1 px-1.5 py-0.5"
          >
            ×
          </button>
        </div>
        <p className="text-[12px] text-ink/65 leading-relaxed mb-4">
          Choose how Blot reaches you about checkpoints and actions.
        </p>
        <div className="space-y-3">
          <Toggle
            label="Email"
            description="Daily digest, urgent alerts only."
            enabled={email}
            onChange={setEmail}
          />
          <Toggle
            label="In-platform"
            description="Banner notifications when you're logged in."
            enabled={inApp}
            onChange={setInApp}
          />
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="text-[13px] text-slate hover:text-ink px-3 py-1.5"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onClose}
            className="text-[13px] bg-plum text-on-plum px-3 py-1.5 rounded-lg hover:bg-plum/90 transition-colors"
          >
            Save
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}

function Toggle({ label, description, enabled, onChange }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-medium text-ink">{label}</p>
        <p className="text-[11px] text-ink/55 leading-snug mt-0.5">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        onClick={() => onChange(!enabled)}
        className={`relative w-9 h-5 rounded-full transition-colors shrink-0 mt-0.5 ${
          enabled ? "bg-apricot" : "bg-slate/25"
        }`}
      >
        <span
          className={`absolute top-0.5 w-4 h-4 rounded-full bg-paper shadow transition-all ${
            enabled ? "left-[calc(100%-1.125rem)]" : "left-0.5"
          }`}
        />
      </button>
    </div>
  );
}
