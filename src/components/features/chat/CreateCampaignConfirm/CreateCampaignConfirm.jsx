"use client";

import { RocketLaunchIcon } from "@heroicons/react/24/outline";

export default function CreateCampaignConfirm({ onConfirm, disabled }) {
  return (
    <div className="mt-4">
      <button
        type="button"
        onClick={onConfirm}
        disabled={disabled}
        className={`
          inline-flex items-center gap-2 rounded-lg border border-slate/10
          px-4 py-2.5 text-sm font-medium transition-colors duration-150
          ${disabled
            ? "cursor-not-allowed opacity-50 text-slate"
            : "text-ink hover:bg-slate/5 active:bg-slate/10"}
        `}
      >
        <RocketLaunchIcon className="w-4 h-4" />
        Create a campaign
      </button>
    </div>
  );
}
