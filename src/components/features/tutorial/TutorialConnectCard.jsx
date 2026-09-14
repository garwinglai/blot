"use client";

import { useState } from "react";
import { CheckCircleIcon } from "@heroicons/react/24/solid";
import { MinusCircleIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui";
import TutorialDoneRow from "./TutorialDoneRow";
import { INTEGRATIONS } from "@/data/integrations";
import { openOAuthPopup } from "@/lib/integrations/oauthPopup";
import { useTutorial } from "@/contexts/TutorialContext";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import TutorialGlow from "./TutorialGlow";

/**
 * The Meta step. Unlike every other row in the tutorial, this one cannot be
 * completed by clicking it.
 *
 * It watches for a spendable ad account, not for the OAuth grant: granting
 * Meta with no ad accounts still writes an integration row, and treating
 * that as connected would end the tutorial on a connection Blot cannot push
 * a campaign through. The signal comes from /api/tutorial, and
 * TutorialContext polls for it while this step is open.
 *
 * The popup opens from this click, synchronously, and has to: browsers
 * refuse a window opened after an await or from an effect, so opening the
 * Integrations panel and starting OAuth on mount would be popup-blocked
 * every time, since the panel is a dynamic import and the gesture is gone
 * by the time it mounts.
 *
 * The skip appears only after a connect has actually failed, since this is
 * the step the whole product waits on and offering it from the first
 * render teaches people to take it.
 *
 * Connecting collapses the card, it does not remove it. Every other card
 * leaves a ticked row behind, so this one does too rather than vanishing
 * under prose that still says "Connect it".
 */
export default function TutorialConnectCard({ card }) {
  const { signals, skipStep, progress } = useTutorial();
  const { openPanel } = useWorkspace();
  const [failed, setFailed] = useState(null);

  const connected = Boolean(signals?.metaConnected);
  const skipped = Boolean(progress?.skipped?.meta);

  // Connected wins over skipped: someone can skip here and connect from
  // Settings a minute later, and the live signal is the truth. See
  // isStepDone, which resolves the same collision the same way.
  if (connected) {
    return (
      <TutorialDoneRow icon={CheckCircleIcon} tone="text-plum">
        {card.doneLabel}
      </TutorialDoneRow>
    );
  }

  if (skipped) {
    return (
      <TutorialDoneRow icon={MinusCircleIcon} tone="text-slate">
        Skipped. Connect Meta from Integrations whenever you are ready.
      </TutorialDoneRow>
    );
  }

  const handleConnect = () => {
    setFailed(null);
    // Synchronous, before anything else — see the note above.
    const popup = openOAuthPopup("meta_oauth", INTEGRATIONS.meta.connectUrl);
    // No `location.href` fallback here: the settings panel redirects the
    // whole tab when the popup is blocked, but that would navigate out of
    // the tutorial mid-walkthrough. Say so instead and let them retry or skip.
    if (!popup) setFailed("blocked");
    openPanel(card.feature);
  };

  return (
    <div className="relative mt-2 rounded-xl">
      <TutorialGlow feature={card.feature} />
      <div className="relative rounded-xl border border-slate/25 bg-raised p-4">
        <Button size="sm" onClick={handleConnect}>{card.label}</Button>

        {failed === "blocked" && (
          <p className="mt-2 text-[12px] text-apricot">
            Your browser blocked the Meta window. Allow popups for this site and try again, or connect from the Integrations panel.
          </p>
        )}

        {/* A grant with no ad account is a dead end that never errors: OAuth
            succeeded, so `failed` stays null, but `metaConnected` needs a
            spendable account and will never be true. */}
        {signals?.metaNoAdAccount && !failed && (
          <p className="mt-2 text-[12px] text-apricot">
            Meta connected, but there is no ad account on it yet. Create one in Meta Business Manager and reconnect, or skip this for now.
          </p>
        )}

        {(failed || signals?.metaNoAdAccount) && (
          <button
            type="button"
            onClick={() => skipStep("meta")}
            className="mt-3 block text-[12px] text-slate underline underline-offset-2 hover:text-ink transition-colors"
          >
            {card.skipLabel}
          </button>
        )}
      </div>
    </div>
  );
}
