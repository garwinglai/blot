"use client";

import { motion } from "motion/react";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useGettingStarted } from "@/hooks/getting-started";
import { useBrandKit } from "@/hooks";
import { useLandingAudits } from "@/hooks/landingPage/useLandingAudits";
import { itemsById } from "../GettingStartedChecklist/checklistItems";
import WelcomeConfetti from "./WelcomeConfetti";
import WelcomeHeader from "./WelcomeHeader";
import WelcomeSteps from "./WelcomeSteps";
import WelcomeReview from "./WelcomeReview";
import WelcomeReviewSkeleton from "./WelcomeReviewSkeleton";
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
  const { activePanel, openPanel, dismissWelcome, welcomeFromClaim } = useWorkspace();
  const { checklist, markItemComplete } = useGettingStarted();

  /**
   * ⚠️ WHAT THIS SCREEN OPENS ON DEPENDS ON WHETHER BLOT ALREADY DID THE WORK.
   *
   * Signup moved to the end of onboarding, so most new accounts arrive holding a
   * finished brand read and a finished page analysis, claimed from their /start
   * session. Opening those accounts on "here is how Blot works" would be an
   * explanation offered to someone who has just spent twenty minutes watching it
   * work, with their own results sitting one rail away unmentioned.
   *
   * Someone who reached /signup directly — a stale link, or the fallback when the
   * lead store is down — has neither, and the four-step tour is still exactly
   * right for them. So this is a branch, not a replacement.
   */
  const { audits, isLoading: auditsLoading } = useLandingAudits();
  const brandKit = useBrandKit();
  const latestAudit = audits?.[0] || null;
  const hasBrand = Boolean(brandKit?.business?.business_name);

  /**
   * ⚠️ NEITHER BRANCH IS CHOSEN UNTIL BOTH ANSWERS ARE IN, AND THAT IS A BUG FIX
   * RATHER THAN POLISH. Both of these are SWR reads, so on the first paint after
   * signup they are empty and `hasReview` was false — which rendered the
   * four-step tour to every claimed account, for as long as the fetches took,
   * before swapping to the review cards underneath them. The reported symptom
   * was "I always land on the old welcome page and it changes later", and that
   * is exactly what it was: not a stale cache, not the claim being slow, just a
   * decision taken before the data it depends on had arrived.
   *
   * ⚠️ AN ERROR COUNTS AS AN ANSWER. `isLoading` goes false on a failed fetch
   * too, so a 500 falls through to the tour, which is the right screen for an
   * account we cannot prove has anything to review.
   */
  /**
   * ⚠️ A CLAIM IS ITS OWN ANSWER, SO THERE IS NOTHING TO WAIT FOR. /auth/callback
   * only sends `?welcome=1` after it has claimed a lead, and claiming a lead
   * means Blot already read this person's brand and page. On that path we know
   * the review cards are the right screen before a single fetch returns — and
   * these are two buttons with static labels, so making someone watch them load
   * was the wrong trade. What still arrives late is the fix COUNT, which fills
   * in on its own.
   *
   * The skeleton stays for the doors where we genuinely do not know: the tour's
   * own sessionStorage key, and the Reset welcome button.
   */
  const loading = !welcomeFromClaim && Boolean(auditsLoading || brandKit?.loading);
  const hasReview = welcomeFromClaim || Boolean(latestAudit || hasBrand);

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
            <WelcomeHeader
              completedCount={completedCount}
              total={TOUR_IDS.length}
              // The step count is the tour's own, and the review screen has no
              // steps. See WelcomeHeader.
              subtitle={
                loading
                  ? "Getting what Blot found."
                  : hasReview
                    ? "Blot already read your site. Here is what it found."
                    : null
              }
            />
            {/* items-start so the chat card hugs its own content instead of
                stretching to the four steps beside it and reading as a mostly
                empty box. */}
            <div className="mt-6 grid items-start gap-6 @[46rem]/welcome:grid-cols-[1.15fr_0.85fr] @[46rem]/welcome:gap-10">
              {loading ? (
                /* ⚠️ CHROME ON FRAME ONE, DATA ONLY IN THE SKELETON. The header
                   and the chat card beside this are already painted; holding
                   the whole screen back would trade one wrong screen for a
                   blank one. See project_panel_loading_states. */
                <WelcomeReviewSkeleton />
              ) : hasReview ? (
                <WelcomeReview
                  audit={latestAudit}
                  hasBrand={hasBrand}
                  // ⚠️ SHOW BOTH CARDS BEFORE THE DATA CONFIRMS THEM, on the
                  // claim path only. The claim wrote both halves, so the honest
                  // default is that both exist; a half that genuinely failed
                  // drops out when the fetch lands, which is rarer than making
                  // everybody wait for it.
                  assumeBoth={welcomeFromClaim && (auditsLoading || brandKit?.loading)}
                  // The SAME openPanel the tour uses, so the panel lands over
                  // this screen rather than navigating away from it.
                  onOpenLanding={() => openPanel("landing", { auditId: latestAudit?.id })}
                  onOpenBrandKit={() => {
                    openPanel("brandkit", { tab: "business" });
                    if (!byId.brand?.completed) markItemComplete("brand_kit_reviewed");
                  }}
                />
              ) : (
                <WelcomeSteps itemsById={byId} onOpen={handleOpen} />
              )}
              <WelcomeChat onGoToChat={dismissWelcome} />
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  );
}
