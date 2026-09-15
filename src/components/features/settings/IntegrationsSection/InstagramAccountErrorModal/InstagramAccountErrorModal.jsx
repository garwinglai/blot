"use client";

import ModalShell from "../PreConnectModal/ModalShell";
import RequirementsList from "../PreConnectModal/RequirementsList";

/**
 * Shown after Instagram OAuth completes but no Instagram business account was
 * found — the account is personal, or not linked to a Facebook Page. Explains
 * the two requirements with help links and lets the user retry once they fix it.
 */
export default function InstagramAccountErrorModal({ integration, message, onRetry, onClose }) {
  if (!integration) return null;
  const requirements = integration.preConnectInfo?.requirements || [];

  return (
    <ModalShell title="We couldn't find an Instagram business account" onClose={onClose}>
      <p className="text-sm text-slate mb-5">
        {message ||
          "Your Instagram account needs to be a business or creator account that's linked to a Facebook Page you manage. Set up both, then reconnect."}
      </p>

      <div className="mb-6">
        <RequirementsList requirements={requirements} />
      </div>

      <div className="flex flex-col gap-2">
        <button
          onClick={onRetry}
          className="w-full px-4 py-2.5 bg-plum text-on-plum rounded-lg hover:bg-plum/90 font-medium"
        >
          I've set this up — Try again
        </button>
        <button onClick={onClose} className="w-full px-4 py-2 text-slate hover:text-ink text-sm">
          I'll do this later
        </button>
      </div>
    </ModalShell>
  );
}
