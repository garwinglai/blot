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
 * ⚠️ IT WATCHES FOR A SPENDABLE AD ACCOUNT, NOT FOR THE OAUTH GRANT. Granting
 * Meta with no ad accounts still writes an integration row, and treating that as
 * connected would end the tutorial on a connection Blot cannot push a campaign
 * through. The signal comes from /api/tutorial, and TutorialContext polls for it
 * while this step is open.
 *
 * ⚠️ THE POPUP OPENS FROM THIS CLICK, SYNCHRONOUSLY, AND IT HAS TO. Browsers
 * refuse a window opened after an await or from an effect, so the obvious
 * implementation — open the Integrations panel and let it start OAuth on mount —
 * is popup-blocked every time: the panel is a dynamic import, so the gesture is
 * long gone by the time it mounts. Opening here keeps the user gesture, and the
 * panel is opened alongside so the owner lands somewhere that can finish the job
 * (ad account picker, pixel picker) when the popup closes.
 *
 * ⚠️ THE SKIP APPEARS ONLY AFTER A CONNECT HAS ACTUALLY FAILED. It used to sit
 * there from the first render, which teaches people to take it — and this is the
 * step the whole product waits on. A blocked popup is a real failure and offers
 * it; an attempt still in flight does not.
 *
 * ⚠️ CONNECTING COLLAPSES THE CARD, IT DOES NOT REMOVE IT. This used to
 * `return null` on success, so the reward for finishing the hardest step in the
 * walkthrough was the card vanishing under prose that still said "Connect it to
 * share your ad account" — which reads as a failure, not a completion. Every
 * other card in the tutorial leaves a ticked row behind and so does this one.
 */
export default function TutorialConnectCard({ card }) {
  const { signals, skipStep, progress } = useTutorial();
  const { openPanel } = useWorkspace();
  const [failed, setFailed] = useState(null);

  const connected = Boolean(signals?.metaConnected);
  const skipped = Boolean(progress?.skipped?.meta);

  // ⚠️ CONNECTED WINS OVER SKIPPED. Someone can skip here and connect from
  // Settings a minute later, and the live signal is the truth — see isStepDone,
  // which resolves the same collision the same way.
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
    // ⚠️ NO `location.href` FALLBACK HERE. The settings panel redirects the whole
    // tab when the popup is blocked, which is right there and wrong here: it
    // would navigate out of the tutorial mid-walkthrough. Say so instead and let
    // them retry or skip.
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

        {/* ⚠️ A GRANT WITH NO AD ACCOUNT IS A DEAD END THAT NEVER ERRORS. The
            OAuth succeeded, so `failed` stays null and nothing offers a way out,
            but `metaConnected` needs a spendable account and will never be true
            — so the step cannot complete and the walkthrough traps them. Anyone
            who has not set up Business Manager lands exactly here. */}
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
