"use client";

import { useState } from "react";
import { CheckCircleIcon } from "@heroicons/react/24/solid";
import { Button } from "@/components/ui";
import { useTutorial } from "@/contexts/TutorialContext";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { startMetaConnectHandoff } from "@/lib/integrations/meta/embeddedSignup";
import { useMetaConnectBusy } from "./useMetaConnectBusy";
import { TUTORIAL_INTRO } from "@/lib/tutorial/tutorialScript";

/**
 * Connect Meta, the intro's first and loudest button: the glow, the primary
 * colour and the large size are all spent here, because a connected account is
 * what makes the analysis task real.
 *
 * ⚠️ The Meta window opens from this click, synchronously. Browsers refuse a
 * window opened after an await, so nothing is awaited before
 * startMetaConnectHandoff. Integrations opens alongside it and runs the ad
 * account and pixel dialogs off the result, the same as a Settings connect.
 *
 * Optional, so there is nothing to skip: a closed window or a failure says so
 * under the button and the tasks are still right there.
 */
export default function IntroMetaButton() {
  const { signals, markIntroduced } = useTutorial();
  const { openPanel } = useWorkspace();
  const [note, setNote] = useState(null);
  const connected = Boolean(signals?.metaConnected);
  const phase = useMetaConnectBusy(connected || Boolean(signals?.metaNoAdAccount));

  if (connected) {
    return (
      <span className="flex h-8 items-center gap-1.5 px-2 text-[13px] text-slate">
        <CheckCircleIcon className="h-4 w-4 text-plum" aria-hidden="true" />
        {TUTORIAL_INTRO.connected}
      </span>
    );
  }

  const connect = () => {
    setNote(null);
    // Synchronous, before anything else. See the note above.
    startMetaConnectHandoff({
      onFailed: (message) => setNote(`Meta did not connect. ${message || ""}`.trim()),
      onCancelled: () => setNote("Meta closed before it finished. You can try again any time."),
    });
    openPanel("integrations");
    markIntroduced("meta");
  };

  const busy = TUTORIAL_INTRO.connecting[phase];

  return (
    <div className="flex flex-col items-start gap-1.5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative rounded-md">
          {/* The walkthrough's "go here next" ring marks the recommended door. */}
          {!busy && <span className="tutorial-glow-ring" aria-hidden="true" />}
          <Button size="lg" onClick={connect} loading={Boolean(busy)} className="relative">
            {busy || TUTORIAL_INTRO.connect}
          </Button>
        </div>
      </div>
      {note && <span className="text-[12px] text-slate">{note}</span>}
    </div>
  );
}
