"use client";

import { useState } from "react";
import { ArrowPathIcon } from "@heroicons/react/24/outline";
import { useTutorial } from "@/contexts/TutorialContext";

// Dev affordance, not a feature: it exists so the welcome tutorial can be
// replayed while it is being worked on, and so the dogfood account can see what
// a new customer sees. Local dev and Vercel previews get it, production never
// does — and /api/tutorial/reset refuses there as well, because a client-side
// guard is not a guard.
const ENABLED =
  process.env.NODE_ENV !== "production" ||
  process.env.NEXT_PUBLIC_VERCEL_ENV === "preview";

export default function ResetTutorialButton() {
  const { refresh } = useTutorial();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  if (!ENABLED) return null;

  const handleReset = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/tutorial/reset", { method: "POST" });
      /**
       * ⚠️ RELOADING ON A FAILED RESET IS THE WORST OUTCOME. The page comes back
       * looking freshly reset and is not, so the next twenty minutes of testing
       * are spent against stale state. Stop here and say so instead.
       */
      if (!res.ok) {
        console.error("[tutorial] reset failed:", res.status, await res.text().catch(() => ""));
        setFailed(true);
        return;
      }
      /**
       * ⚠️ DROP THE CHAT POINTER TOO. A reset mints a fresh tutorial with no
       * conversation on it, so the previous run's thread is not where the replay
       * belongs — and `blot:pendingConvId` is read on mount by useConversations,
       * which would steer straight back into it.
       */
      try { sessionStorage.removeItem("blot:pendingConvId"); } catch {}
      await refresh();
      /**
       * ⚠️ A FULL RELOAD, NOT JUST A REVALIDATE. Resetting mints a fresh
       * tutorial with no conversation on it, and useTutorialConversation guards
       * its create behind a ref that has already fired this session — so
       * without a reload the replayed tutorial would sit in the previous run's
       * thread. Reloading is free here and the alternative is a reset path
       * inside a hook that exists for production correctness.
       */
      window.location.href = "/home";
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
      {failed ? "Reset failed — see console" : "Reset tutorial"}
    </button>
  );
}
