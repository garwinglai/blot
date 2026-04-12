"use client";

import { useEffect } from "react";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { LinkIcon } from "@heroicons/react/24/outline";
import IntakeFooter from "./IntakeFooter";

/**
 * Shown when no Meta integration is detected during the historical data step.
 * Opens settings panel for connection and auto-retries on connection event.
 */
export default function MetaConnectPrompt({ onRetry, onSkip, onPrev, disabled }) {
  const { openPanel } = useWorkspace();

  useEffect(() => {
    const handler = () => onRetry();
    window.addEventListener("meta-pixels-updated", handler);
    return () => window.removeEventListener("meta-pixels-updated", handler);
  }, [onRetry]);

  return (
    <div className="space-y-3">
      <div className="px-1">
        <p className="text-[13px] text-ink font-medium">Connect Meta to use your ad history</p>
        <p className="text-[12px] text-ink/60 mt-1">
          Blot can pull past campaign performance for smarter budget recommendations. Otherwise we'll use industry benchmarks.
        </p>
        <button
          type="button"
          onClick={() => openPanel("settings")}
          className="mt-2.5 inline-flex items-center gap-1.5 text-[12px] text-plum/80 hover:text-plum transition-colors"
        >
          <LinkIcon className="w-3.5 h-3.5" />
          Connect Meta
          <span className="text-slate/30">·</span>
          <span className="text-slate/40 font-normal">updates automatically</span>
        </button>
      </div>
      <IntakeFooter
        onBack={onPrev}
        onContinue={onSkip}
        continueLabel="Continue without"
        disabled={disabled}
      />
    </div>
  );
}
