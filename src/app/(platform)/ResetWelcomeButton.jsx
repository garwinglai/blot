"use client";

import { useState } from "react";
import { ArrowPathIcon } from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useGettingStarted } from "@/hooks/getting-started";

// Dev affordance, not a feature: it exists so the welcome tour can be re-opened
// while it's being worked on. Local dev and Vercel previews get it, production
// never does.
const ENABLED =
  process.env.NODE_ENV !== "production" ||
  process.env.NEXT_PUBLIC_VERCEL_ENV === "preview";

export default function ResetWelcomeButton() {
  const { restartWelcome, closePanel } = useWorkspace();
  const { refetch } = useGettingStarted();
  const [busy, setBusy] = useState(false);

  if (!ENABLED) return null;

  const handleReset = async () => {
    setBusy(true);
    try {
      await fetch("/api/getting-started/reset", { method: "POST" });
      // Both of these are one-shot session guards. Clearing them is what makes
      // the replay a true first-run rather than a quieter second one.
      try {
        sessionStorage.removeItem("blot:welcomeConfetti");
        sessionStorage.removeItem("blot:welcomeFlow");
      } catch {}
      await refetch();
      closePanel();
      restartWelcome();
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleReset}
      disabled={busy}
      className="fixed bottom-6 right-6 z-[80] flex items-center gap-1.5 rounded-full border border-slate/25 bg-paper/90 backdrop-blur-sm
        px-3 py-1.5 text-xs text-slate shadow-sm hover:text-ink hover:border-slate/40 disabled:opacity-50 transition-colors"
    >
      <ArrowPathIcon className={`w-3.5 h-3.5 ${busy ? "animate-spin" : ""}`} />
      Reset welcome
    </button>
  );
}
