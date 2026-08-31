"use client";

import { motion } from "motion/react";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useGettingStarted } from "@/hooks/getting-started";
import { itemsById } from "../GettingStartedChecklist/checklistItems";
import WelcomeConfetti from "./WelcomeConfetti";
import WelcomeHeader from "./WelcomeHeader";
import WelcomeSteps from "./WelcomeSteps";
import WelcomeChat from "./WelcomeChat";
import { WELCOME_STEPS } from "./tourContent";

const TOUR_IDS = WELCOME_STEPS.flatMap((s) => s.items.map((i) => i.id));

/**
 * The first-run tour, covering the whole workspace rather than sitting inside
 * the chat column.
 *
 * Opening a panel from here does NOT tear the tour down: the panel column
 * renders above this layer (z-30 vs z-20), the tour dims behind it, and closing
 * the panel puts it back. Only "Go to chat" and New chat end the tour — and it
 * scales into the top-right corner on the way out, which is where the Getting
 * Started pill takes over.
 */
export default function WelcomeOverlay() {
  const { activePanel, openPanel, dismissWelcome } = useWorkspace();
  const { checklist, markItemComplete } = useGettingStarted();

  const byId = itemsById(checklist);
  const completedCount = TOUR_IDS.filter((id) => byId[id]?.completed).length;

  // The tour's own click handler rather than the checklist's shared one: a done
  // step still has to open its panel here, and there is no route to push since
  // the workspace shell is on every platform page already.
  const handleOpen = (item) => {
    if (!item) return;
    openPanel(item.panel, item.panelData);
    if (item.key && !item.completed) markItemComplete(item.key);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.35 }}
      style={{ originX: 1, originY: 0 }}
      transition={{ duration: 0.4, ease: [0.4, 0, 0.2, 1] }}
      className="absolute inset-0 z-20 pt-3 pb-3"
      role="region"
      aria-label="Welcome to Blot"
    >
      <WelcomeConfetti />
      {/* ⚠️ NO CARD, MATCHING THE CHAT COLUMN IT COVERS (see WorkspaceShell).
          The tour stands in for the chat, so it wears the chat's clothes: the
          page ground, no border, no lift. It still has to paint bg-sand rather
          than paint nothing — it is an absolutely positioned overlay, and a
          transparent one would show the conversation through the tour. */}
      <div className="h-full bg-sand overflow-hidden">
        {/* Dimmed, not disabled. A panel opened from step 1 shouldn't stop the
            user reaching step 2 in the strip of tour still showing beside it. */}
        <div
          className={`@container/welcome h-full overflow-y-auto transition-opacity duration-300 ${
            activePanel ? "opacity-40" : "opacity-100"
          }`}
        >
          <div className="min-h-full flex flex-col justify-center mx-auto w-full max-w-4xl px-8 py-4">
            <WelcomeHeader completedCount={completedCount} total={TOUR_IDS.length} />
            {/* items-start so the chat card hugs its own content instead of
                stretching to the four steps beside it and reading as a mostly
                empty box. */}
            <div className="mt-6 grid items-start gap-6 @[46rem]/welcome:grid-cols-[1.15fr_0.85fr] @[46rem]/welcome:gap-10">
              <WelcomeSteps itemsById={byId} onOpen={handleOpen} />
              <WelcomeChat onGoToChat={dismissWelcome} />
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  );
}
