"use client";

import { useState } from "react";
import { CheckCircleIcon } from "@heroicons/react/24/solid";
import { MinusCircleIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui";
import TutorialDoneRow from "./TutorialDoneRow";
import { startMetaConnectHandoff } from "@/lib/integrations/meta/embeddedSignup";
import { TUTORIAL_INTRO } from "@/lib/tutorial/tutorialScript";
import { useMetaConnectBusy } from "./useMetaConnectBusy";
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
 * The Meta window opens from this click, synchronously, and has to: browsers
 * refuse a window opened after an await or from an effect, so opening the
 * Integrations panel and connecting on mount would be blocked every time,
 * since the panel is a dynamic import and the gesture is gone by the time it
 * mounts. It is the same Login for Business connect Settings runs, and the
 * panel picks the result up for the default account and pixel dialogs. See
 * startMetaConnectHandoff.
 *
 * The skip appears only once a connect has been tried and did not land: it
 * failed, the owner closed Meta's window, or the grant has no ad account. Not
 * from the first render, since this is the step the whole product waits on
 * and offering it up front teaches people to take it.
 *
 * ⚠️ A CLOSED WINDOW MUST SHOW THE SKIP. It used to count only real errors, so
 * someone without an ad account who closed Meta's window had no way past this
 * step, and the tutorial keeps chat locked until it is past.
 *
 * Connecting collapses the card, it does not remove it. Every other card
 * leaves a ticked row behind, so this one does too rather than vanishing
 * under prose that still says "Connect it".
 */
export default function TutorialConnectCard({ card, skipped = false, onSkip }) {
  const { signals } = useTutorial();
  const { openPanel } = useWorkspace();
  const [failed, setFailed] = useState(null);
  const [cancelled, setCancelled] = useState(false);

  const connected = Boolean(signals?.metaConnected);
  const busy = TUTORIAL_INTRO.connecting[useMetaConnectBusy(connected || Boolean(signals?.metaNoAdAccount))];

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
    setCancelled(false);
    // Synchronous, before anything else. See the note above.
    startMetaConnectHandoff({
      onFailed: (message) => setFailed(message || "Connection failed"),
      onCancelled: () => setCancelled(true),
    });
    openPanel(card.feature);
  };

  return (
    <div className="relative mt-2 rounded-xl">
      <TutorialGlow feature={card.feature} />
      <div className="relative rounded-xl border border-slate/25 bg-raised p-4">
        <Button size="sm" onClick={handleConnect} loading={Boolean(busy)}>{busy || card.label}</Button>

        {failed && (
          <p className="mt-2 text-[12px] text-apricot">
            Meta did not connect. {failed}
          </p>
        )}

        {cancelled && !failed && !signals?.metaNoAdAccount && (
          <p className="mt-2 text-[12px] text-slate">
            Meta closed before it finished. Try again, or skip this and connect later.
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

        {onSkip && (failed || cancelled || signals?.metaNoAdAccount) && (
          <button
            type="button"
            onClick={onSkip}
            className="mt-3 block text-[12px] text-slate underline underline-offset-2 hover:text-ink transition-colors"
          >
            {card.skipLabel}
          </button>
        )}
      </div>
    </div>
  );
}
